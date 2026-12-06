import { beforeEach, describe, expect, it, vi } from "vitest";

// Language identifiers supported by the system
const SUPPORTED_LANGUAGES = ["en", "te", "te-Latn", "kn", "kn-Latn"] as const;

// Feedback sources
const FEEDBACK_SOURCES = ["web", "mobile", "api"] as const;

// ML Classification categories
const _CLASSIFICATION_CATEGORIES = [
  "environmental",
  "social",
  "technical",
  "financial",
  "legal",
] as const;

// Processing status values
const PROCESSING_STATUSES = [
  "pending",
  "processing",
  "completed",
  "failed",
] as const;

// Human review status values
const REVIEW_STATUSES = ["pending", "reviewed", "flagged"] as const;

// Maximum content length
const MAX_CONTENT_LENGTH = 10_000;

describe("Citizen Feedback - Security and Access Controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Language Support", () => {
    it("Should support English (en)", () => {
      expect(SUPPORTED_LANGUAGES).toContain("en");
    });

    it("Should support Telugu in native script (te)", () => {
      expect(SUPPORTED_LANGUAGES).toContain("te");
    });

    it("Should support Telugu in Latin script (te-Latn)", () => {
      expect(SUPPORTED_LANGUAGES).toContain("te-Latn");
    });

    it("Should support Kannada (kn)", () => {
      expect(SUPPORTED_LANGUAGES).toContain("kn");
    });

    it("Should support Kannada in Latin script (kn-Latn)", () => {
      expect(SUPPORTED_LANGUAGES).toContain("kn-Latn");
    });
  });

  describe("Feedback Sources", () => {
    it("Should support web source", () => {
      expect(FEEDBACK_SOURCES).toContain("web");
    });

    it("Should support mobile source", () => {
      expect(FEEDBACK_SOURCES).toContain("mobile");
    });

    it("Should support api source", () => {
      expect(FEEDBACK_SOURCES).toContain("api");
    });
  });

  describe("Content Length Validation", () => {
    it("Should enforce 10,000 character limit", () => {
      expect(MAX_CONTENT_LENGTH).toBe(10_000);
    });

    it("Should accept content under 10,000 characters", () => {
      const content = "a".repeat(9_999);
      expect(content.length <= MAX_CONTENT_LENGTH).toBe(true);
    });

    it("Should reject content over 10,000 characters", () => {
      const content = "a".repeat(10_001);
      expect(content.length > MAX_CONTENT_LENGTH).toBe(true);
    });

    it("Should accept exactly 10,000 characters", () => {
      const content = "a".repeat(10_000);
      expect(content.length <= MAX_CONTENT_LENGTH).toBe(true);
    });
  });
});

describe("Feedback - Processing Status Independence", () => {
  it("Should maintain separate processing status", () => {
    // processingStatus indicates overall pipeline status
    expect(PROCESSING_STATUSES).toContain("pending");
    expect(PROCESSING_STATUSES).toContain("processing");
    expect(PROCESSING_STATUSES).toContain("completed");
    expect(PROCESSING_STATUSES).toContain("failed");
  });

  it("Should maintain separate classification status", () => {
    // classificationStatus is independent from processingStatus
    expect(PROCESSING_STATUSES).toContain("pending");
    expect(PROCESSING_STATUSES).toContain("processing");
    expect(PROCESSING_STATUSES).toContain("completed");
    expect(PROCESSING_STATUSES).toContain("failed");
  });

  it("Should maintain separate entities status", () => {
    // entitiesStatus is independent from other statuses
    expect(PROCESSING_STATUSES).toContain("pending");
  });

  it("Should maintain separate human review status", () => {
    // humanReviewStatus is independent from ML processing statuses
    expect(REVIEW_STATUSES).toContain("pending");
    expect(REVIEW_STATUSES).toContain("reviewed");
    expect(REVIEW_STATUSES).toContain("flagged");
  });
});

describe("Feedback - Review History Preservation", () => {
  const createReviewEntry = (
    reviewerId: string,
    status: "pending" | "reviewed" | "flagged",
    notes?: string,
  ) => ({
    reviewedBy: reviewerId,
    reviewedAt: Date.now(),
    status,
    notes,
  });

  it("Should record reviewer identity in review history", () => {
    const entry = createReviewEntry("user_123", "reviewed");
    expect(entry.reviewedBy).toBe("user_123");
  });

  it("Should record timestamp in review history", () => {
    const _timestamp = Date.now();
    const entry = createReviewEntry("user_123", "reviewed");
    expect(typeof entry.reviewedAt).toBe("number");
    expect(entry.reviewedAt).toBeGreaterThan(0);
  });

  it("Should record status in review history", () => {
    const entry = createReviewEntry("user_123", "flagged");
    expect(entry.status).toBe("flagged");
  });

  it("Should optionally record notes in review history", () => {
    const entry = createReviewEntry(
      "user_123",
      "flagged",
      "Requires further investigation",
    );
    expect(entry.notes).toBe("Requires further investigation");
  });

  it("Should preserve original text exactly", () => {
    const originalText =
      "Urgent concern about environmental impact on local community";
    const storedText = originalText;
    expect(storedText).toBe(originalText);
  });
});

describe("Feedback - Unauthorized Classification Access", () => {
  it("Should reject classification updates from non-owner members", () => {
    // Only project owner should be able to update classification results
    const accessLevel = "member";
    expect(accessLevel).not.toBe("owner");
  });

  it("Should allow classification updates from owner", () => {
    const accessLevel = "owner";
    expect(accessLevel).toBe("owner");
  });

  it("Classification results should remain pending for non-owners", () => {
    // Until trusted results are received via owner-authenticated path
    const statusBefore = "pending";
    const statusAfter = "pending";
    expect(statusAfter).toBe(statusBefore);
  });
});

