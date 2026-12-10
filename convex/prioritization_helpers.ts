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
  if (risks.length === 0) {
    const hasAnalogues = !!(historicalAnalogues && historicalAnalogues.length > 0);
    return {
      score: hasAnalogues ? 55 : 50, // Slightly higher if historical analogues exist
      label: "Risk intelligence",
      explanation: hasAnalogues
        ? `No risks identified, but ${historicalAnalogues!.length} historical analogue(s) found. These are unverified analogues — they suggest patterns but don't verify current risks.`
        : "No risks identified for this project. This is neutral (not zero) — absence of evidence is not evidence of absence.",
      dataPoints: hasAnalogues
        ? [`risk_count: 0`, `historical_analogues: ${historicalAnalogues!.length}`]
        : ["risk_count: 0"],
      isInferred: hasAnalogues,
      missingData: true,
    };
  }

  // Only count ACCEPTED risks (reviewed and confirmed)
  const acceptedRisks = risks.filter((r) => r.status === "ACCEPTED");
  const totalRisks = acceptedRisks.length;

  if (totalRisks === 0) {
    const hasAnalogues = !!(historicalAnalogues && historicalAnalogues.length > 0);
    return {
      score: hasAnalogues ? 55 : 50,
      label: "Risk intelligence",
      explanation: hasAnalogues
        ? `${risks.length} risks identified but none accepted; ${historicalAnalogues!.length} historical analogue(s) found. Analogues are unverified — they suggest patterns but don't verify current risks.`
        : `${risks.length} risks identified but none accepted (all pending review or rejected). Neutral score until risks are reviewed.`,
      dataPoints: hasAnalogues
        ? [`total_risks: ${risks.length}`, `accepted_risks: 0`, `historical_analogues: ${historicalAnalogues!.length}`]
        : [`total_risks: ${risks.length}`, `accepted_risks: 0`],
      isInferred: hasAnalogues,
      missingData: false,
    };
  }

  // Weight by risk level (for awareness, not automatic deprioritization)
  let weightedSum = 0;
  const riskLevelCounts: Record<string, number> = {};

  for (const risk of acceptedRisks) {
    const level = risk.riskLevel || "INSUFFICIENT_DATA";
    riskLevelCounts[level] = (riskLevelCounts[level] || 0) + 1;
    weightedSum += RISK_LEVEL_WEIGHTS[level as keyof typeof RISK_LEVEL_WEIGHTS] || 0.5;
  }

  // Higher risk awareness = higher score (more attention needed)
  const avgWeight = weightedSum / totalRisks;
  const score = Math.round(Math.min(100, 40 + avgWeight * 50 + Math.min(totalRisks, 10) * 3));

  const analogueCount = historicalAnalogues?.length ?? 0;

  const dataPoints = [
    `accepted_risks: ${totalRisks}`,
    `risk_levels: ${Object.entries(riskLevelCounts).map(([k, v]) => `${k}=${v}`).join(", ")}`,
  ];
  if (analogueCount > 0) {
    dataPoints.push(`historical_analogues: ${analogueCount}`);
  }

  const explanationParts = [
    `${totalRisks} accepted risks across levels.`,
    "Score reflects risk awareness (not automatic deprioritization).",
    "High-need projects with risks still rank high; risks must be presented clearly for official review.",
  ];
  if (analogueCount > 0) {
    explanationParts.push(`${analogueCount} historical analogue(s) found. These are unverified analogues — they suggest patterns from past projects but don't verify current risks.`);
  }

  return {
    score,
    label: "Risk intelligence",
    explanation: explanationParts.join(" "),
    dataPoints,
    isInferred: analogueCount > 0 || false,
    missingData: false,
  };
}

