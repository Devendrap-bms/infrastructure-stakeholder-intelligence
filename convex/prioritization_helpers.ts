// Cross-project prioritization helper functions
// Pure logic, no Convex dependencies - for unit testing

import { v } from "convex/values";

// Component score weights (configurable, provisional defaults)
export const PRIORITIZATION_WEIGHTS = {
  citizenDemand: 0.25,
  urgencyPublicNeed: 0.20,
  riskIntelligence: 0.20,
  feasibility: 0.20,
  evidenceCompleteness: 0.15,
} as const;

// Evidence quality weights for completeness scoring
export const EVIDENCE_QUALITY_WEIGHTS = {
  verified: 1.0,
  unverified: 0.4,
} as const;

// Risk level numeric mapping (for aggregation only, not automatic deprioritization)
export const RISK_LEVEL_WEIGHTS = {
  critical: 1.0,
  high: 0.75,
  medium: 0.5,
  low: 0.25,
  INSUFFICIENT_DATA: 0.5, // Neutral - missing data not silently zero
} as const;

// Project status visibility
export const PUBLIC_STATUSES = ["active", "completed"] as const;

export type ComponentScore = {
  score: number; // 0-100
  label: string;
  explanation: string;
  dataPoints: string[];
  isInferred: boolean;
  missingData: boolean;
};

// Compute citizen demand score from feedback
export function computeCitizenDemand(
  feedback: Array<{ category?: string; confidence?: number }>,
): ComponentScore {
  const totalFeedback = feedback.length;
  if (totalFeedback === 0) {
    return {
      score: 0,
      label: "No citizen feedback",
      explanation: "No processed citizen feedback available for this project.",
      dataPoints: ["feedback_count: 0"],
      isInferred: false,
      missingData: true,
    };
  }

  // Count by category
  const categoryCounts: Record<string, number> = {};
  for (const f of feedback) {
    if (f.category) {
      categoryCounts[f.category] = (categoryCounts[f.category] || 0) + 1;
    }
  }

  // Weight by category importance (same as concern prioritization)
  const categoryWeights: Record<string, number> = {
    environmental: 1.3,
    social: 1.4,
    technical: 1.2,
    financial: 1.3,
    legal: 1.5,
    unclassified: 1.0,
  };

  let weightedSum = 0;
  let totalWeight = 0;
  for (const [cat, count] of Object.entries(categoryCounts)) {
    const weight = categoryWeights[cat] || 1.0;
    weightedSum += count * weight;
    totalWeight += count * weight;
  }

  // Normalize to 0-100 scale (logarithmic to prevent saturation)
  const rawScore = totalWeight > 0 ? weightedSum / totalFeedback : 0;
  const normalizedScore = Math.min(100, Math.round(100 * (1 - Math.exp(-rawScore / 15))));

  const dataPoints = [
    `feedback_count: ${totalFeedback}`,
    `categories: ${Object.entries(categoryCounts).map(([k, v]) => `${k}=${v}`).join(", ")}`,
  ];

  return {
    score: normalizedScore,
    label: "Citizen demand",
    explanation: `${totalFeedback} processed feedback items across ${Object.keys(categoryCounts).length} categories. Higher volume and higher-impact categories (legal, social) increase the score.`,
    dataPoints,
    isInferred: false,
    missingData: false,
  };
}