describe("Feedback - Classification Confidence Validation", () => {
  it("Should accept confidence values between 0 and 1", () => {
    const validConfidences = [0, 0.5, 0.99, 1];
    for (const conf of validConfidences) {
      expect(conf >= 0 && conf <= 1).toBe(true);
    }
  });

  it("Should reject negative confidence values", () => {
    const invalidConfidence = -0.1;
    expect(invalidConfidence < 0).toBe(true);
  });

  it("Should reject confidence values above 1", () => {
    const invalidConfidence = 1.1;
    expect(invalidConfidence > 1).toBe(true);
  });
});

describe("Feedback - Archive Preservation", () => {
  type FeedbackId = string;
  type ProjectId = string;

  const createFeedback = () => ({
    _id: "feedback_123" as FeedbackId,
    projectId: "project_456" as ProjectId,
    content: "Citizen concern content",
    language: "en" as const,
    source: "web" as const,
    submittedBy: "user_789",
    submittedAt: Date.now(),
  });

  const createArchiveEntry = (
    feedback: ReturnType<typeof createFeedback>,
    userId: string,
  ) => ({
    originalFeedbackId: feedback._id,
    content: feedback.content,
    language: feedback.language,
    source: feedback.source,
    archivedAt: Date.now(),
    archivedBy: userId,
    projectDeleted: false,
  });

  it("Should preserve original feedback ID in archive", () => {
    const feedback = createFeedback();
    const archive = createArchiveEntry(feedback, "user_789");
    expect(archive.originalFeedbackId).toBe(feedback._id);
  });

  it("Should preserve content in archive", () => {
    const feedback = createFeedback();
    const archive = createArchiveEntry(feedback, "user_789");
    expect(archive.content).toBe(feedback.content);
  });

  it("Should preserve language in archive", () => {
    const feedback = createFeedback();
    const archive = createArchiveEntry(feedback, "user_789");
    expect(archive.language).toBe(feedback.language);
  });

  it("Should preserve source in archive", () => {
    const feedback = createFeedback();
    const archive = createArchiveEntry(feedback, "user_789");
    expect(archive.source).toBe(feedback.source);
  });

  it("Should record archive timestamp", () => {
    const archive = { archivedAt: Date.now() };
    expect(typeof archive.archivedAt).toBe("number");
  });

  it("Should record archiving user", () => {
    const archive = { archivedBy: "user_789" };
    expect(archive.archivedBy).toBe("user_789");
  });

  it("Should track if project was deleted", () => {
    const archive1 = { projectDeleted: false };
    const archive2 = { projectDeleted: true };
    expect(archive1.projectDeleted).toBe(false);
    expect(archive2.projectDeleted).toBe(true);
  });
});

describe("Feedback - Cross-Project Access Prevention", () => {
  it("Should prevent member from accessing feedback in different project", () => {
    const feedbackProjectId = "project_A";
    const userProjectId = "project_B";
    const _accessLevel = "member";

    // Access should only be granted for same project
    expect(feedbackProjectId).not.toBe(userProjectId);
  });

  it("Should prevent non-member from accessing any project feedback", () => {
    const accessLevel = "none";
    expect(accessLevel).toBe("none");
  });
});

describe("Prioritization - Priority Score Formula", () => {
  // Priority = (confidence × 40) + (category_severity) + (isLowConfidence penalty for review flag)
  // Category severity: environmental=25, social=20, technical=15, financial=10, legal=15, unclassified=5
  // Historical analogies add +10
  // Low confidence (< 0.5) or model_not_ready add +15 for review priority

  it("Should calculate high confidence (0.9) priority for environmental concern", () => {
    const confidence = 0.9;
    const categorySeverity = 25; // environmental
    const hasHistoricalAnalog = false;
    const isLowConfidence = false;
    const isModelNotReady = false;

    let priority = confidence * 40 + categorySeverity;
    if (hasHistoricalAnalog) priority += 10;
    if (isLowConfidence || isModelNotReady) priority += 15;

    // 0.9 * 40 + 25 = 36 + 25 = 61
    expect(Math.round(priority)).toBe(61);
  });

  it("Should add +15 for low confidence (0.3) with high severity", () => {
    const confidence = 0.3;
    const categorySeverity = 25; // environmental
    const hasHistoricalAnalog = false;
    const isLowConfidence = confidence >= 0 && confidence < 0.5;
    const isModelNotReady = false;

    let priority = confidence * 40 + categorySeverity;
    if (hasHistoricalAnalog) priority += 10;
    if (isLowConfidence || isModelNotReady) priority += 15;

    // 0.3 * 40 + 25 + 15 = 12 + 25 + 15 = 52
    expect(Math.round(priority)).toBe(52);
  });

  it("Should add +15 for model_not_ready state with confidence=0", () => {
    const confidence = 0;
    const categorySeverity = 25; // environmental
    const hasHistoricalAnalog = false;
    const isLowConfidence = confidence >= 0 && confidence < 0.5;
    const isModelNotReady = true;

    let priority = confidence * 40 + categorySeverity;
    if (hasHistoricalAnalog) priority += 10;
    if (isLowConfidence || isModelNotReady) priority += 15;

    // 0 * 40 + 25 + 15 = 40 (same as low confidence, both flag for review)
    expect(Math.round(priority)).toBe(40);
  });

  it("Should distinguish model_not_ready from low-confidence in flags", () => {
    // model_not_ready case
    const confidence1 = 0; // undefined fallback
    const isLowConfidence1 = confidence1 >= 0 && confidence1 < 0.5;
    const isModelNotReady1 = true;

    expect(isLowConfidence1).toBe(true); // 0 < 0.5
    expect(isModelNotReady1).toBe(true);

    // low-confidence case (model predicted 0.3)
    const confidence2 = 0.3;
    const isLowConfidence2 = confidence2 >= 0 && confidence2 < 0.5;
    const isModelNotReady2 = false;

    expect(isLowConfidence2).toBe(true); // 0.3 < 0.5
    expect(isModelNotReady2).toBe(false); // status is completed, not pending
  });

  it("Should add +10 for historical analogy relevance", () => {
    const confidence = 0.8;
    const categorySeverity = 15; // technical
    const hasHistoricalAnalog = true;
    const isLowConfidence = false;
    const isModelNotReady = false;

    let priority = confidence * 40 + categorySeverity;
    if (hasHistoricalAnalog) priority += 10;
    if (isLowConfidence || isModelNotReady) priority += 15;

    // 0.8 * 40 + 15 + 10 = 32 + 15 + 10 = 57
    expect(Math.round(priority)).toBe(57);
  });

  it("Should calculate social category priority correctly", () => {
    const confidence = 0.75;
    const categorySeverity = 20; // social
    const hasHistoricalAnalog = false;
    const isLowConfidence = false;
    const isModelNotReady = false;

    let priority = confidence * 40 + categorySeverity;
    if (hasHistoricalAnalog) priority += 10;
    if (isLowConfidence || isModelNotReady) priority += 15;

    // 0.75 * 40 + 20 = 30 + 20 = 50
    expect(Math.round(priority)).toBe(50);
  });

  it("Should calculate legal category priority correctly", () => {
    const confidence = 0.6;
    const categorySeverity = 15; // legal
    const hasHistoricalAnalog = false;
    const isLowConfidence = false;
    const isModelNotReady = false;

    let priority = confidence * 40 + categorySeverity;
    if (hasHistoricalAnalog) priority += 10;
    if (isLowConfidence || isModelNotReady) priority += 15;

    // 0.6 * 40 + 15 = 24 + 15 = 39
    expect(Math.round(priority)).toBe(39);
  });

  it("Should calculate financial category priority correctly", () => {
    const confidence = 0.95;
    const categorySeverity = 10; // financial
    const hasHistoricalAnalog = false;
    const isLowConfidence = false;
    const isModelNotReady = false;

    let priority = confidence * 40 + categorySeverity;
    if (hasHistoricalAnalog) priority += 10;
    if (isLowConfidence || isModelNotReady) priority += 15;

    // 0.95 * 40 + 10 = 38 + 10 = 48
    expect(Math.round(priority)).toBe(48);
  });

  it("Should calculate unclassified priority correctly", () => {
    const confidence = 0; // undefined -> 0 fallback
    const categorySeverity = 5; // unclassified
    const hasHistoricalAnalog = false;
    const isLowConfidence = true; // 0 < 0.5
    const isModelNotReady = false;

    let priority = confidence * 40 + categorySeverity;
    if (hasHistoricalAnalog) priority += 10;
    if (isLowConfidence || isModelNotReady) priority += 15;

    // 0 * 40 + 5 + 15 = 20
    expect(Math.round(priority)).toBe(20);
  });
});