// Compute feasibility score
export function computeFeasibility(
  project: { expectedEndDate?: number; startDate?: number },
  documents: Array<{ documentType: string; verificationStatus: string; processingStatus: string }>,
): ComponentScore {
  // Check for feasibility-related documents
  const feasibilityDocTypes = ["feasibility_report", "DPR", "EIA", "ESIA", "EMP", "SIA"];
  const feasibilityDocs = documents.filter((d) =>
    feasibilityDocTypes.includes(d.documentType),
  );

  const verifiedFeasibility = feasibilityDocs.filter(
    (d) => d.verificationStatus === "verified",
  ).length;
  const completedFeasibility = feasibilityDocs.filter(
    (d) => d.processingStatus === "completed",
  ).length;

  const dataPoints: string[] = [];
  let score = 50; // Baseline
  let isInferred = false;
  let missingData = false;

  if (feasibilityDocs.length === 0) {
    score = 30;
    dataPoints.push("feasibility_documents: none");
    missingData = true;
  } else {
    const hasDPR = feasibilityDocs.some((d) => d.documentType === "DPR");
    const hasFeasibility = feasibilityDocs.some((d) => d.documentType === "feasibility_report");
    const hasEIA = feasibilityDocs.some((d) => d.documentType === "EIA");

    if (hasDPR) { score += 20; dataPoints.push("has_DPR: true"); }
    if (hasFeasibility) { score += 15; dataPoints.push("has_feasibility_report: true"); }
    if (hasEIA) { score += 10; dataPoints.push("has_EIA: true"); }

    if (verifiedFeasibility > 0) {
      score += 15;
      dataPoints.push(`verified_feasibility_docs: ${verifiedFeasibility}`);
    } else if (completedFeasibility > 0) {
      score += 5;
      dataPoints.push(`completed_feasibility_docs: ${completedFeasibility} (unverified)`);
    }

    isInferred = true;
  }

  // Timeline feasibility
  if (project?.expectedEndDate && project.startDate) {
    const durationMonths = (project.expectedEndDate - project.startDate) / (1000 * 60 * 60 * 24 * 30);
    if (durationMonths > 0 && durationMonths < 60) { // Reasonable: < 5 years
      score = Math.min(100, score + 5);
      dataPoints.push(`project_duration_months: ${durationMonths.toFixed(1)}`);
    } else if (durationMonths >= 60) {
      score = Math.max(0, score - 10);
      dataPoints.push(`project_duration_months: ${durationMonths.toFixed(1)} (long)`);
    }
    isInferred = true;
  }

  return {
    score: Math.round(Math.max(0, Math.min(100, score))),
    label: "Feasibility",
    explanation: `Based on presence and verification status of DPR, feasibility reports, EIA/ESIA. Verified documents increase confidence. Missing feasibility documentation reduces score but not to zero (may be in progress).`,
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
  // Evidence items across all risks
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

  // Also count citizen feedback as evidence
  totalEvidenceItems += feedback.length;
  for (const f of feedback) {
    if (f.verificationStatus === "verified") verifiedEvidence++;
    else unverifiedEvidence++;
    evidenceTypes.CITIZEN_VOICE = (evidenceTypes.CITIZEN_VOICE || 0) + 1;
  }

  const dataPoints: string[] = [];
  let score = 0;
  let missingData = false;
  const isInferred = true;

  if (totalEvidenceItems === 0) {
    score = 10;
    dataPoints.push("total_evidence_items: 0");
    missingData = true;
  } else {
    // Weighted by quality
    const qualityScore = (verifiedEvidence * EVIDENCE_QUALITY_WEIGHTS.verified +
      unverifiedEvidence * EVIDENCE_QUALITY_WEIGHTS.unverified) / totalEvidenceItems;
    score = Math.round(qualityScore * 100);

    // Diversity bonus
    const evidenceTypeCount = Object.values(evidenceTypes).filter((v) => v > 0).length;
    score = Math.min(100, score + evidenceTypeCount * 5);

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
    explanation: `${totalEvidenceItems} total evidence items (${verifiedEvidence} verified, ${unverifiedEvidence} unverified) across ${Object.values(evidenceTypes).filter((v) => v > 0).length} evidence types. Verified evidence weights more heavily. Missing evidence is flagged, not zeroed.`,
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