// Compute urgency and public need score
export function computeUrgencyPublicNeed(
  project: {
    status: string;
    description?: string;
    expectedEndDate?: number;
    startDate?: number;
  },
): ComponentScore {
  if (!project) {
    return {
      score: 0,
      label: "Urgency & public need",
      explanation: "Project not found.",
      dataPoints: [],
      isInferred: false,
      missingData: true,
    };
  }

  const dataPoints: string[] = [];
  let score = 50; // Baseline
  let isInferred = false;
  let missingData = false;

  // Status-based urgency
  const statusUrgency: Record<string, number> = {
    planning: 60,
    active: 80,
    completed: 10,
    cancelled: 0,
  };
  score = statusUrgency[project.status] ?? 50;
  dataPoints.push(`status: ${project.status} (${score})`);

  // Timeline urgency (if expected end date exists)
  if (project.expectedEndDate) {
    const now = Date.now();
    const monthsUntilEnd = (project.expectedEndDate - now) / (1000 * 60 * 60 * 24 * 30);
    if (monthsUntilEnd > 0 && monthsUntilEnd < 12) {
      score = Math.min(100, score + Math.round((12 - monthsUntilEnd) * 3));
      dataPoints.push(`months_until_expected_end: ${monthsUntilEnd.toFixed(1)}`);
    } else if (monthsUntilEnd <= 0) {
      dataPoints.push("expected_end_date_passed: true");
    }
    isInferred = true;
  } else {
    dataPoints.push("expected_end_date: not_set");
    missingData = true;
  }

  // Description-based public need indicators (keyword heuristic)
  const needKeywords = [
    "emergency",
    "urgent",
    "critical",
    "safety",
    "health",
    "flood",
    "disaster",
    "deteriorat",
    "collapse",
    "failure",
    "hazard",
    "immediate",
    "pressing",
  ];
  const desc = (project.description || "").toLowerCase();
  const matches = needKeywords.filter((k) => desc.includes(k));
  if (matches.length > 0) {
    score = Math.min(100, score + matches.length * 5);
    dataPoints.push(`urgency_keywords: ${matches.join(", ")}`);
    isInferred = true;
  }

  return {
    score: Math.round(score),
    label: "Urgency & public need",
    explanation: `Project status "${project.status}" sets baseline. Timeline and description keywords adjust urgency. Missing expected end date reduces confidence.`,
    dataPoints,
    isInferred,
    missingData,
  };
}

// Compute risk intelligence score (higher risk ≠ lower priority per requirements)
// Historical analogues provide HISTORICAL_ANALOG evidence but remain unverified
// They increase awareness score but don't automatically verify current risks
// Include both ACCEPTED and PENDING_REVIEW risks in risk intelligence awareness calculation,
// while distinguishing unreviewed candidate risks from officially accepted risks.
export function computeRiskIntelligence(
  risks: Array<{ _id: string; riskLevel?: string; status?: string; inherentRiskScore?: number | null }>,
  historicalAnalogues?: Array<{
    historicalEvidenceId: string;
    infrastructureTypes?: string[];
    relatedCategories?: string[];
    confidence?: number;
    evidenceType?: string;
  }>,
): ComponentScore {
  const analogueCount = historicalAnalogues?.length ?? 0;

  if (risks.length === 0) {
    return {
      score: analogueCount > 0 ? 15 : 0,
      label: "Risk intelligence",
      explanation: analogueCount > 0
        ? `No current project risks identified yet, but ${analogueCount} historical analogue(s) were found. Historical analogues provide context only and are not verified current-project risks.`
        : "No risks identified for this project yet. Missing risk assessment is flagged as insufficient data.",
      dataPoints: analogueCount > 0
        ? [`risk_count: 0`, `historical_analogues: ${analogueCount}`]
        : ["risk_count: 0"],
      isInferred: analogueCount > 0,
      missingData: true,
    };
  }

  const activeRisks = risks.filter((r) => r.status === "ACCEPTED" || r.status === "PENDING_REVIEW");
  const acceptedRisks = risks.filter((r) => r.status === "ACCEPTED");
  const pendingRisks = risks.filter((r) => r.status === "PENDING_REVIEW");
  const totalRisks = activeRisks.length;

  if (totalRisks === 0) {
    return {
      score: analogueCount > 0 ? 15 : 10,
      label: "Risk intelligence",
      explanation: analogueCount > 0
        ? `${risks.length} risks recorded (none accepted or pending review); ${analogueCount} historical analogue(s) linked as unverified context.`
        : `${risks.length} risks recorded, all rejected or resolved.`,
      dataPoints: analogueCount > 0
        ? [`total_risks: ${risks.length}`, `accepted_risks: 0`, `historical_analogues: ${analogueCount}`]
        : [`total_risks: ${risks.length}`, `accepted_risks: 0`],
      isInferred: analogueCount > 0,
      missingData: true,
    };
  }

  // Weight accepted risks at 1.0 and unreviewed pending candidates at 0.35
  let weightedSum = 0;
  const riskLevelCounts: Record<string, number> = {};

  for (const risk of activeRisks) {
    const level = risk.riskLevel || "INSUFFICIENT_DATA";
    riskLevelCounts[level] = (riskLevelCounts[level] || 0) + 1;
    const levelWeight = RISK_LEVEL_WEIGHTS[level as keyof typeof RISK_LEVEL_WEIGHTS] ?? 0.5;
    const statusFactor = risk.status === "ACCEPTED" ? 1.0 : 0.35;
    weightedSum += levelWeight * statusFactor;
  }

  const avgWeighted = weightedSum / totalRisks;
  let score = Math.round(avgWeighted * 70 + Math.min(acceptedRisks.length, 6) * 5);
  if (acceptedRisks.length === 0) {
    // Cap provisional score when 0 risks have been accepted/verified by an official
    score = Math.min(35, Math.max(15, Math.round(avgWeighted * 60 + Math.min(pendingRisks.length, 5) * 3)));
  } else {
    score = Math.min(100, score);
  }

  const dataPoints = [
    `accepted_risks: ${acceptedRisks.length}`,
    `pending_review_risks: ${pendingRisks.length}`,
    `risk_levels: ${Object.entries(riskLevelCounts).map(([k, v]) => `${k}=${v}`).join(", ")}`,
  ];
  if (analogueCount > 0) {
    dataPoints.push(`historical_analogues: ${analogueCount} (unverified context)`);
  }

  const explanationParts = [
    `${acceptedRisks.length} accepted risk(s) and ${pendingRisks.length} pending-review candidate(s).`,
    acceptedRisks.length === 0
      ? "Provisional score is capped at 35/100 because no risks have been officially accepted yet."
      : "Score reflects verified risk awareness (high risk does not automatically lower priority).",
  ];
  if (analogueCount > 0) {
    explanationParts.push(`${analogueCount} historical analogue(s) provide context only and are not treated as confirmed risks.`);
  }

  return {
    score,
    label: "Risk intelligence",
    explanation: explanationParts.join(" "),
    dataPoints,
    isInferred: acceptedRisks.length === 0 || analogueCount > 0,
    missingData: acceptedRisks.length === 0,
  };
}