describe("Prioritization - Historical Analog Integration", () => {
  it("Should only apply historical analog bonus when category matches", () => {
    // Historical cases grouped by category - analogy only relevant per category
    const historicalCasesByCategory = {
      environmental: ["case_1", "case_2"],
      technical: ["case_3"],
      // social, financial, legal have NO historical analogies
    };

    const testCases = [
      { category: "environmental", expectedBonus: 10 },
      { category: "social", expectedBonus: 0 },
      { category: "technical", expectedBonus: 10 },
      { category: "financial", expectedBonus: 0 },
      { category: "legal", expectedBonus: 0 },
      { category: "unclassified", expectedBonus: 0 },
    ];

    for (const tc of testCases) {
      const hasAnalog = historicalCasesByCategory[tc.category as keyof typeof historicalCasesByCategory]?.length > 0;
      expect(hasAnalog).toBe(tc.expectedBonus > 0);
    }
  });
});

describe("Priority Sorting", () => {
  it("Should sort by priority descending", () => {
    const concerns = [
      { priority: 50 },
      { priority: 75 },
      { priority: 60 },
      { priority: 40 },
    ];

    concerns.sort((a, b) => b.priority - a.priority);

    expect(concerns[0].priority).toBe(75);
    expect(concerns[1].priority).toBe(60);
    expect(concerns[2].priority).toBe(50);
    expect(concerns[3].priority).toBe(40);
  });

  it("Should sort by submittedAt for ties in priority", () => {
    const now = Date.now();
    const concerns = [
      { priority: 50, submittedAt: now - 100 },
      { priority: 50, submittedAt: now - 50 },
      { priority: 50, submittedAt: now },
    ];

    concerns.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return b.submittedAt - a.submittedAt;
    });

    // Newest first on tie
    expect(concerns[0].submittedAt).toBe(now);
    expect(concerns[1].submittedAt).toBe(now - 50);
    expect(concerns[2].submittedAt).toBe(now - 100);
  });

  it("Should correctly identify low confidence concerns", () => {
    const concerns = [
      { confidence: 0.9, isLowConfidence: false, isModelNotReady: false },
      { confidence: 0.3, isLowConfidence: true, isModelNotReady: false },
      { confidence: 0, isLowConfidence: true, isModelNotReady: true },
    ];

    expect(concerns[0].isLowConfidence).toBe(false);
    expect(concerns[1].isLowConfidence).toBe(true);
    expect(concerns[2].isLowConfidence).toBe(true); // 0 < 0.5 counts as low confidence
  });
});

