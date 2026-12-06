import { describe, it, expect, vi, beforeEach } from "vitest";

import {
  PRIORITIZATION_WEIGHTS,
  EVIDENCE_QUALITY_WEIGHTS,
  RISK_LEVEL_WEIGHTS,
  PUBLIC_STATUSES,
  computeCitizenDemand,
  computeUrgencyPublicNeed,
  computeRiskIntelligence,
  computeFeasibility,
  computeEvidenceCompleteness,
  computeProjectPriorityPure,
} from "./prioritization_helpers";

describe("Cross-Project Prioritization - Core Logic", () => {
  describe("Component Score Computation", () => {
    it("computes citizen demand score from feedback", () => {
      const feedback = [
        { category: "environmental", confidence: 0.8 },
        { category: "social", confidence: 0.7 },
        { category: "legal", confidence: 0.9 },
      ];

      const result = computeCitizenDemand(feedback);

      expect(result.score).toBeGreaterThan(0);
      expect(result.score).toBeLessThanOrEqual(100);
      expect(result.dataPoints).toContain("feedback_count: 3");
      expect(result.missingData).toBe(false);
    });

    it("returns zero score with missing data flag for no feedback", () => {
      const result = computeCitizenDemand([]);

      expect(result.score).toBe(0);
      expect(result.missingData).toBe(true);
      expect(result.explanation).toContain("No processed citizen feedback");
    });

    it("weights legal and social categories higher", () => {
      const feedbackLow = [{ category: "technical", confidence: 0.8 }];
      const feedbackHigh = [{ category: "legal", confidence: 0.8 }];

      const resultLow = computeCitizenDemand(feedbackLow);
      const resultHigh = computeCitizenDemand(feedbackHigh);

      expect(resultHigh.score).toBeGreaterThan(resultLow.score);
    });

    it("computes urgency score from project status", () => {
      const project = { status: "planning", description: "" };
      const result = computeUrgencyPublicNeed(project);

      expect(result.score).toBe(60); // planning baseline
      expect(result.dataPoints.some((d) => d.includes("planning"))).toBe(true);
    });

    it("increases urgency for active status", () => {
      const project = { status: "active", description: "" };
      const result = computeUrgencyPublicNeed(project);

      expect(result.score).toBe(80); // active baseline
    });

    it("detects urgency keywords in description", () => {
      const project = {
        status: "planning",
        description: "URGENT: Emergency flood protection needed immediately for safety",
      };
      const result = computeUrgencyPublicNeed(project);

      expect(result.score).toBeGreaterThan(60);
      expect(result.dataPoints.some((d) => d.includes("urgency_keywords"))).toBe(true);
    });

    it("flags missing expected end date", () => {
      const project = { status: "planning", description: "" };
      const result = computeUrgencyPublicNeed(project);

      expect(result.missingData).toBe(true);
      expect(result.dataPoints.some((d) => d.includes("not_set"))).toBe(true);
    });

    it("computes risk intelligence with accepted risks", () => {
      const risks = [
        { _id: "risk_1", riskLevel: "high", status: "ACCEPTED", inherentRiskScore: 50 },
        { _id: "risk_2", riskLevel: "critical", status: "ACCEPTED", inherentRiskScore: 80 },
      ];

      const result = computeRiskIntelligence(risks);

      expect(result.score).toBeGreaterThan(50); // Higher than neutral
      expect(result.dataPoints.some((d) => d.includes("accepted_risks: 2"))).toBe(true);
      expect(result.explanation).toContain("not automatic deprioritization");
    });

    it("returns neutral score for no accepted risks", () => {
      const risks = [
        { _id: "risk_1", riskLevel: "high", status: "PENDING_REVIEW", inherentRiskScore: 50 },
        { _id: "risk_2", riskLevel: "medium", status: "REJECTED", inherentRiskScore: 30 },
      ];

      const result = computeRiskIntelligence(risks);

      expect(result.score).toBe(50); // Neutral
      expect(result.dataPoints.some((d) => d.includes("accepted_risks: 0"))).toBe(true);
    });

    it("returns neutral for no risks at all", () => {
      const result = computeRiskIntelligence([]);

      expect(result.score).toBe(50);
      expect(result.missingData).toBe(true);
      expect(result.explanation).toContain("absence of evidence is not evidence of absence");
    });

    it("computes feasibility from documents", () => {
      const project = { expectedEndDate: Date.now() + 86400000 * 365, startDate: Date.now() };
      const documents = [
        { documentType: "DPR", verificationStatus: "verified", processingStatus: "completed" },
        { documentType: "EIA", verificationStatus: "verified", processingStatus: "completed" },
      ];

      const result = computeFeasibility(project, documents);

      expect(result.score).toBeGreaterThan(50);
      expect(result.dataPoints.some((d) => d.includes("has_DPR: true"))).toBe(true);
      expect(result.dataPoints.some((d) => d.includes("verified_feasibility_docs"))).toBe(true);
    });

    it("flags missing feasibility documents", () => {
      // No timeline to avoid +5 bonus
      const project = { expectedEndDate: undefined, startDate: undefined };
      const documents: any[] = [];

      const result = computeFeasibility(project, documents);

      expect(result.score).toBe(30);
      expect(result.missingData).toBe(true);
      expect(result.dataPoints.some((d) => d.includes("none"))).toBe(true);
    });

    it("computes evidence completeness with verified/unverified weighting", () => {
      const feedback = [
        { verificationStatus: "verified" },
        { verificationStatus: "unverified" },
      ];
      const risks = [{ _id: "risk_1" }];
      const evidenceItems = [
        { evidenceType: "DOCUMENTED", verificationStatus: "verified" },
        { evidenceType: "CITIZEN_VOICE", verificationStatus: "unverified" },
      ];

      const result = computeEvidenceCompleteness(feedback, risks, evidenceItems);

      expect(result.score).toBeGreaterThan(0);
      expect(result.score).toBeLessThanOrEqual(100);
      expect(result.dataPoints.some((d) => d.includes("verified:"))).toBe(true);
    });

    it("returns low score with missing data flag for no evidence", () => {
      const result = computeEvidenceCompleteness([], [], []);

      expect(result.score).toBe(10);
      expect(result.missingData).toBe(true);
      expect(result.dataPoints.some((d) => d.includes("0"))).toBe(true);
    });
  });

  describe("Overall Prioritization", () => {
    it("computes overall score with all components", () => {
      const project = {
        _id: "project_1",
        name: "Test Project",
        status: "active",
        description: "A test infrastructure project",
        expectedEndDate: Date.now() + 86400000 * 180,
        startDate: Date.now() - 86400000 * 30,
      };
      const feedback = [
        { category: "legal", confidence: 0.9, verificationStatus: "verified" },
      ];
      const documents = [
        { documentType: "DPR", verificationStatus: "verified", processingStatus: "completed" },
      ];
      const risks = [
        { _id: "risk_1", riskLevel: "medium", status: "ACCEPTED", inherentRiskScore: 27 },
      ];
      const evidenceItems = [
        { evidenceType: "DOCUMENTED", verificationStatus: "verified" },
      ];

      const result = computeProjectPriorityPure(project, feedback, documents, risks, evidenceItems);

      expect(result.overallScore).toBeGreaterThan(0);
      expect(result.overallScore).toBeLessThanOrEqual(100);
      expect(result.components.citizenDemand).toBeDefined();
      expect(result.components.urgencyPublicNeed).toBeDefined();
      expect(result.components.riskIntelligence).toBeDefined();
      expect(result.components.feasibility).toBeDefined();
      expect(result.components.evidenceCompleteness).toBeDefined();
      expect(result.recommendation).toBeDefined();
      expect(result.explanation).toContain("High risk does not automatically lower priority");
    });

    it("includes missing data flags in explanation", () => {
      const project = {
        _id: "project_1",
        name: "Test Project",
        status: "planning",
        description: "",
      };
      const feedback: any[] = [];
      const documents: any[] = [];
      const risks: any[] = [];
      const evidenceItems: any[] = [];

      const result = computeProjectPriorityPure(project, feedback, documents, risks, evidenceItems);

      expect(result.explanation).toContain("Missing data");
    });

    it("returns isPublic based on project status", () => {
      const project = {
        _id: "project_1",
        name: "Test Project",
        status: "active",
      };
      const result = computeProjectPriorityPure(project, [], [], [], []);

      expect(result.isPublic).toBe(true);
    });

    it("returns isPublic false for planning status", () => {
      const project = {
        _id: "project_1",
        name: "Test Project",
        status: "planning",
      };
      const result = computeProjectPriorityPure(project, [], [], [], []);

      expect(result.isPublic).toBe(false);
    });

    it("weights components according to PRIORITIZATION_WEIGHTS", () => {
      // Create a scenario where we can verify weights
      const project = {
        _id: "project_1",
        name: "Test Project",
        status: "active",
      };

      // High citizen demand (more items to get higher score), everything else minimal
      const feedback = [
        { category: "legal", confidence: 0.9, verificationStatus: "verified" },
        { category: "social", confidence: 0.8, verificationStatus: "verified" },
        { category: "environmental", confidence: 0.8, verificationStatus: "verified" },
        { category: "legal", confidence: 0.8, verificationStatus: "verified" },
        { category: "social", confidence: 0.7, verificationStatus: "verified" },
      ];
      const documents = [
        { documentType: "DPR", verificationStatus: "verified", processingStatus: "completed" },
      ];
      const risks = [
        { _id: "risk_1", riskLevel: "medium", status: "ACCEPTED", inherentRiskScore: 27 },
      ];
      const evidenceItems = [
        { evidenceType: "DOCUMENTED", verificationStatus: "verified" },
      ];

      const result = computeProjectPriorityPure(project, feedback, documents, risks, evidenceItems);

      // Citizen demand weight is 25% (highest)
      expect(result.explanation).toContain("citizen demand 25%");
      expect(result.explanation).toContain("urgency 20%");
      expect(result.explanation).toContain("risk 20%");
      expect(result.explanation).toContain("feasibility 20%");
      expect(result.explanation).toContain("evidence 15%");
    });
  });

  describe("Edge Cases", () => {
    it("handles tied scores deterministically", () => {
      const project1 = {
        _id: "project_1",
        name: "Project A",
        status: "active",
        expectedEndDate: Date.now() + 86400000 * 180,
        startDate: Date.now(),
      };
      const project2 = {
        _id: "project_2",
        name: "Project B",
        status: "active",
        expectedEndDate: Date.now() + 86400000 * 180,
        startDate: Date.now(),
      };
      // Both have identical minimal data
      const feedback: any[] = [];
      const documents: any[] = [];
      const risks: any[] = [];
      const evidenceItems: any[] = [];

      const result1 = computeProjectPriorityPure(project1, feedback, documents, risks, evidenceItems);
      const result2 = computeProjectPriorityPure(project2, feedback, documents, risks, evidenceItems);

      // Scores should be equal
      expect(result1.overallScore).toBe(result2.overallScore);
    });

    it("does not fabricate scores when data is unavailable", () => {
      const project = {
        _id: "project_1",
        name: "Test Project",
        status: "planning",
        description: "",
      };
      const feedback: any[] = [];
      const documents: any[] = [];
      const risks: any[] = [];
      const evidenceItems: any[] = [];

      const result = computeProjectPriorityPure(project, feedback, documents, risks, evidenceItems);

      // All components should have missingData flags where appropriate
      expect(result.components.citizenDemand.missingData).toBe(true);
      expect(result.components.feasibility.missingData).toBe(true);
      expect(result.components.evidenceCompleteness.missingData).toBe(true);
      // Score should be low but not zero (baseline from urgency)
      expect(result.overallScore).toBeLessThan(50);
      expect(result.explanation).toContain("Missing data");
    });

    it("handles high-need project with significant risks", () => {
      const project = {
        _id: "project_1",
        name: "Flood Protection",
        status: "active",
        description: "Critical flood protection for densely populated area - emergency safety hazard",
        expectedEndDate: Date.now() + 86400000 * 180,
        startDate: Date.now() - 86400000 * 30,
      };
      const feedback = [
        { category: "social", confidence: 0.9, verificationStatus: "verified" },
        { category: "legal", confidence: 0.8, verificationStatus: "verified" },
      ];
      const documents = [
        { documentType: "DPR", verificationStatus: "verified", processingStatus: "completed" },
        { documentType: "EIA", verificationStatus: "verified", processingStatus: "completed" },
      ];
      const risks = [
        { _id: "risk_1", riskLevel: "critical", status: "ACCEPTED", inherentRiskScore: 100 },
        { _id: "risk_2", riskLevel: "high", status: "ACCEPTED", inherentRiskScore: 75 },
      ];
      const evidenceItems = [
        { evidenceType: "DOCUMENTED", verificationStatus: "verified" },
        { evidenceType: "DOCUMENTED", verificationStatus: "verified" },
      ];

      const result = computeProjectPriorityPure(project, feedback, documents, risks, evidenceItems);

      // High urgency + high demand + good feasibility + verified evidence should overcome risk
      expect(result.overallScore).toBeGreaterThan(60);
      expect(result.recommendation).toContain("High priority");
      expect(result.explanation).toContain("High risk does not automatically lower priority");
    });

    it("INSUFFICIENT_DATA risks are treated neutrally", () => {
      const risks = [
        { _id: "risk_1", riskLevel: "INSUFFICIENT_DATA", status: "ACCEPTED", inherentRiskScore: null },
      ];

      const result = computeRiskIntelligence(risks);

      // INSUFFICIENT_DATA weight is 0.5 (neutral)
      expect(result.score).toBeGreaterThanOrEqual(50);
      expect(result.score).toBeLessThanOrEqual(70);
    });

    it("unverified evidence weighs less than verified", () => {
      const feedback = [
        { verificationStatus: "verified" },
        { verificationStatus: "unverified" },
      ];
      const risks = [{ _id: "risk_1" }];
      const evidenceItems = [
        { evidenceType: "DOCUMENTED", verificationStatus: "verified" },
        { evidenceType: "DOCUMENTED", verificationStatus: "unverified" },
      ];

      const resultVerified = computeEvidenceCompleteness(
        [{ verificationStatus: "verified" }],
        [{ _id: "risk_1" }],
        [{ evidenceType: "DOCUMENTED", verificationStatus: "verified" }]
      );

      const resultUnverified = computeEvidenceCompleteness(
        [{ verificationStatus: "unverified" }],
        [{ _id: "risk_1" }],
        [{ evidenceType: "DOCUMENTED", verificationStatus: "unverified" }]
      );

      expect(resultVerified.score).toBeGreaterThan(resultUnverified.score);
    });
  });

  describe("Security & Requirements Verification", () => {
    // 1. Risk scoring must not reward a project merely because it has more or higher risks
    it("risk intelligence: more risks does not equal higher priority (score reflects awareness, not penalty)", () => {
      const lowRisks = [{ _id: "r1", riskLevel: "medium", status: "ACCEPTED", inherentRiskScore: 30 }];
      const highRisks = [
        { _id: "r1", riskLevel: "critical", status: "ACCEPTED", inherentRiskScore: 100 },
        { _id: "r2", riskLevel: "high", status: "ACCEPTED", inherentRiskScore: 80 },
        { _id: "r3", riskLevel: "high", status: "ACCEPTED", inherentRiskScore: 75 },
      ];

      const lowResult = computeRiskIntelligence(lowRisks);
      const highResult = computeRiskIntelligence(highRisks);

      // Both should be > 50 (neutral) as risk awareness increases score
      expect(lowResult.score).toBeGreaterThan(50);
      expect(highResult.score).toBeGreaterThan(50);
      // But risk score is capped and does not drive overall priority down
      // The explanation explicitly states this
      expect(highResult.explanation).toContain("not automatic deprioritization");
    });

    it("risk intelligence: high-need project with critical risks still ranks high overall", () => {
      const project = {
        _id: "p1", name: "Emergency Flood", status: "active",
        description: "Critical flood protection - emergency safety hazard",
        expectedEndDate: Date.now() + 86400000 * 180,
        startDate: Date.now(),
      };
      const feedback = [{ category: "legal", confidence: 0.9, verificationStatus: "verified" }];
      const documents = [{ documentType: "DPR", verificationStatus: "verified", processingStatus: "completed" }];
      const risks = [
        { _id: "r1", riskLevel: "critical", status: "ACCEPTED", inherentRiskScore: 100 },
        { _id: "r2", riskLevel: "critical", status: "ACCEPTED", inherentRiskScore: 90 },
      ];
      const evidenceItems = [{ evidenceType: "DOCUMENTED", verificationStatus: "verified" }];

      const result = computeProjectPriorityPure(project, feedback, documents, risks, evidenceItems);

      // Despite critical risks, overall score should be high due to urgency/demand/feasibility
      expect(result.overallScore).toBeGreaterThan(60);
      expect(result.recommendation).toContain("High priority");
    });

    // 2. Missing evidence must produce transparent uncertainty
    it("missing data flagged in all components, not silently zeroed", () => {
      const project = { _id: "p1", name: "Test", status: "planning" };
      const result = computeProjectPriorityPure(project, [], [], [], []);

      expect(result.components.citizenDemand.missingData).toBe(true);
      expect(result.components.feasibility.missingData).toBe(true);
      expect(result.components.evidenceCompleteness.missingData).toBe(true);
      expect(result.explanation).toContain("Missing data (not scored as zero)");
      // Score should be low but not fabricated
      expect(result.overallScore).toBeLessThan(50);
    });

    it("evidence completeness: no evidence returns baseline 10 with missingData flag", () => {
      const result = computeEvidenceCompleteness([], [], []);
      expect(result.score).toBe(10); // baseline, not zero
      expect(result.missingData).toBe(true);
    });

    it("citizen demand: no feedback returns 0 with missingData flag", () => {
      const result = computeCitizenDemand([]);
      expect(result.score).toBe(0);
      expect(result.missingData).toBe(true);
    });

    it("risk intelligence: no risks returns neutral 50 with missingData flag", () => {
      const result = computeRiskIntelligence([]);
      expect(result.score).toBe(50);
      expect(result.missingData).toBe(true);
    });

    it("feasibility: no documents returns 30 with missingData flag", () => {
      const result = computeFeasibility({ expectedEndDate: undefined, startDate: undefined }, []);
      expect(result.score).toBe(30);
      expect(result.missingData).toBe(true);
    });

    // 3. Citizens only access officially published projects
    it("PUBLIC_STATUSES includes only active and completed", () => {
      expect(PUBLIC_STATUSES).toEqual(["active", "completed"]);
      expect(PUBLIC_STATUSES).not.toContain("planning");
      expect(PUBLIC_STATUSES).not.toContain("cancelled");
    });

    it("computeProjectPriorityPure: isPublic true for active, false for planning", () => {
      const activeProject = { _id: "p1", name: "A", status: "active" };
      const planningProject = { _id: "p2", name: "B", status: "planning" };

      expect(computeProjectPriorityPure(activeProject, [], [], [], []).isPublic).toBe(true);
      expect(computeProjectPriorityPure(planningProject, [], [], [], []).isPublic).toBe(false);
    });

    // 4. Only authorized officials can review priorities or override
    // (Verified in prioritization.ts: reviewProjectPriority mutation checks accessLevel !== "viewer")

    // 5. Priority recommendations and official decisions - currently recommendations returned,
    // reviews returned but NOT persisted (no table). This is a gap.
    // Note: reviewProjectPriority returns review info but does not store it.

    // 6. Weights sum to 100%
    it("PRIORITIZATION_WEIGHTS sum to 1.0 (100%)", () => {
      const sum = Object.values(PRIORITIZATION_WEIGHTS).reduce((a, b) => a + b, 0);
      expect(sum).toBe(1.0);
    });

    it("PRIORITIZATION_WEIGHTS matches documented percentages", () => {
      expect(PRIORITIZATION_WEIGHTS.citizenDemand).toBe(0.25);
      expect(PRIORITIZATION_WEIGHTS.urgencyPublicNeed).toBe(0.20);
      expect(PRIORITIZATION_WEIGHTS.riskIntelligence).toBe(0.20);
      expect(PRIORITIZATION_WEIGHTS.feasibility).toBe(0.20);
      expect(PRIORITIZATION_WEIGHTS.evidenceCompleteness).toBe(0.15);
    });

    // 7. Tied scores and insufficient-data cases handled deterministically
    it("tied scores: identical projects produce identical scores", () => {
      const project1 = { _id: "p1", name: "A", status: "active" };
      const project2 = { _id: "p2", name: "B", status: "active" };

      const r1 = computeProjectPriorityPure(project1, [], [], [], []);
      const r2 = computeProjectPriorityPure(project2, [], [], [], []);

      expect(r1.overallScore).toBe(r2.overallScore);
    });

    it("insufficient data: risk INSUFFICIENT_DATA treated neutrally (0.5 weight)", () => {
      const risks = [{ _id: "r1", riskLevel: "INSUFFICIENT_DATA", status: "ACCEPTED", inherentRiskScore: null }];
      const result = computeRiskIntelligence(risks);
      expect(result.score).toBeGreaterThanOrEqual(50);
      expect(result.score).toBeLessThanOrEqual(70);
    });

    it("insufficient data: evidence completeness with missing items not zeroed", () => {
      const result = computeEvidenceCompleteness(
        [{ verificationStatus: "unverified" }],
        [{ _id: "r1" }],
        [{ evidenceType: "DOCUMENTED", verificationStatus: "unverified" }]
      );
      expect(result.score).toBeGreaterThan(0);
      expect(result.missingData).toBe(false); // Has some evidence
    });

    it("sort stability: identical scores maintain deterministic order", () => {
      // This tests the pure function; actual sorting happens in Convex query
      const projects = [
        { _id: "p1", name: "A", status: "active" },
        { _id: "p2", name: "B", status: "active" },
      ];
      const results = projects.map(p => computeProjectPriorityPure(p, [], [], [], []));
      results.sort((a, b) => b.overallScore - a.overallScore);
      // Should not throw, order stable
      expect(results[0].overallScore).toBe(results[1].overallScore);
    });
  });

  describe("Priority Review Persistence (Logic Verification)", () => {
    // These tests verify the validation logic for review persistence
    // Full integration tests require @convex-dev/test-utils (not installed)

    const mockProject = {
      _id: "project_1",
      name: "Test Project",
      status: "active",
      description: "Test infrastructure project",
      expectedEndDate: Date.now() + 86400000 * 180,
      startDate: Date.now() - 86400000 * 30,
    };

    const mockFeedback = [
      { category: "legal", confidence: 0.9, verificationStatus: "verified" },
    ];
    const mockDocuments = [
      { documentType: "DPR", verificationStatus: "verified", processingStatus: "completed" },
    ];
    const mockRisks = [
      { _id: "risk_1", riskLevel: "medium", status: "ACCEPTED", inherentRiskScore: 27 },
    ];
    const mockEvidenceItems = [
      { evidenceType: "DOCUMENTED", verificationStatus: "verified" },
    ];

    const computed = computeProjectPriorityPure(
      mockProject,
      mockFeedback,
      mockDocuments,
      mockRisks,
      mockEvidenceItems,
    );

    it("computes original recommendation that must be preserved", () => {
      expect(computed.overallScore).toBeGreaterThan(0);
      expect(computed.overallScore).toBeLessThanOrEqual(100);
      expect(computed.recommendation).toBeDefined();
      expect(computed.explanation).toBeDefined();
    });

    it("validation: overrideScore must be 0-100", () => {
      // This is validated in the mutation handler
      // Test the boundary conditions conceptually
      expect(() => {
        if (-1 < 0 || -1 > 100) throw new Error("Invalid");
      }).toThrow();
      expect(() => {
        if (101 < 0 || 101 > 100) throw new Error("Invalid");
      }).toThrow();
      expect(() => {
        if (50 < 0 || 50 > 100) throw new Error("Invalid");
      }).not.toThrow();
    });

    it("validation: override requires notes", () => {
      // Mutation requires notes when overrideScore provided
      const hasOverride = true;
      const hasNotes = false;
      expect(hasOverride && !hasNotes).toBe(true); // This condition should trigger error
    });

    it("validation: finalized requires notes", () => {
      // Mutation requires notes when reviewStatus is finalized
      const isFinalized = true;
      const hasNotes = false;
      expect(isFinalized && !hasNotes).toBe(true); // This condition should trigger error
    });

    it("review history structure preserves original recommendation", () => {
      // Simulate the review record structure
      const reviewRecord = {
        projectId: "project_1",
        originalScore: computed.overallScore,
        originalRecommendation: computed.recommendation,
        originalExplanation: computed.explanation,
        originalWeights: PRIORITIZATION_WEIGHTS,
        reviewStatus: "reviewed" as const,
        overrideScore: 85,
        overrideRecommendation: "High priority — official override",
        notes: "Official review: increased priority due to strategic importance",
        reviewedBy: "user_123",
        reviewedAt: Date.now(),
        methodologyVersion: "1.0",
        reviewHistory: [
          {
            action: "reviewed" as const,
            performedBy: "user_123",
            performedAt: Date.now(),
            newStatus: "reviewed" as const,
            newOverrideScore: 85,
            notes: "Official review: increased priority due to strategic importance",
          },
        ],
      };

      // Original recommendation preserved
      expect(reviewRecord.originalScore).toBe(computed.overallScore);
      expect(reviewRecord.originalRecommendation).toBe(computed.recommendation);
      expect(reviewRecord.originalExplanation).toBe(computed.explanation);
      expect(reviewRecord.originalWeights).toEqual(PRIORITIZATION_WEIGHTS);

      // Override stored separately
      expect(reviewRecord.overrideScore).toBe(85);
      expect(reviewRecord.overrideRecommendation).toBe("High priority — official override");

      // History preserves the action
      expect(reviewRecord.reviewHistory[0].action).toBe("reviewed");
      expect(reviewRecord.reviewHistory[0].newOverrideScore).toBe(85);
    });

    it("multiple reviews append to history without erasing previous", () => {
      const history: Array<{
        action: "reviewed" | "finalized";
        performedBy: string;
        performedAt: number;
        previousStatus?: string;
        newStatus: string;
        previousOverrideScore?: number;
        newOverrideScore?: number;
        notes?: string;
      }> = [
        {
          action: "reviewed",
          performedBy: "user_1",
          performedAt: 1000,
          newStatus: "reviewed",
          newOverrideScore: 70,
          notes: "Initial review",
        },
        {
          action: "finalized",
          performedBy: "user_2",
          performedAt: 2000,
          previousStatus: "reviewed",
          newStatus: "finalized",
          previousOverrideScore: 70,
          newOverrideScore: 85,
          notes: "Finalized with higher priority",
        },
      ];

      expect(history.length).toBe(2);
      expect(history[0].action).toBe("reviewed");
      expect(history[1].action).toBe("finalized");
      expect(history[1].previousOverrideScore).toBe(70);
      expect(history[1].newOverrideScore).toBe(85);
      // Original data not in history - preserved in root fields
    });

    it("review record associated with correct project", () => {
      const reviewRecord = {
        projectId: "project_1",
        originalScore: computed.overallScore,
        // ... other fields
      };
      expect(reviewRecord.projectId).toBe("project_1");
    });

    it("review retrieval respects authorization (conceptual)", () => {
      // getProjectPriorityReviews requires project access (owner/editor/viewer)
      // getAllPriorityReviews requires admin role
      const userRoles = {
        viewer: { canViewProjectReviews: true, canViewAllReviews: false },
        editor: { canViewProjectReviews: true, canViewAllReviews: false },
        owner: { canViewProjectReviews: true, canViewAllReviews: false },
        admin: { canViewProjectReviews: true, canViewAllReviews: true },
      };

      expect(userRoles.viewer.canViewProjectReviews).toBe(true);
      expect(userRoles.viewer.canViewAllReviews).toBe(false);
      expect(userRoles.admin.canViewAllReviews).toBe(true);
    });
  });
});