// Compute feasibility score
export function computeFeasibility(
  project: { expectedEndDate?: number; startDate?: number },
  documents: Array<{ documentType: string; verificationStatus: string; processingStatus: string }>,
): ComponentScore {
  const feasibilityDocTypes = ["feasibility_report", "DPR", "EIA", "ESIA", "EMP", "SIA"];
  const feasibilityDocs = documents.filter((d) =>
    feasibilityDocTypes.includes(d.documentType),
  );

  const verifiedDocs = feasibilityDocs.filter((d) => d.verificationStatus === "verified");
  const verifiedFeasibility = verifiedDocs.length;
  const completedFeasibility = feasibilityDocs.filter(
    (d) => d.processingStatus === "completed",
  ).length;

  const dataPoints: string[] = [];
  let score = 0;
  let isInferred = false;
  let missingData = false;

  if (feasibilityDocs.length === 0) {
    score = 0;
    dataPoints.push("feasibility_documents: none");
    missingData = true;
  } else if (verifiedFeasibility === 0) {
    // Only unverified documents exist: cap provisional score at 35/100
    score = Math.min(35, 10 + completedFeasibility * 8);
    dataPoints.push(`completed_feasibility_docs: ${completedFeasibility} (unverified)`);
    dataPoints.push("verified_feasibility_docs: 0");
    isInferred = true;
    missingData = true;
  } else {
    const hasDPR = verifiedDocs.some((d) => d.documentType === "DPR");
    const hasFeasibility = verifiedDocs.some((d) => d.documentType === "feasibility_report");
    const hasEIA = verifiedDocs.some((d) => d.documentType === "EIA" || d.documentType === "ESIA");
    const hasPlan = verifiedDocs.some((d) => d.documentType === "EMP" || d.documentType === "SIA");

    score = 20; // Verified baseline
    if (hasDPR) { score += 25; dataPoints.push("verified_DPR: true"); }
    if (hasFeasibility) { score += 20; dataPoints.push("verified_feasibility_report: true"); }
    if (hasEIA) { score += 20; dataPoints.push("verified_EIA_ESIA: true"); }
    if (hasPlan) { score += 10; dataPoints.push("verified_EMP_SIA: true"); }
    dataPoints.push(`verified_feasibility_docs: ${verifiedFeasibility}`);
  }

  // Timeline feasibility (only adds small bonus if timeline is set)
  if (project?.expectedEndDate && project.startDate) {
    const durationMonths = (project.expectedEndDate - project.startDate) / (1000 * 60 * 60 * 24 * 30);
    if (durationMonths > 0 && durationMonths < 60) {
      score = Math.min(verifiedFeasibility === 0 ? 35 : 100, score + 5);
      dataPoints.push(`project_duration_months: ${durationMonths.toFixed(1)}`);
    } else if (durationMonths >= 60) {
      score = Math.max(0, score - 5);
      dataPoints.push(`project_duration_months: ${durationMonths.toFixed(1)} (long)`);
    }
    isInferred = true;
  }

  return {
    score: Math.round(Math.max(0, Math.min(100, score))),
    label: "Feasibility",
    explanation:
      feasibilityDocs.length === 0
        ? "No DPR, feasibility report, or EIA/ESIA uploaded yet. Missing documentation is flagged as missing data."
        : verifiedFeasibility === 0
          ? `${completedFeasibility} processed document(s) found, but 0 are officially verified. Provisional feasibility score is capped at 35/100 until verification.`
          : `Based on ${verifiedFeasibility} verified feasibility/environmental document(s) and project timeline.`,
    dataPoints,
    isInferred,
    missingData,
  };
}

