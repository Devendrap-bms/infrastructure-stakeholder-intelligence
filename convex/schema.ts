import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  citizenCategoryValidator,
  documentVisibilityValidator,
  languageValidator,
  projectDetailFields,
} from "./project_fields";

export default defineSchema({
  // App-level user profiles with role-based access control
  // Linked to Better Auth user via authId
  user: defineTable({
    authId: v.string(),
    name: v.string(),
    email: v.string(),
    role: v.union(
      v.literal("admin"),
      v.literal("department_admin"),
      v.literal("project_manager"),
      v.literal("analyst"),
      v.literal("citizen"),
    ),
    verificationStatus: v.union(v.literal("unverified"), v.literal("verified")),
    isBlocked: v.boolean(),
    registrationCompleted: v.boolean(),
    createdAt: v.number(),
    // Department association for department_admin role
    departmentId: v.optional(v.id("departments")),
    // Profile fields collected during profile completion (all optional for old records)
    phone: v.optional(v.string()),
    preferredLanguage: v.optional(languageValidator),
    state: v.optional(v.string()),
    district: v.optional(v.string()),
    city: v.optional(v.string()),
    designation: v.optional(v.string()),
    profileCompletedAt: v.optional(v.number()),
    // Official access a citizen has asked for. It grants nothing until an admin approves it.
    requestedRole: v.optional(
      v.union(
        v.literal("project_manager"),
        v.literal("department_admin"),
        v.literal("analyst"),
      ),
    ),
    requestedRoleAt: v.optional(v.number()),
  })
    .index("email", ["email"])
    .index("authId", ["authId"])
    .index("by_department", ["departmentId"]),

  // Departments table for department-level isolation
  departments: defineTable({
    name: v.string(),
    description: v.string(),
    code: v.string(), // Short code for identification (e.g., "PWD", "IRRIGATION")
    createdAt: v.number(),
    updatedAt: v.number(),
    createdBy: v.string(), // authId of admin who created
    isActive: v.boolean(),
  })
    .index("by_code", ["code"])
    .index("by_active", ["isActive"]),

  // Department membership table
  department_members: defineTable({
    departmentId: v.id("departments"),
    userId: v.string(), // authId
    role: v.union(v.literal("admin"), v.literal("member")),
    joinedAt: v.number(),
  })
    .index("by_department", ["departmentId"])
    .index("by_user", ["userId"])
    .index("by_department_user", ["departmentId", "userId"]),

  // Project scope table
  projects: defineTable({
    name: v.string(),
    description: v.string(),
    location: v.object({
      lat: v.number(),
      lng: v.number(),
      address: v.optional(v.string()),
    }),
    startDate: v.number(),
    expectedEndDate: v.union(v.null(), v.number()),
    status: v.union(
      v.literal("planning"),
      v.literal("active"),
      v.literal("completed"),
      v.literal("cancelled"),
    ),
    publicationStatus: v.union(
      v.literal("draft"),
      v.literal("planned"),
      v.literal("published"),
      v.literal("unpublished"),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
    ownerId: v.string(),
    publishedAt: v.optional(v.number()),
    initialRiskAnalysisStatus: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("processing"),
        v.literal("completed"),
        v.literal("partial"),
        v.literal("failed"),
      ),
    ),
    initialRiskAnalysisError: v.optional(v.string()),
    initialRiskAnalysisUpdatedAt: v.optional(v.number()),
    initialRiskAnalysisSummary: v.optional(v.string()),
    ...projectDetailFields,
    // Department association for department-level scoping
    departmentId: v.optional(v.id("departments")),
  })
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"])
    .index("by_owner", ["ownerId"])
    .index("by_publicationStatus", ["publicationStatus"])
    .index("by_department", ["departmentId"]),

  // Project membership table
  project_members: defineTable({
    projectId: v.id("projects"),
    userId: v.string(),
    role: v.union(v.literal("owner"), v.literal("editor"), v.literal("viewer")),
    joinedAt: v.number(),
  })
    .index("project_user", ["projectId", "userId"])
    .index("user_projects", ["userId", "projectId"]),

  // Document management table
  documents: defineTable({
    projectId: v.id("projects"),
    fileName: v.string(),
    documentType: v.union(
      v.literal("DPR"),
      v.literal("EIA"),
      v.literal("ESIA"),
      v.literal("EMP"),
      v.literal("SIA"),
      v.literal("feasibility_report"),
      v.literal("public_hearing_record"),
      v.literal("project_proposal"),
      v.literal("technical_design"),
      v.literal("engineering_drawings"),
      v.literal("structural_design"),
      v.literal("boq"),
      v.literal("construction_specifications"),
      v.literal("tender_notice"),
      v.literal("work_order"),
      v.literal("contract_agreement"),
      v.literal("monthly_progress_report"),
      v.literal("inspection_report"),
      v.literal("audit_report"),
      v.literal("completion_report"),
      v.literal("land_acquisition"),
      v.literal("noc"),
      v.literal("geographical_map"),
      v.literal("site_photograph"),
      v.literal("supporting_report"),
    ),
    mimeType: v.string(),
    fileSize: v.number(),
    storageId: v.string(),
    version: v.number(),
    provenance: v.string(),
    uploadStatus: v.union(
      v.literal("pending"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    processingStatus: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    processingError: v.optional(v.string()),
    // Processing attempt identifier for stale worker protection
    // Incremented on each claim; completion/failure must match the active attempt
    processingAttempt: v.number(),
    // Processing lease expiry - explicit lease mechanism for long-running processing
    // Set on claim, renewed by heartbeat; abandoned recovery checks lease expiry
    processingLeaseExpiresAt: v.optional(v.number()),
    // Entity extraction status - tracked separately from document processing
    entityExtractionStatus: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    entityExtractionAttempt: v.optional(v.number()),
    // Expected total chunk count for the current document version
    // Used to verify all chunks are persisted before marking completed
    totalChunks: v.optional(v.number()),
    // Explicit factual verification for evidence integrity
    // Processing completion does NOT equal factual verification - requires explicit verification action
    verificationStatus: v.union(v.literal("unverified"), v.literal("verified")),
    verifiedBy: v.optional(v.string()),
    verifiedAt: v.optional(v.number()),
    verificationNotes: v.optional(v.string()),
    uploadedBy: v.string(),
    // Missing value is treated as "internal" so old documents stay private
    visibility: v.optional(documentVisibilityValidator),
    uploadedAt: v.number(),
    updatedAt: v.number(),
    downloadCount: v.number(),
    metadata: v.object({
      pages: v.optional(v.number()),
      author: v.optional(v.string()),
      title: v.optional(v.string()),
      description: v.optional(v.string()),
    }),
  })
    .index("by_project", ["projectId"])
    .index("by_uploader", ["uploadedBy"])
    .index("by_type", ["documentType"])
    .index("by_status", ["uploadStatus"])
    .index("by_verification", ["verificationStatus"]),

  // Citizen feedback table
  citizen_feedback: defineTable({
    projectId: v.id("projects"),
    submissionKey: v.optional(v.string()),
    content: v.string(),
    language: v.union(
      v.literal("en"),
      v.literal("te"),
      v.literal("te-Latn"),
      v.literal("kn"),
      v.literal("kn-Latn"),
    ),
  detectedLanguage: v.optional(
    v.union(
      v.literal("en"),
      v.literal("te"),
      v.literal("te-Latn"),
      v.literal("kn"),
      v.literal("kn-Latn"),
    ),
  ),
  detectedScript: v.optional(v.string()),
    translatedContent: v.optional(v.string()),
    translationLanguage: v.optional(v.string()),
    translationStatus: v.optional(
      v.union(
        v.literal("not_needed"),
        v.literal("completed"),
        v.literal("low_confidence"),
        v.literal("failed"),
      ),
    ),
    translationConfidence: v.optional(v.number()),
    translationMethod: v.optional(v.string()),
    translationError: v.optional(v.string()),
    similarFeedbackIds: v.optional(v.array(v.id("citizen_feedback"))),
    maxSimilarityScore: v.optional(v.number()),
    source: v.union(v.literal("web"), v.literal("mobile"), v.literal("api")),
    submittedBy: v.optional(v.string()),
    // Category chosen by the citizen (separate from the classifier category)
    citizenCategory: v.optional(citizenCategoryValidator),
    // Set by officials when a concern has been dealt with
    resolutionStatus: v.optional(
      v.union(v.literal("addressed"), v.literal("closed")),
    ),
    submittedAt: v.number(),
    processingStatus: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    classificationStatus: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    processingError: v.optional(v.string()),
    entitiesStatus: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("completed"),
      v.literal("failed"),
    ),
    humanReviewStatus: v.union(
      v.literal("pending"),
      v.literal("reviewed"),
      v.literal("flagged"),
    ),
    reviewHistory: v.array(
      v.object({
        reviewedBy: v.string(),
        reviewedAt: v.number(),
        status: v.union(
          v.literal("pending"),
          v.literal("reviewed"),
          v.literal("flagged"),
        ),
        notes: v.optional(v.string()),
      }),
    ),
    // Explicit factual verification for evidence integrity
    // Human review does NOT equal factual verification - requires explicit verification action
    verificationStatus: v.union(v.literal("unverified"), v.literal("verified")),
    verifiedBy: v.optional(v.string()),
    verifiedAt: v.optional(v.number()),
    verificationNotes: v.optional(v.string()),
    // Fields populated by ML service - remain pending until ML processes
    category: v.optional(
      v.union(
        v.literal("environmental"),
        v.literal("social"),
        v.literal("technical"),
        v.literal("financial"),
        v.literal("legal"),
        v.literal("unclassified"),
      ),
    ),
    concernCategory: v.optional(v.string()),
    concerns: v.optional(v.array(v.string())),
    urgency: v.optional(v.string()),
    modelVersion: v.optional(v.string()),
    confidence: v.optional(v.number()),
    entities: v.optional(
      v.object({
        locations: v.optional(v.array(v.string())),
        stakeholders: v.optional(v.array(v.string())),
        infrastructureTypes: v.optional(v.array(v.string())),
        dates: v.optional(v.array(v.string())),
      }),
    ),
  })
    .index("by_project", ["projectId"])
    .index("by_submitter", ["submittedBy"])
    .index("by_language", ["language"])
    .index("by_submission_key", ["submissionKey"])
    .index("by_review_status", ["humanReviewStatus"])
    .index("by_processing_status", ["processingStatus"])
    .index("by_verification", ["verificationStatus"]),

  // Human-reviewed citizen-feedback decisions preserve original predictions
  human_review_records: defineTable({
    feedbackId: v.id("citizen_feedback"),
    projectId: v.id("projects"),
    reviewerId: v.string(),
    originalCategory: v.optional(
      v.union(
        v.literal("environmental"),
        v.literal("social"),
        v.literal("technical"),
        v.literal("financial"),
        v.literal("legal"),
        v.literal("unclassified"),
      ),
    ),
    originalConfidence: v.optional(v.number()),
    originalEntities: v.optional(
      v.object({
        locations: v.optional(v.array(v.string())),
        stakeholders: v.optional(v.array(v.string())),
        infrastructureTypes: v.optional(v.array(v.string())),
        dates: v.optional(v.array(v.string())),
      }),
    ),
    modelMethod: v.optional(v.union(v.literal("keyword"), v.literal("ml_model"))),
    modelVersion: v.optional(v.string()),
    finalCategory: v.optional(
      v.union(
        v.literal("environmental"),
        v.literal("social"),
        v.literal("technical"),
        v.literal("financial"),
        v.literal("legal"),
        v.literal("unclassified"),
      ),
    ),
    finalEntities: v.optional(
      v.object({
        locations: v.optional(v.array(v.string())),
        stakeholders: v.optional(v.array(v.string())),
        infrastructureTypes: v.optional(v.array(v.string())),
        dates: v.optional(v.array(v.string())),
      }),
    ),
    decision: v.union(
      v.literal("accepted"),
      v.literal("corrected"),
      v.literal("rejected"),
    ),
    reason: v.string(),
    reviewedAt: v.number(),
    datasetEligible: v.boolean(),
  })
    .index("by_feedback", ["feedbackId"])
    .index("by_project", ["projectId"])
    .index("by_reviewer", ["reviewerId"])
    .index("by_dataset_eligible", ["datasetEligible"]),

  // Approved human-corrected feedback examples
  verified_dataset_examples: defineTable({
    humanReviewId: v.id("human_review_records"),
    feedbackId: v.id("citizen_feedback"),
    projectId: v.id("projects"),
    originalText: v.string(),
    declaredLanguage: v.union(
      v.literal("en"),
      v.literal("te"),
      v.literal("te-Latn"),
      v.literal("kn"),
      v.literal("kn-Latn"),
    ),
    detectedLanguage: v.optional(
      v.union(
        v.literal("en"),
        v.literal("te"),
        v.literal("te-Latn"),
        v.literal("kn"),
        v.literal("kn-Latn"),
      ),
    ),
    detectedScript: v.optional(v.string()),
    finalCategory: v.union(
      v.literal("environmental"),
      v.literal("social"),
      v.literal("technical"),
      v.literal("financial"),
      v.literal("legal"),
      v.literal("unclassified"),
    ),
    finalEntities: v.optional(
      v.object({
        locations: v.optional(v.array(v.string())),
        stakeholders: v.optional(v.array(v.string())),
        infrastructureTypes: v.optional(v.array(v.string())),
        dates: v.optional(v.array(v.string())),
      }),
    ),
    reviewerId: v.string(),
    licenceStatus: v.union(
      v.literal("approved"),
      v.literal("restricted"),
      v.literal("pending"),
    ),
    consentStatus: v.union(
      v.literal("approved"),
      v.literal("restricted"),
      v.literal("pending"),
    ),
    createdAt: v.number(),
  })
    .index("by_feedback", ["feedbackId"])
    .index("by_project", ["projectId"])
    .index("by_human_review", ["humanReviewId"]),

  // Append-only dataset export history
  dataset_export_history: defineTable({
    projectId: v.optional(v.id("projects")),
    exportKey: v.optional(v.string()),
    exportedBy: v.string(),
    exportedAt: v.number(),
    exampleCount: v.number(),
    feedbackIds: v.array(v.id("citizen_feedback")),
    format: v.literal("jsonl"),
    exportStatus: v.union(v.literal("prepared"), v.literal("blocked")),
  })
    .index("by_project", ["projectId"])
    .index("by_exporter", ["exportedBy"])
    .index("by_export_key", ["exportKey"])
    .index("by_exported_at", ["exportedAt"]),

  // Feedback archive for deleted feedback (preserves content)
  feedback_archive: defineTable({
    originalFeedbackId: v.string(),
    content: v.string(),
    language: v.union(
      v.literal("en"),
      v.literal("te"),
      v.literal("te-Latn"),
      v.literal("kn"),
      v.literal("kn-Latn"),
    ),
    source: v.union(v.literal("web"), v.literal("mobile"), v.literal("api")),
    archivedAt: v.number(),
    archivedBy: v.string(),
    projectDeleted: v.boolean(),
  })
    .index("by_original_id", ["originalFeedbackId"])
    .index("by_archived_at", ["archivedAt"]),

  // Historical evidence table (for past infrastructure projects/cases)
  historical_evidence: defineTable({
    title: v.string(),
    source: v.string(),
    content: v.string(),
    relatedCategories: v.array(v.string()),
    infrastructureTypes: v.array(v.string()),
    date: v.union(v.string(), v.null()),
    fetchedAt: v.number(),
    // New fields for deduplication and date-range queries (HE-01/HE-02/HE-03)
    // Optional to allow existing records without these fields to pass validation
    reportMonth: v.optional(v.union(v.string(), v.null())),
    projectSerialNumber: v.optional(v.union(v.number(), v.null())),
    projectNameNormalized: v.optional(v.union(v.string(), v.null())),
    dateTimestamp: v.optional(v.union(v.number(), v.null())),
  })
    .index("by_fetched_at", ["fetchedAt"])
    .index("by_dedup_key", ["reportMonth", "projectSerialNumber", "projectNameNormalized"]),

  // Mitigations table
  mitigations: defineTable({
    projectId: v.optional(v.id("projects")),
    category: v.union(
      v.literal("environmental"),
      v.literal("social"),
      v.literal("technical"),
      v.literal("financial"),
      v.literal("legal"),
    ),
    infrastructureType: v.optional(v.string()),
    description: v.string(),
    standard: v.optional(v.boolean()),
    references: v.optional(v.array(v.string())),
  })
    .index("by_category", ["category"])
    .index("by_project", ["projectId"]),

  // Evidence items table - tracks multiple evidence per risk
  evidence_items: defineTable({
    riskId: v.id("risks"),
    evidenceType: v.union(
      v.literal("DOCUMENTED"),
      v.literal("CITIZEN_VOICE"),
      v.literal("PATTERN_INFERRED"),
      v.literal("HISTORICAL_ANALOG"),
    ),
    evidenceRef: v.union(
      v.id("documents"),
      v.id("citizen_feedback"),
      v.id("historical_evidence"),
    ),
    sourceEvidenceType: v.union(
      v.literal("verified_fact"),
      v.literal("reported_concern"),
      v.literal("inferred_relationship"),
      v.literal("unverified_hypothesis"),
    ),
    relevance: v.union(v.literal("primary"), v.literal("supporting")),
    evidenceStrength: v.union(v.literal("verified"), v.literal("unverified")),
    verificationStatus: v.union(v.literal("verified"), v.literal("unverified")),
    sourcePassage: v.optional(v.string()),
    addedBy: v.string(),
    addedAt: v.number(),
  })
    .index("by_risk", ["riskId"])
    .index("by_evidence_type", ["evidenceType"])
    .index("by_verification", ["verificationStatus"]),

  // Risk assessment scales (1-5)
  // Factors are optional to support INSUFFICIENT_DATA handling
  risk_scales: defineTable({
    projectId: v.id("projects"),
    likelihood: v.optional(
      v.union(
        v.literal(1),
        v.literal(2),
        v.literal(3),
        v.literal(4),
        v.literal(5),
      ),
    ),
    impact: v.optional(
      v.union(
        v.literal(1),
        v.literal(2),
        v.literal(3),
        v.literal(4),
        v.literal(5),
      ),
    ),
    exposure: v.optional(
      v.union(
        v.literal(1),
        v.literal(2),
        v.literal(3),
        v.literal(4),
        v.literal(5),
      ),
    ),
    inherentRiskScore: v.union(v.number(), v.null()),
  }).index("by_project", ["projectId"]),

  // Risks table (Phase 5 - Risk Analysis Engine)
  risks: defineTable({
    projectId: v.id("projects"),
    entityId: v.optional(v.id("graph_entities")),
    stakeholderId: v.optional(v.id("graph_entities")),
    locationId: v.optional(v.id("graph_entities")),
    title: v.string(),
    description: v.string(),
    category: v.union(
      v.literal("environmental"),
      v.literal("social"),
      v.literal("technical"),
      v.literal("financial"),
      v.literal("legal"),
    ),
    // Likelihood scale: 1=Rare to 5=Almost Certain (heuristic prioritization, not probability)
    // Missing factor handling: if any factor is missing, inherentRiskScore will be null (INSUFFICIENT_DATA)
    likelihood: v.optional(
      v.union(
        v.literal(1),
        v.literal(2),
        v.literal(3),
        v.literal(4),
        v.literal(5),
      ),
    ),
    // Impact scale: 1=Negligible to 5=Catastrophic (heuristic prioritization, not measurable impact)
    impact: v.optional(
      v.union(
        v.literal(1),
        v.literal(2),
        v.literal(3),
        v.literal(4),
        v.literal(5),
      ),
    ),
    // Exposure scale: 1=Minimal to 5=Widescale (heuristic prioritization, not exposure measurement)
    exposure: v.optional(
      v.union(
        v.literal(1),
        v.literal(2),
        v.literal(3),
        v.literal(4),
        v.literal(5),
      ),
    ),
    // Missing factor handling: if any factor is missing, inherentRiskScore must be null
    inherentRiskScore: v.union(v.number(), v.null()),
    residualRiskScore: v.optional(v.number()),
    residualRiskAssessment: v.optional(
      v.union(
        v.literal("NOT_ASSESSED"),
        v.literal("PROVISIONAL"),
        v.literal("ASSESSED"),
      ),
    ),
    residualRiskEvidenceRefs: v.optional(
      v.array(v.union(v.id("documents"), v.id("citizen_feedback"))),
    ),
    residualRiskAssessmentNotes: v.optional(v.string()),
    riskLevel: v.union(
      v.literal("low"),
      v.literal("medium"),
      v.literal("high"),
      v.literal("critical"),
      v.literal("INSUFFICIENT_DATA"),
    ),
    status: v.union(
      v.literal("PENDING_REVIEW"),
      v.literal("ACCEPTED"),
      v.literal("REJECTED"),
      v.literal("UNRESOLVED"),
    ),
    auditTrail: v.array(
      v.object({
        action: v.union(
          v.literal("identified"),
          v.literal("status_updated"),
          v.literal("additional_evidence_requested"),
          v.literal("residual_risk_assessed"),
          v.literal("effectiveness_verified"),
        ),
        performedBy: v.string(),
        performedAt: v.number(),
        notes: v.optional(v.string()),
        previousValue: v.optional(v.string()),
        newValue: v.optional(v.string()),
      }),
    ),
    createdBy: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_category", ["category"])
    .index("by_status", ["status"])
    .index("by_riskLevel", ["riskLevel"])
    .index("by_createdBy", ["createdBy"]),

  // Risk mitigations table (candidate mitigations with review workflow)
  risk_mitigations: defineTable({
    riskId: v.id("risks"),
    description: v.string(),
    status: v.union(
      v.literal("proposed"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("implemented"),
    ),
    supportingEvidenceType: v.optional(
      v.union(
        v.literal("verified_fact"),
        v.literal("reported_concern"),
        v.literal("inferred_relationship"),
        v.literal("unverified_hypothesis"),
      ),
    ),
    supportingEvidenceRef: v.optional(
      v.union(
        v.id("documents"),
        v.id("citizen_feedback"),
        v.id("historical_evidence"),
      ),
    ),
    supportingEvidencePassage: v.optional(v.string()),
    existingMitigationRef: v.optional(v.id("mitigations")),
    // Coverage determination: true if project has implemented/existing mitigation for this category
    // This reflects ACTUAL project coverage, not just template availability
    missingCoverage: v.boolean(),
    coverageReason: v.optional(v.string()),
    recommendationReason: v.string(),
    effectivenessLevel: v.union(
      v.literal("NOT_ASSESSED"),
      v.literal("PROVISIONAL"),
      v.literal("ASSESSED"),
    ),
    verifiedEffectivePercent: v.optional(v.number()),
    // Assessment metadata - when present, indicates how the percentage was determined
    // If absent, the percentage is a human-estimated assessment (PROVISIONAL)
    assessmentBasis: v.optional(
      v.object({
        methodology: v.string(),
        outcomeMetric: v.string(),
        measurementPeriod: v.string(),
        supportingEvidenceRef: v.union(
          v.id("documents"),
          v.id("citizen_feedback"),
        ),
        rationale: v.string(),
      }),
    ),
    // implementationEvidenceRef: historical_evidence not allowed - can only be from same-project documents/feedback
    implementationEvidenceRef: v.optional(
      v.union(v.id("documents"), v.id("citizen_feedback")),
    ),
    effectivenessEvidenceRef: v.optional(
      v.union(v.id("documents"), v.id("citizen_feedback")),
    ),
    implementationAssignedTo: v.optional(v.string()),
    implementationAssignedAt: v.optional(v.number()),
    rejectionReason: v.optional(v.string()),
    createdBy: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    reviewHistory: v.array(
      v.object({
        action: v.union(
          v.literal("proposed"),
          v.literal("approved"),
          v.literal("rejected"),
          v.literal("implemented"),
          v.literal("effectiveness_verified"),
        ),
        performedBy: v.string(),
        performedAt: v.number(),
        notes: v.optional(v.string()),
      }),
    ),
  })
    .index("by_risk", ["riskId"])
    .index("by_status", ["status"])
    .index("by_createdBy", ["createdBy"]),

  // Domain-approved mitigation measurements. Numeric values are not
  // converted to effectiveness or residual-risk conclusions automatically.
  mitigation_measurements: defineTable({
    riskId: v.id("risks"),
    mitigationId: v.id("risk_mitigations"),
    metricName: v.string(),
    metricDefinition: v.string(),
    unit: v.string(),
    baselineValue: v.optional(v.number()),
    postValue: v.optional(v.number()),
    baselineMeasuredAt: v.optional(v.number()),
    postMeasuredAt: v.optional(v.number()),
    measurementSource: v.string(),
    supportingEvidenceRef: v.union(
      v.id("documents"),
      v.id("citizen_feedback"),
    ),
    measurementMethod: v.string(),
    limitations: v.optional(v.string()),
    recordedBy: v.string(),
    recordedAt: v.number(),
    verificationStatus: v.union(
      v.literal("pending"),
      v.literal("verified"),
      v.literal("rejected"),
    ),
    verifiedBy: v.optional(v.string()),
    verifiedAt: v.optional(v.number()),
    reviewHistory: v.array(
      v.object({
        action: v.union(
          v.literal("recorded"),
          v.literal("corrected"),
          v.literal("verified"),
          v.literal("rejected"),
        ),
        performedBy: v.string(),
        performedAt: v.number(),
        notes: v.optional(v.string()),
      }),
    ),
  })
    .index("by_risk", ["riskId"])
    .index("by_mitigation", ["mitigationId"])
    .index("by_metric", ["metricName"])
    .index("by_verification", ["verificationStatus"]),

  // Residual risk assessments (Phase 7 - append-only history)
  residual_risk_assessments: defineTable({
    riskId: v.id("risks"),
    assessmentState: v.union(
      v.literal("NOT_ASSESSED"),
      v.literal("PROVISIONAL"),
      v.literal("ASSESSED"),
    ),
    residualRiskScore: v.optional(v.number()),
    inherentRiskScore: v.union(v.number(), v.null()),
    // Mitigation-related fields for audit trail and context
    eligibleMitigationIds: v.optional(v.array(v.id("risk_mitigations"))),
    mitigationEffectivenessSnapshots: v.optional(
      v.array(
        v.object({
          mitigationId: v.id("risk_mitigations"),
          verifiedEffectivePercent: v.number(),
          effectivenessEvidenceRef: v.optional(
            v.union(v.id("documents"), v.id("citizen_feedback")),
          ),
          implementationEvidenceRef: v.optional(
            v.union(v.id("documents"), v.id("citizen_feedback")),
          ),
        }),
      ),
    ),
    evidenceRefs: v.optional(
      v.array(v.union(v.id("documents"), v.id("citizen_feedback"))),
    ),
    assessmentNotes: v.optional(v.string()),
    assessedBy: v.string(),
    assessedAt: v.number(),
  })
    .index("by_risk", ["riskId"])
    .index("by_assessed_at", ["assessedAt"]),

  // Evidence verifications - explicit human verification of evidence
  // Processing completion does not equal factual verification
  evidence_verifications: defineTable({
    evidenceRef: v.union(v.id("documents"), v.id("citizen_feedback")),
    verifiedBy: v.string(),
    verifiedAt: v.number(),
    verificationNotes: v.optional(v.string()),
  })
    .index("by_evidence", ["evidenceRef"])
    .index("by_verified_at", ["verifiedAt"]),

  // Extracted document text storage (bounded chunks for 50MB file limit compliance)
  // Each chunk is 10KB of text, indexed for efficient retrieval
  // Chunk size chosen as balance between query efficiency and database field limits
  // processingAttempt ensures chunks are isolated per processing attempt
  document_texts: defineTable({
    documentId: v.id("documents"),
    projectId: v.id("projects"),
    documentVersion: v.number(),
    processingAttempt: v.number(),
    chunkIndex: v.number(),
    text: v.string(),
    extractionMethod: v.union(
      v.literal("pdf_extract"),
      v.literal("txt_parse"),
      v.literal("doc_parse"),
      v.literal("docx_parse"),
    ),
    extractedAt: v.number(),
  })
    .index("by_document_version", ["documentId", "documentVersion", "processingAttempt"])
    .index("by_project_document", ["projectId", "documentId"]),

  // ML service classification write-back records (Task 15.6C.2, INT-01)
  // One record per feedback for idempotency - retries of the same
  // classification update this record instead of creating duplicates.
  // Stores only classification metadata; never raw feedback text or model weights.
  // method field distinguishes "keyword" (fallback) from "ml_model" (trained model).
  ml_classification_results: defineTable({
    feedbackId: v.string(),
    category: v.union(
      v.literal("environmental"),
      v.literal("social"),
      v.literal("technical"),
      v.literal("financial"),
      v.literal("legal"),
      v.literal("unclassified"),
    ),
    confidence: v.number(),
    method: v.union(v.literal("keyword"), v.literal("ml_model")),
    entities: v.optional(
      v.object({
        locations: v.optional(v.array(v.string())),
        stakeholders: v.optional(v.array(v.string())),
        infrastructureTypes: v.optional(v.array(v.string())),
        dates: v.optional(v.array(v.string())),
      }),
    ),
    recordedAt: v.number(),
    isModelReady: v.boolean(),
  }).index("by_feedback_id", ["feedbackId"]),

  // Knowledge graph entities (Phase 4 + Task 2 Infrastructure Risk Ontology)
  graph_entities: defineTable({
    projectId: v.id("projects"),
    entityType: v.union(
      v.literal("activity"),
      v.literal("stakeholder"),
      v.literal("location"),
      v.literal("receptor"),
      v.literal("infrastructure_type"),
      v.literal("impact"),
      v.literal("mitigation"),
      v.literal("project_type"),
      v.literal("affected_community"),
      v.literal("risk_factor"),
      v.literal("citizen_concern"),
      v.literal("historical_incident"),
    ),
    name: v.string(),
    description: v.optional(v.string()),
    createdAt: v.number(),
    createdBy: v.string(),
    sourceDocumentId: v.optional(v.id("documents")),
  })
    .index("by_project", ["projectId"])
    .index("by_type", ["entityType"])
    .index("by_created_by", ["createdBy"])
    .index("by_source_document", ["sourceDocumentId"]),

  // Knowledge graph relationships with evidence provenance (Phase 4 + Task 2 Ontology)
  graph_relationships: defineTable({
    projectId: v.id("projects"),
    sourceType: v.union(
      v.literal("entity"),
      v.literal("project"),
      v.literal("historical_case"),
    ),
    sourceId: v.union(
      v.id("graph_entities"),
      v.id("projects"),
      v.id("historical_evidence"),
    ),
    targetType: v.union(
      v.literal("entity"),
      v.literal("project"),
      v.literal("historical_case"),
    ),
    targetId: v.union(
      v.id("graph_entities"),
      v.id("projects"),
      v.id("historical_evidence"),
    ),
    relationshipType: v.union(
      v.literal("HAS_ACTIVITY"),
      v.literal("LOCATED_IN"),
      v.literal("AFFECTS"),
      v.literal("MAY_IMPACT"),
      v.literal("SUPPORTED_BY"),
      v.literal("RELATED_TO"),
      v.literal("ADDRESSES"),
      v.literal("HAS_RISK"),
      v.literal("ASSOCIATED_WITH"),
      v.literal("REPORTS"),
      v.literal("CONTRIBUTES_TO"),
      v.literal("MITIGATED_BY"),
      v.literal("OCCURRED_IN"),
    ),
    evidenceRef: v.union(
      v.id("documents"),
      v.id("citizen_feedback"),
      v.id("historical_evidence"),
    ),
    sourcePassage: v.optional(v.string()),
    evidenceType: v.union(
      v.literal("verified_fact"),
      v.literal("reported_concern"),
      v.literal("inferred_relationship"),
      v.literal("unverified_hypothesis"),
    ),
    evidenceCategory: v.optional(
      v.union(
        v.literal("DOCUMENTED"),
        v.literal("CITIZEN_VOICE"),
        v.literal("HISTORICAL_ANALOG"),
        v.literal("PATTERN_INFERRED"),
      ),
    ),
    confidence: v.optional(v.number()),
    createdBy: v.string(),
    createdAt: v.number(),
  })
    .index("by_project", ["projectId"])
    .index("by_source", ["sourceId"])
    .index("by_target", ["targetId"])
    .index("by_evidence", ["evidenceRef"]),

  // Priority reviews table - official reviews of AI/system prioritization recommendations
  priority_reviews: defineTable({
    projectId: v.id("projects"),
    // Original system recommendation (preserved)
    originalScore: v.number(),
    originalRecommendation: v.string(),
    originalExplanation: v.string(),
    originalWeights: v.object({
      citizenDemand: v.number(),
      urgencyPublicNeed: v.number(),
      riskIntelligence: v.number(),
      feasibility: v.number(),
      evidenceCompleteness: v.number(),
    }),
    // Official decision
    reviewStatus: v.union(v.literal("reviewed"), v.literal("finalized")),
    overrideScore: v.optional(v.number()),
    overrideRecommendation: v.optional(v.string()),
    notes: v.optional(v.string()),
    // Reviewer info
    reviewedBy: v.string(),
    reviewedAt: v.number(),
    // Scoring methodology version for audit trail
    methodologyVersion: v.string(),
    // History of reviews (append-only)
    reviewHistory: v.array(
      v.object({
        action: v.union(v.literal("reviewed"), v.literal("finalized"), v.literal("override_updated")),
        performedBy: v.string(),
        performedAt: v.number(),
        previousStatus: v.optional(v.string()),
        newStatus: v.string(),
        previousOverrideScore: v.optional(v.number()),
        newOverrideScore: v.optional(v.number()),
        notes: v.optional(v.string()),
      }),
    ),
  })
    .index("by_project", ["projectId"])
    .index("by_reviewer", ["reviewedBy"])
    .index("by_status", ["reviewStatus"])
    .index("by_reviewed_at", ["reviewedAt"]),

  notifications: defineTable({
    userAuthId: v.string(),
    type: v.string(),
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    read: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_user", ["userAuthId", "createdAt"])
    .index("by_user_unread", ["userAuthId", "read"]),

  audit_logs: defineTable({
    actorAuthId: v.string(),
    actorRole: v.string(),
    action: v.string(),
    entityType: v.string(),
    entityId: v.string(),
    summary: v.string(),
    createdAt: v.number(),
  })
    .index("by_createdAt", ["createdAt"])
    .index("by_entity", ["entityType", "entityId"]),

  qa_history: defineTable({
    userAuthId: v.string(),
    projectId: v.id("projects"),
    question: v.string(),
    englishQuestion: v.optional(v.string()),
    language: languageValidator,
    // Answer segments exactly as returned by the retrieval engine
    answer: v.any(),
    insufficientEvidence: v.boolean(),
    retrievalMethod: v.optional(v.string()),
    modelName: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_user", ["userAuthId", "createdAt"])
    .index("by_user_project", ["userAuthId", "projectId", "createdAt"]),

  // Password reset requests that an administrator hands over out-of-band.
  // No email provider is configured, so the reset token is never emailed.
  password_reset_requests: defineTable({
    userAuthId: v.string(),
    email: v.string(),
    token: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("delivered"),
      v.literal("expired"),
    ),
    requestedAt: v.number(),
    expiresAt: v.number(),
    deliveredBy: v.optional(v.string()),
    deliveredAt: v.optional(v.number()),
  })
    .index("by_status", ["status", "requestedAt"])
    .index("by_user", ["userAuthId"]),
});