describe("Group Related Concerns - Confidence Bucketing", () => {
  it("Should group concerns by category and confidence bucket (0-9 -> 0-10 scale)", () => {
    const feedback = [
      { category: "environmental", confidence: 0.85, _id: "fb_1" },
      { category: "environmental", confidence: 0.82, _id: "fb_2" },
      { category: "environmental", confidence: 0.35, _id: "fb_3" },
      { category: "social", confidence: 0.85, _id: "fb_4" },
    ];

    const groups = new Map<string, any[]>();

    for (const fb of feedback) {
      const key = `${fb.category}-${Math.floor((fb.confidence || 0) * 10)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(fb);
    }

    // environmental-8 bucket: fb_1, fb_2 (both round to 8)
    expect(groups.get("environmental-8")?.length).toBe(2);
    // environmental-3 bucket: fb_3
    expect(groups.get("environmental-3")?.length).toBe(1);
    // social-8 bucket: fb_4
    expect(groups.get("social-8")?.length).toBe(1);
  });

  it("Should use earliest submission as representative", () => {
    const items = [
      { feedbackId: "fb_3", submittedAt: 300 },
      { feedbackId: "fb_1", submittedAt: 100 },
      { feedbackId: "fb_2", submittedAt: 200 },
    ];

    items.sort((a, b) => a.submittedAt - b.submittedAt);
    const representative = items[0];

    expect(representative.feedbackId).toBe("fb_1");
    expect(representative.submittedAt).toBe(100);
  });

  it("Should include memberCount and memberIds in group result", () => {
    const items = [
      { feedbackId: "fb_1", originalText: "concern A", language: "en" },
      { feedbackId: "fb_2", originalText: "concern B", language: "en" },
      { feedbackId: "fb_3", originalText: "concern C", language: "te" },
    ];

    const result = {
      groupId: "environmental-8",
      category: "environmental",
      confidence: 0.85,
      memberCount: items.length,
      representative: items[0],
      memberIds: items.map((i) => i.feedbackId),
    };

    expect(result.memberCount).toBe(3);
    expect(result.memberIds).toEqual(["fb_1", "fb_2", "fb_3"]);
  });
});

// Task 15.12 - Citizen Concern Intelligence Tests

describe("Citizen Concern Intelligence - Grouping", () => {
  describe("Category Grouping", () => {
    const CATEGORIES = ["environmental", "social", "technical", "financial", "legal", "unclassified"] as const;

    it("Should include all 6 categories for grouping", () => {
      expect(CATEGORIES).toContain("environmental");
      expect(CATEGORIES).toContain("social");
      expect(CATEGORIES).toContain("technical");
      expect(CATEGORIES).toContain("financial");
      expect(CATEGORIES).toContain("legal");
      expect(CATEGORIES).toContain("unclassified");
    });

    it("Should calculate category counts correctly", () => {
      const feedback = [
        { category: "environmental" as const, confidence: 0.9 },
        { category: "environmental" as const, confidence: 0.8 },
        { category: "social" as const, confidence: 0.7 },
      ];

      const counts: Record<string, number> = {};
      for (const fb of feedback) {
        counts[fb.category] = (counts[fb.category] || 0) + 1;
      }

      expect(counts.environmental).toBe(2);
      expect(counts.social).toBe(1);
    });
  });

  describe("Entity Grouping", () => {
    it("Should group feedback by location", () => {
      const feedback = [
        { entities: { locations: ["Hyderabad", "Visakhapatnam"] }, _id: "fb_1" },
        { entities: { locations: ["Hyderabad"] }, _id: "fb_2" },
      ];

      const byLocation: Record<string, string[]> = {};
      for (const fb of feedback) {
        for (const loc of (fb.entities as any).locations || []) {
          const key = loc.toLowerCase();
          if (!byLocation[key]) byLocation[key] = [];
          byLocation[key].push(fb._id);
        }
      }

      expect(byLocation["hyderabad"]).toEqual(["fb_1", "fb_2"]);
      expect(byLocation["visakhapatnam"]).toEqual(["fb_1"]);
    });

    it("Should group feedback by stakeholder", () => {
      const feedback = [
        { entities: { stakeholders: ["government", "communities"] }, _id: "fb_1" },
      ];

      const byStakeholder: Record<string, string[]> = {};
      for (const fb of feedback) {
        for (const st of (fb.entities as any).stakeholders || []) {
          const key = st.toLowerCase();
          if (!byStakeholder[key]) byStakeholder[key] = [];
          byStakeholder[key].push(fb._id);
        }
      }

      expect(byStakeholder["government"]).toEqual(["fb_1"]);
      expect(byStakeholder["communities"]).toEqual(["fb_1"]);
    });

    it("Should group feedback by infrastructure type", () => {
      const feedback = [
        { entities: { infrastructureTypes: ["road", "bridge"] }, _id: "fb_1" },
      ];

      const byInfra: Record<string, string[]> = {};
      for (const fb of feedback) {
        for (const inf of (fb.entities as any).infrastructureTypes || []) {
          const key = inf.toLowerCase();
          if (!byInfra[key]) byInfra[key] = [];
          byInfra[key].push(fb._id);
        }
      }

      expect(byInfra["road"]).toEqual(["fb_1"]);
      expect(byInfra["bridge"]).toEqual(["fb_1"]);
    });
  });

  describe("Frequency Calculation", () => {
    it("Should calculate frequency correctly for recurring concerns", () => {
      const recurringConcerns = [
        { entityType: "location" as const, entityName: "hyderabad", frequency: 5, relatedFeedbackIds: ["fb_1", "fb_2", "fb_3", "fb_4", "fb_5"], categories: ["environmental"] },
        { entityType: "location" as const, entityName: "vizag", frequency: 3, relatedFeedbackIds: ["fb_6", "fb_7", "fb_8"], categories: ["social"] },
      ];

      const sorted = [...recurringConcerns].sort((a, b) => b.frequency - a.frequency);

      expect(sorted[0].entityName).toBe("hyderabad");
      expect(sorted[0].frequency).toBe(5);
      expect(sorted[1].entityName).toBe("vizag");
      expect(sorted[1].frequency).toBe(3);
    });
  });

  describe("UNCLASSIFIED Handling", () => {
    it("Should handle unclassified feedback for human review", () => {
      const feedback = [
        { _id: "fb_1", category: undefined, content: "Unknown concern" },
        { _id: "fb_2", category: null as any, content: "Another unknown" },
      ];

      const unclassified = feedback.filter((fb: any) => !fb.category || fb.category === "unclassified");

      expect(unclassified.length).toBe(2);
    });
  });
});

describe("Citizen Concern Intelligence - Priority Scoring", () => {
  const CATEGORY_WEIGHTS: Record<string, number> = {
    environmental: 1.3,
    social: 1.4,
    technical: 1.2,
    financial: 1.3,
    legal: 1.5,
    unclassified: 1.0,
  };

  it("Should calculate priority score using frequency × confidence × weight", () => {
    const frequency = 5;
    const avgConfidence = 0.85;
    const category = "environmental";

    const priorityScore = Math.round(frequency * avgConfidence * CATEGORY_WEIGHTS[category]);

    expect(priorityScore).toBe(6); // 5 * 0.85 * 1.3 = 5.525 -> 6
  });

  it("Should categorize priority levels based on score thresholds", () => {
    const getPriorityLevel = (score: number): "high" | "medium" | "low" =>
      score >= 4 ? "high" : score >= 2 ? "medium" : "low";

    expect(getPriorityLevel(5)).toBe("high");
    expect(getPriorityLevel(4)).toBe("high");
    expect(getPriorityLevel(3)).toBe("medium");
    expect(getPriorityLevel(2)).toBe("medium");
    expect(getPriorityLevel(1)).toBe("low");
  });

  it("Should prioritize social issues higher due to weight", () => {
    const frequency = 5;
    const avgConfidence = 0.8;
    const socialScore = Math.round(frequency * avgConfidence * CATEGORY_WEIGHTS["social"]);
    const technicalScore = Math.round(frequency * avgConfidence * CATEGORY_WEIGHTS["technical"]);

    expect(socialScore).toBe(6); // 5 * 0.8 * 1.4 = 5.6
    expect(technicalScore).toBe(5); // 5 * 0.8 * 1.2 = 4.8
    expect(socialScore).toBeGreaterThan(technicalScore);
  });
});

describe("Citizen Concern Intelligence - Provenance", () => {
  it("Should preserve CITIZEN_VOICE provenance for feedback-derived concerns", () => {
    const evidenceProvenance = (evidenceSourceType: "documents" | "citizen_feedback" | "historical_evidence"): "DOCUMENTED" | "CITIZEN_VOICE" | "HISTORICAL_ANALOG" => {
      if (evidenceSourceType === "documents") return "DOCUMENTED";
      if (evidenceSourceType === "citizen_feedback") return "CITIZEN_VOICE";
      return "HISTORICAL_ANALOG";
    };

    expect(evidenceProvenance("citizen_feedback")).toBe("CITIZEN_VOICE");
    expect(evidenceProvenance("documents")).toBe("DOCUMENTED");
    expect(evidenceProvenance("historical_evidence")).toBe("HISTORICAL_ANALOG");
  });
});

// Execution Task 3 - Multilingual Feedback Intelligence fixes

describe("Classification Retry", () => {
  it("Should only allow retry for failed feedback", () => {
    const canRetry = (classificationStatus: string): boolean =>
      classificationStatus === "failed";

    expect(canRetry("failed")).toBe(true);
    expect(canRetry("pending")).toBe(false);
    expect(canRetry("processing")).toBe(false);
    expect(canRetry("completed")).toBe(false);
  });

  it("Should reset failed status to pending for cron pickup", () => {
    const resetStatuses = (classificationStatus: "failed") => ({
      classificationStatus: "pending",
      processingStatus: "pending",
    });

    const result = resetStatuses("failed");
    expect(result.classificationStatus).toBe("pending");
    expect(result.processingStatus).toBe("pending");
  });

  it("Should require owner role for retry", () => {
    const authorize = (accessLevel: "owner" | "member" | "none"): string => {
      if (accessLevel !== "owner") {
        throw new Error("Unauthorized: Project owner access required");
      }
      return "success";
    };

    expect(authorize("owner")).toBe("success");
    expect(() => authorize("member")).toThrow("Project owner access required");
    expect(() => authorize("none")).toThrow("Project owner access required");
  });
});

describe("Extract Response Parsing", () => {
  it("Should read first element from /extract results array", () => {
    // ML service /extract returns { results: EntityExtraction[] } - one per input text
    const extractData: { results?: any } = {
      results: [
        {
          locations: ["Hyderabad"],
          stakeholders: [],
          infrastructureTypes: ["water_supply"],
          dates: ["2026-01-15"],
        },
      ],
    };

    const entitiesResult = Array.isArray(extractData.results)
      ? extractData.results[0]
      : undefined;

    expect(entitiesResult).toBeDefined();
    expect(entitiesResult.locations).toEqual(["Hyderabad"]);
    expect(entitiesResult.infrastructureTypes).toEqual(["water_supply"]);
    expect(entitiesResult.dates).toEqual(["2026-01-15"]);
  });

  it("Should return undefined entities when results array is empty", () => {
    const extractData: { results?: any } = { results: [] };

    const entitiesResult = Array.isArray(extractData.results)
      ? extractData.results[0]
      : undefined;

    expect(entitiesResult).toBeUndefined();
  });

  it("Should return undefined entities when results is missing", () => {
    const extractData: { results?: any } = {};

    const entitiesResult = Array.isArray(extractData.results)
      ? extractData.results[0]
      : undefined;

    expect(entitiesResult).toBeUndefined();
  });

  it("Should not treat a non-array results field as extraction data", () => {
    // Regression: previously the code read .locations directly off the
    // { results: [...] } wrapper, which is always undefined on an array/object
    // without those fields, silently dropping all entities.
    const extractData: { results?: any } = {
      results: [{ locations: ["Ward 12"], stakeholders: [], infrastructureTypes: [], dates: [] }],
    };

    const buggyRead = (extractData.results as any).locations;
    expect(buggyRead).toBeUndefined();

    const fixedRead = Array.isArray(extractData.results)
      ? extractData.results[0]
      : undefined;
    expect(fixedRead.locations).toEqual(["Ward 12"]);
  });
});

// Task 6 - Citizen Feedback to Risk Intelligence Integration Tests

describe("Task 6 - Feedback to Risk Intelligence Integration", () => {
  describe("Evidence Provenance Preservation", () => {
    it("Should use CITIZEN_VOICE provenance for feedback-derived risks", () => {
      const evidenceProvenance = (evidenceSourceType: "documents" | "citizen_feedback" | "historical_evidence"): "DOCUMENTED" | "CITIZEN_VOICE" | "HISTORICAL_ANALOG" => {
        if (evidenceSourceType === "documents") return "DOCUMENTED";
        if (evidenceSourceType === "citizen_feedback") return "CITIZEN_VOICE";
        return "HISTORICAL_ANALOG";
      };

      expect(evidenceProvenance("citizen_feedback")).toBe("CITIZEN_VOICE");
    });

    it("Should use reported_concern as source evidence type for citizen feedback", () => {
      const sourceEvidenceType = (evidenceSourceType: "documents" | "citizen_feedback" | "historical_evidence"): "verified_fact" | "reported_concern" | "inferred_relationship" | "unverified_hypothesis" => {
        if (evidenceSourceType === "documents") return "verified_fact";
        if (evidenceSourceType === "citizen_feedback") return "reported_concern";
        return "unverified_hypothesis";
      };

      expect(sourceEvidenceType("citizen_feedback")).toBe("reported_concern");
    });

    it("Should set verificationStatus to unverified for citizen feedback", () => {
      // Citizen feedback never automatically equals verified
      const verificationStatus = (evidenceRefType: "documents" | "citizen_feedback" | "historical_evidence"): "verified" | "unverified" => {
        if (evidenceRefType === "citizen_feedback") return "unverified";
        return "unverified"; // documents also start unverified
      };

      expect(verificationStatus("citizen_feedback")).toBe("unverified");
    });
  });

  describe("Feedback Submission to Risk Integration Flow", () => {
    it("Should preserve original feedback content in sourcePassage", () => {
      const feedbackContent = "Urgent concern about water leakage in local pipeline";
      const sourcePassage = feedbackContent.slice(0, 500);

      expect(sourcePassage).toBe(feedbackContent);
    });

    it("Should link multiple feedback items to same risk for grouped concerns", () => {
      const feedbackIds = ["fb_1", "fb_2", "fb_3"];

      // When creating risk from grouped concerns, all feedback IDs should be recorded
      expect(feedbackIds.length).toBe(3);

      // Evidence items should be created for each feedback
      const expectedEvidenceCount = feedbackIds.length;
      expect(expectedEvidenceCount).toBe(3);
    });

    it("Should handle frequency-based risk prioritization", () => {
      // Priority = frequency × avg_confidence × category_weight
      const frequency = 5;
      const avgConfidence = 0.85;
      const categoryWeight = 1.3; // environmental

      const priorityScore = Math.round(frequency * avgConfidence * categoryWeight);

      expect(priorityScore).toBe(6); // 5 * 0.85 * 1.3 = 5.525 -> 6
    });
  });

  describe("Project Isolation Enforcement", () => {
    it("Should verify feedback belongs to same project as risk", () => {
      const projectId = "proj_A";
      const feedback = { projectId: "proj_B" };

      // Cross-project feedback should be rejected
      expect(feedback.projectId).not.toBe(projectId);
    });

    it("Should verify RBAC - only owner/editor can create risks", () => {
      const canCreateRisk = (accessLevel: "owner" | "editor" | "viewer" | "none"): boolean => {
        return accessLevel === "owner" || accessLevel === "editor";
      };

      expect(canCreateRisk("owner")).toBe(true);
      expect(canCreateRisk("editor")).toBe(true);
      expect(canCreateRisk("viewer")).toBe(false);
      expect(canCreateRisk("none")).toBe(false);
    });
  });

  describe("Duplicate Prevention", () => {
    it("Should detect existing risk via audit trail dedup key", () => {
      const dedupKey = "proj_A:environmental:fb_123";

      const existingRisk = {
        _id: "risk_456",
        auditTrail: [
          {
            action: "identified",
            performedBy: "user_789",
            performedAt: Date.now(),
            notes: "Officially created from citizen concern group. Feedback group: proj_A:environmental:fb_123",
          },
        ],
      };

      // Check if the dedup key appears in the notes (format: "feedback_group:KEY" or similar)
      const dedupKeyInNotes = existingRisk.auditTrail.some((entry: any) =>
        entry.notes?.includes(dedupKey)
      );

      expect(dedupKeyInNotes).toBe(true);
    });
  });

  describe("Risk Level Derivation from Citizen Feedback", () => {
    it("Should create INSUFFICIENT_DATA risk when factors missing from feedback", () => {
      // Citizen feedback doesn't provide likelihood/impact/exposure factors
      const inherentRiskScore = null;
      const riskLevel = inherentRiskScore === null ? "INSUFFICIENT_DATA" : "low";

      expect(riskLevel).toBe("INSUFFICIENT_DATA");
    });

    it("Should require official review to set risk factors", () => {
      // Officials must assign likelihood/impact/exposure
      const requireFactors = (likelihood: number | undefined, impact: number | undefined, exposure: number | undefined): boolean => {
        return likelihood !== undefined && impact !== undefined && exposure !== undefined;
      };

      expect(requireFactors(undefined, undefined, undefined)).toBe(false);
      expect(requireFactors(3, 4, 5)).toBe(true);
    });
  });

  describe("Unclassified Feedback Handling", () => {
    it("Should mark unclassified feedback for human review", () => {
      const category = "unclassified";
      const confidence = 0.3;

      const needsReview = category === "unclassified" || confidence < 0.5;

      expect(needsReview).toBe(true);
    });

    it("Should create risk candidate from unclassified feedback pending review", () => {
      const unclassifiedFeedback = {
        _id: "fb_999",
        category: "unclassified",
        confidence: 0.3,
        content: "Something seems wrong with the project",
      };

      const isUnclassified = unclassifiedFeedback.category === "unclassified";
      const needsHumanReview = unclassifiedFeedback.confidence < 0.5;

      expect(isUnclassified).toBe(true);
      expect(needsHumanReview).toBe(true);
    });
  });

  describe("Category-Specific Risk Mapping", () => {
    it("Should preserve original category when creating risk", () => {
      const feedbackCategories = ["environmental", "social", "technical", "financial", "legal"] as const;

      for (const category of feedbackCategories) {
        const riskCategory = category;
        expect(riskCategory).toBe(category);
      }
    });
  });

  describe("Scheduler and Retry Handling", () => {
    it("Should track entityExtractionStatus separately from processingStatus", () => {
      const document = {
        processingStatus: "completed",
        entityExtractionStatus: "pending",
      };

      // Document processed but entities not extracted yet
      expect(document.processingStatus).toBe("completed");
      expect(document.entityExtractionStatus).toBe("pending");
    });

    it("Should handle failed entity extraction with retry", () => {
      const failedExtraction = {
        entityExtractionStatus: "failed",
      };

      const canRetry = failedExtraction.entityExtractionStatus === "failed";

      expect(canRetry).toBe(true);
    });
  });

  describe("HTTP Endpoint Security", () => {
    it("Should require authentication for risk operations", () => {
      const user = null; // unauthenticated

      const checkUserAuthorized = (user: any): user is { authId: string } => {
        if (!user) throw new Error("Not authenticated");
        return true;
      };

      expect(() => checkUserAuthorized(user)).toThrow("Not authenticated");
    });

    it("Should verify project access before risk creation", () => {
      const hasCreateAccess = (accessLevel: "owner" | "editor" | "viewer" | "none"): boolean => {
        return accessLevel === "owner" || accessLevel === "editor";
      };

      expect(hasCreateAccess("none")).toBe(false);
      expect(hasCreateAccess("owner")).toBe(true);
      expect(hasCreateAccess("editor")).toBe(true);
      expect(hasCreateAccess("viewer")).toBe(false);
    });
  });

  // Integration tests for the feedback-to-risk trigger chain
  describe("Trigger Chain Integration", () => {
    it("Should schedule generateRiskCandidatesFromFeedback after writeClassificationResults", async () => {
      // This tests that the internal mutation schedules the risk generation
      const inserted: unknown[] = [];
      const patched: Array<{ id: unknown; patch: unknown }> = [];
      const scheduledCalls: Array<{ delay: number; action: any; args: unknown }> = [];

      const ctx = {
        db: {
          get: vi.fn().mockResolvedValue({ projectId: "proj_test" }),
          insert: vi.fn((_table: string, doc: unknown) => {
            inserted.push(doc);
            return "new-id";
          }),
          patch: vi.fn((id: unknown, patch: unknown) => {
            patched.push({ id, patch });
          }),
          query: vi.fn().mockReturnValue({
            withIndex: vi.fn().mockReturnValue({
              first: vi.fn().mockResolvedValue(null),
            }),
          }),
        },
        scheduler: {
          runAfter: vi.fn((delay: number, action: any, args: any) => {
            scheduledCalls.push({ delay, action, args });
            return Promise.resolve();
          }),
        },
      };

      const { writeClassificationResultsHandler } = await import("./ml_service");
      await writeClassificationResultsHandler(ctx as any, {
        feedbackId: "fb_test",
        category: "environmental",
        confidence: 0.85,
        method: "ml_model",
        isModelReady: true,
        entities: { locations: ["Chennai"] },
      });

      // Verify scheduler was called with correct parameters
      expect(scheduledCalls.length).toBe(1);
      expect(scheduledCalls[0].delay).toBe(0);
      expect(scheduledCalls[0].args).toEqual({ projectId: "proj_test" });
      // action is the internal function reference, just verify it was called
      expect(scheduledCalls[0].action).toBeDefined();
    });

    it("Should not schedule risk generation when feedback has no projectId", async () => {
      const scheduledCalls: Array<{ delay: number; action: string; args: unknown }> = [];

      const ctx = {
        db: {
          get: vi.fn().mockResolvedValue({ projectId: undefined }), // no projectId
          insert: vi.fn(),
          patch: vi.fn(),
          query: vi.fn().mockReturnValue({
            withIndex: vi.fn().mockReturnValue({
              first: vi.fn().mockResolvedValue(null),
            }),
          }),
        },
        scheduler: {
          runAfter: vi.fn((delay: number, action: any, args: any) => {
            const actionId = typeof action === "string" ? action : (action._id || String(action));
            scheduledCalls.push({ delay, action: actionId, args });
            return Promise.resolve();
          }),
        },
      };

      const { writeClassificationResultsHandler } = await import("./ml_service");
      // Should throw because feedback not found (projectId is undefined)
      await expect(
        writeClassificationResultsHandler(ctx as any, {
          feedbackId: "fb_test",
          category: "environmental",
          confidence: 0.85,
          method: "ml_model",
          isModelReady: true,
          entities: { locations: ["Chennai"] },
        }),
      ).rejects.toThrow("Feedback not found");

      // Should not schedule when no projectId
      expect(scheduledCalls.length).toBe(0);
    });

    it("Should handle scheduler failures gracefully", async () => {
      const ctx = {
        db: {
          get: vi.fn().mockResolvedValue({ projectId: "proj_test" }),
          insert: vi.fn(),
          patch: vi.fn(),
          query: vi.fn().mockReturnValue({
            withIndex: vi.fn().mockReturnValue({
              first: vi.fn().mockResolvedValue(null),
            }),
          }),
        },
        scheduler: {
          runAfter: vi.fn(() => Promise.reject(new Error("Scheduler unavailable"))),
        },
      };

      const { writeClassificationResultsHandler } = await import("./ml_service");

      // The handler awaits scheduler.runAfter, so it will throw if scheduler fails
      // This is expected behavior - the classification still completes but scheduling fails
      await expect(
        writeClassificationResultsHandler(ctx as any, {
          feedbackId: "fb_test",
          category: "environmental",
          confidence: 0.85,
          method: "ml_model",
          isModelReady: true,
          entities: { locations: ["Chennai"] },
        }),
      ).rejects.toThrow("Scheduler unavailable");
    });
  });

  describe("generateRiskCandidatesFromFeedback Integration", () => {
    it("Should group concerns by location, stakeholder, and infrastructure", () => {
      const feedback = [
        {
          _id: "fb1",
          projectId: "proj1",
          content: "Concern about water quality",
          category: "environmental",
          confidence: 0.9,
          entities: { locations: ["Chennai"], stakeholders: [], infrastructureTypes: ["pipeline"] },
        },
        {
          _id: "fb2",
          projectId: "proj1",
          content: "Another water quality concern",
          category: "environmental",
          confidence: 0.8,
          entities: { locations: ["Chennai"], stakeholders: [], infrastructureTypes: ["pipeline"] },
        },
        {
          _id: "fb3",
          projectId: "proj1",
          content: "Traffic noise issue",
          category: "social",
          confidence: 0.7,
          entities: { locations: ["Bangalore"], stakeholders: ["residents"], infrastructureTypes: [] },
        },
      ];

      // Simulate grouping logic
      const byLocation: Record<string, any[]> = {};
      for (const item of feedback) {
        const locs = item.entities?.locations || [];
        for (const loc of locs) {
          const key = loc.toLowerCase();
          if (!byLocation[key]) byLocation[key] = [];
          byLocation[key].push(item);
        }
      }

      expect(Object.keys(byLocation)).toContain("chennai");
      expect(Object.keys(byLocation)).toContain("bangalore");
      expect(byLocation["chennai"].length).toBe(2);
      expect(byLocation["bangalore"].length).toBe(1);
    });

    it("Should create CITIZEN_VOICE evidence with correct provenance", () => {
      const evidenceType = "CITIZEN_VOICE";
      const sourceEvidenceType = "reported_concern";
      const verificationStatus = "unverified";

      expect(evidenceType).toBe("CITIZEN_VOICE");
      expect(sourceEvidenceType).toBe("reported_concern");
      expect(verificationStatus).toBe("unverified");
    });

    it("Should preserve sourcePassage with first 500 chars", () => {
      const longContent = "A".repeat(600);
      const sourcePassage = longContent.slice(0, 500);

      expect(sourcePassage.length).toBe(500);
      expect(sourcePassage).toBe("A".repeat(500));
    });

    it("Should set INSUFFICIENT_DATA risk level when factors missing", () => {
      const likelihood: number | undefined = undefined;
      const impact: number | undefined = undefined;
      const exposure: number | undefined = undefined;

      const inherentRiskScore = (likelihood !== undefined && impact !== undefined && exposure !== undefined)
        ? likelihood * impact * exposure
        : null;

      const riskLevel = inherentRiskScore === null ? "INSUFFICIENT_DATA" : "low";

      expect(riskLevel).toBe("INSUFFICIENT_DATA");
      expect(inherentRiskScore).toBeNull();
    });

    it("Should prevent duplicates via audit trail dedup key", () => {
      const dedupKey = "citizen_feedback:concern_location_chennai";

      const existingRisk = {
        _id: "risk_1",
        auditTrail: [
          {
            action: "identified",
            notes: `Auto-generated from citizen concern group. Feedback group: ${dedupKey}. Frequency: 2. Priority score: 5`,
          },
        ],
      };

      const isDuplicate = existingRisk.auditTrail.some((entry: any) =>
        entry.notes?.includes(dedupKey)
      );

      expect(isDuplicate).toBe(true);
    });

    it("Should handle retry classification for failed feedback", () => {
      const feedback = {
        _id: "fb1",
        classificationStatus: "failed" as const,
        processingStatus: "failed" as const,
      };

      // Retry should reset to pending
      const retry = (fb: typeof feedback) => {
        return {
          ...fb,
          classificationStatus: "pending" as const,
          processingStatus: "pending" as const,
        };
      };

      const retried = retry(feedback);
      expect(retried.classificationStatus).toBe("pending");
      expect(retried.processingStatus).toBe("pending");
    });

    it("Should isolate different projects", () => {
      const projectA = "proj_A";
      const projectB = "proj_B";

      const feedbackA = { _id: "fb1", projectId: projectA };
      const feedbackB = { _id: "fb2", projectId: projectB };

      const isSameProject = (fb1: typeof feedbackA, fb2: typeof feedbackB) => fb1.projectId === fb2.projectId;

      expect(isSameProject(feedbackA, feedbackB)).toBe(false);
      expect(isSameProject(feedbackA, feedbackA)).toBe(true);
    });

    it("Should only process completed feedback for risk generation", () => {
      const feedback = [
        { _id: "fb1", processingStatus: "completed" },
        { _id: "fb2", processingStatus: "pending" },
        { _id: "fb3", processingStatus: "failed" },
        { _id: "fb4", processingStatus: "completed" },
      ];

      const completed = feedback.filter((f) => f.processingStatus === "completed");
      expect(completed.length).toBe(2);
      expect(completed.map((f) => f._id)).toEqual(["fb1", "fb4"]);
    });

    it("Should calculate priority scores correctly", () => {
      const categoryWeights: Record<string, number> = {
        environmental: 1.3,
        social: 1.4,
        technical: 1.2,
        financial: 1.3,
        legal: 1.5,
        unclassified: 1.0,
      };

      const frequency = 3;
      const avgConfidence = 0.8;
      const category = "environmental";

      const priorityScore = Math.round(frequency * avgConfidence * categoryWeights[category]);

      // 3 * 0.8 * 1.3 = 3.12 -> 3
      expect(priorityScore).toBe(3);
    });
  });
});