// Compute evidence completeness and confidence
export function computeEvidenceCompleteness(
  feedback: Array<{ verificationStatus?: string }>,
  risks: Array<{ _id: string }>,
  evidenceItems: Array<{ evidenceType: string; verificationStatus: string }>,
): ComponentScore {
  let totalEvidenceItems = 0;
  let verifiedEvidence = 0;
  let unverifiedEvidence = 0;
  const evidenceTypes: Record<string, number> = { DOCUMENTED: 0, CITIZEN_VOICE: 0, PATTERN_INFERRED: 0, HISTORICAL_ANALOG: 0 };

  for (const ev of evidenceItems) {
    totalEvidenceItems++;
    if (ev.verificationStatus === "verified") verifiedEvidence++;
    else unverifiedEvidence++;
    evidenceTypes[ev.evidenceType] = (evidenceTypes[ev.evidenceType] || 0) + 1;
  }

  totalEvidenceItems += feedback.length;
  for (const f of feedback) {
    if (f.verificationStatus === "verified") verifiedEvidence++;
    else unverifiedEvidence++;
    evidenceTypes.CITIZEN_VOICE = (evidenceTypes.CITIZEN_VOICE || 0) + 1;
  }

  const dataPoints: string[] = [];
  let score = 0;
  let missingData = false;
  const isInferred = verifiedEvidence === 0;

  if (totalEvidenceItems === 0) {
    score = 0;
    dataPoints.push("total_evidence_items: 0");
    missingData = true;
  } else if (verifiedEvidence === 0) {
    // Unverified evidence alone cannot produce a high completeness score
    const evidenceTypeCount = Object.values(evidenceTypes).filter((v) => v > 0).length;
    score = Math.min(30, 10 + evidenceTypeCount * 5);
    missingData = true;
    dataPoints.push(
      `total_evidence: ${totalEvidenceItems}`,
      `verified: 0, unverified: ${unverifiedEvidence}`,
      `diversity_types: ${evidenceTypeCount}/4`,
    );
  } else {
    const verifiedRatio = verifiedEvidence / totalEvidenceItems;
    const evidenceTypeCount = Object.values(evidenceTypes).filter((v) => v > 0).length;
    score = Math.min(100, Math.round(verifiedRatio * 80 + evidenceTypeCount * 5));

    dataPoints.push(
      `total_evidence: ${totalEvidenceItems}`,
      `verified: ${verifiedEvidence}, unverified: ${unverifiedEvidence}`,
      `types: ${Object.entries(evidenceTypes).filter(([, v]) => v > 0).map(([k, v]) => `${k}=${v}`).join(", ")}`,
      `diversity_types: ${evidenceTypeCount}/4`,
    );
  }

  return {
    score,
    label: "Evidence completeness & confidence",
    explanation:
      totalEvidenceItems === 0
        ? "No evidence items recorded yet. Missing evidence is flagged, not treated as positive."
        : verifiedEvidence === 0
          ? `${totalEvidenceItems} unverified evidence item(s) recorded, 0 verified. Score is capped at 30/100 until officials verify evidence.`
          : `${verifiedEvidence} verified and ${unverifiedEvidence} unverified evidence items across ${Object.values(evidenceTypes).filter((v) => v > 0).length} source types.`,
    dataPoints,
    isInferred,
    missingData,
  };
}

// Main prioritization computation (pure function for testing)
export function computeProjectPriorityPure(
  project: { _id: string; name: string; status: string; description?: string; expectedEndDate?: number; startDate?: number },
  feedback: Array<{ category?: string; confidence?: number; verificationStatus?: string }>,
  documents: Array<{ documentType: string; verificationStatus: string; processingStatus: string }>,
  risks: Array<{ _id: string; riskLevel?: string; status?: string; inherentRiskScore?: number | null }>,
  evidenceItems: Array<{ evidenceType: string; verificationStatus: string }>,
): {
  projectId: string;
  projectName: string;
  projectStatus: string;
  isPublic: boolean;
  overallScore: number;
  components: {
    citizenDemand: ComponentScore;
    urgencyPublicNeed: ComponentScore;
    riskIntelligence: ComponentScore;
    feasibility: ComponentScore;
    evidenceCompleteness: ComponentScore;
  };
  recommendation: string;
  explanation: string;
} {
  const [
    citizenDemand,
    urgencyPublicNeed,
    riskIntelligence,
    feasibility,
    evidenceCompleteness,
  ] = [
    computeCitizenDemand(feedback),
    computeUrgencyPublicNeed(project),
    computeRiskIntelligence(risks),
    computeFeasibility(project, documents),
    computeEvidenceCompleteness(feedback, risks, evidenceItems),
  ];

  // Weighted combination
  const overallScore = Math.round(
    citizenDemand.score * PRIORITIZATION_WEIGHTS.citizenDemand +
    urgencyPublicNeed.score * PRIORITIZATION_WEIGHTS.urgencyPublicNeed +
    riskIntelligence.score * PRIORITIZATION_WEIGHTS.riskIntelligence +
    feasibility.score * PRIORITIZATION_WEIGHTS.feasibility +
    evidenceCompleteness.score * PRIORITIZATION_WEIGHTS.evidenceCompleteness
  );

  const isPublic = PUBLIC_STATUSES.includes(project.status as any);

  // Build recommendation
  const components = {
    citizenDemand,
    urgencyPublicNeed,
    riskIntelligence,
    feasibility,
    evidenceCompleteness,
  };

  const strongComponents = Object.entries(components)
    .filter(([, c]) => c.score >= 70)
    .map(([k]) => k)
    .join(", ") || "none";

  const weakComponents = Object.entries(components)
    .filter(([, c]) => c.score < 40 && !c.missingData)
    .map(([k]) => k)
    .join(", ") || "none";

  const missingDataComponents = Object.entries(components)
    .filter(([, c]) => c.missingData)
    .map(([k]) => k)
    .join(", ") || "none";

  let recommendation = "";
  if (overallScore >= 75) {
    recommendation = "High priority — strong across multiple dimensions";
  } else if (overallScore >= 55) {
    recommendation = "Medium priority — mixed strengths and gaps";
  } else {
    recommendation = "Lower priority — significant gaps or limited demand/evidence";
  }

  let explanation = `Overall score ${overallScore}/100 (weights: citizen demand ${Math.round(PRIORITIZATION_WEIGHTS.citizenDemand*100)}%, urgency ${Math.round(PRIORITIZATION_WEIGHTS.urgencyPublicNeed*100)}%, risk ${Math.round(PRIORITIZATION_WEIGHTS.riskIntelligence*100)}%, feasibility ${Math.round(PRIORITIZATION_WEIGHTS.feasibility*100)}%, evidence ${Math.round(PRIORITIZATION_WEIGHTS.evidenceCompleteness*100)}%). `;

  if (strongComponents !== "none") {
    explanation += `Strengths: ${strongComponents}. `;
  }
  if (weakComponents !== "none") {
    explanation += `Areas needing attention: ${weakComponents}. `;
  }
  if (missingDataComponents !== "none") {
    explanation += `Missing data (not scored as zero): ${missingDataComponents}. `;
  }

  explanation += "High risk does not automatically lower priority — officials must review risks and mitigations. This is a recommendation; final decision rests with authorized officials.";

  return {
    projectId: project._id,
    projectName: project.name,
    projectStatus: project.status,
    isPublic,
    overallScore,
    components,
    recommendation,
    explanation,
  };
}