# Shared Contracts

**Project:** Knowledge-Driven Stakeholder Analysis and Risk Intelligence for Infrastructure Planning
**Last Updated:** 2026-12-09
**Status:** Version 4.0 (Task 8 Complete - Unified Backend Integration with Department Scoping)
**Version Control:** Increment on breaking changes

---

## Overview

This document defines shared API contracts, data structures, and integration points between:
- **Next.js Frontend** (Route Handlers) - **Dev 3 (Lucky)** owns
- **Convex Backend** (Database, Functions) - **Dev 1 (Coordinator)** owns
- **ML Service** (FastAPI, Python) - **Dev 2 (Akshay)** owns

These contracts enable parallel development with mock services and type safety.

---

## 1. Convex Data Model (Version 0.1)

> **Status:** Defined in Phase 1, pending Convex schema deployment by **Dev 1**

### Tables

#### `projects`
```typescript
{
  _id: Id<"projects">           // Convex document ID
  _CreationTime: Date;          // Auto-generated
  name: string;                   // Project name
  description: string;            // Project description
  location: {                     // Geographic location
    lat: number;
    lng: number;
    address?: string;
  };
  startDate: Date;                // Project start date
  expectedEndDate?: Date;         // Expected completion
  status: "planning" | "active" | "completed" | "cancelled";
  createdAt: Date;                // ISO timestamp
  updatedAt: Date;                // ISO timestamp
}
```

#### `documents`
```typescript
{
  _id: Id<"documents">
  projectId: Id<"projects">      // Reference to project
  fileName: string;
  mimeType: string;               // Actual file format (e.g., "application/pdf")
  documentType: "DPR" | "EIA" | "ESIA" | "EMP" | "SIA" | "feasibility_report" | "public_hearing_record";  // Document category
  fileSize: number;               // Bytes (validated from actual storage metadata)
  storageId: string;              // Convex file storage reference (required)
  uploadStatus: "pending" | "completed" | "failed";
  processingStatus: "pending" | "processing" | "completed" | "failed";
  uploadedBy: string;             // User identifier (authId from Better Auth)
  uploadedAt: Date;
  updatedAt: Date;
  downloadCount: number;
  provenance: string;             // Upload source/purpose
  metadata: {
    pages?: number;
    author?: string;
    title?: string;
    description?: string;
  };
}
```

**Field Clarifications:**

- **`mimeType`**: The actual MIME type of the uploaded file (e.g., "application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"). This is **file format**, not document type.

- **`documentType`**: The business/categorical classification of the document (DPR, EIA, ESIA, EMP, SIA, feasibility_report, public_hearing_record). This indicates what kind of document it is in the planning context.

**Do NOT use `fileType` as a redundant field** - `mimeType` covers file format, `documentType` covers document category.

#### `citizen_feedback`
```typescript
{
  _id: Id<"citizen_feedback">
  projectId: Id<"projects">
  submissionKey?: string;         // Optional client idempotency key
  content: string;                // Raw text input
  language: "en" | "te" | "te-Latn" | "kn" | "kn-Latn";
  detectedLanguage?: "en" | "te" | "te-Latn" | "kn" | "kn-Latn";
  detectedScript?: string;
  source: "web" | "mobile" | "api";  // How feedback was submitted
  submittedBy?: string;           // Authenticated authId; public submissions leave this undefined
  submittedAt: number;
  processingStatus: "pending" | "processing" | "completed" | "failed";
  classificationStatus: "pending" | "processing" | "completed" | "failed";
  entitiesStatus: "pending" | "processing" | "completed" | "failed";
  humanReviewStatus: "pending" | "reviewed" | "flagged";
  processingError?: string;
  verificationStatus: "unverified" | "verified";
  category?: "environmental" | "social" | "technical" | "financial" | "legal" | "unclassified";
  confidence?: number;
  entities?: {
    locations?: string[];
    stakeholders?: string[];
    infrastructureTypes?: string[];
    dates?: string[];
  };
}
```

### Citizen Feedback API Safety Contract

### Human Review and Verified Dataset API

- `submitHumanReview`: requires analyst/admin and same-department project scope.
- `decision`: `accepted`, `corrected`, or `rejected`.
- `reason`: required for correction/rejection.
- Original prediction remains unchanged.
- `approveHumanReviewedDatasetExample`: requires analyst/admin and approved licence/consent status.
- `exportApprovedDatasetExamples`: returns/licences only approved examples and writes append-only export history.

### Mitigation Measurement API

- `recordMitigationMeasurement`: records baseline/post values, unit, source, method, evidence, and limitations without calculating effectiveness.
- `verifyMitigationMeasurement`: verifies or rejects the measurement record; missing baseline/post/dates prevents verification.
- `correctMitigationMeasurement`: appends correction history and resets verification to pending.
- `getMitigationMeasurements`: returns measurement history for authorized officials.
- Measurement records never reduce residual risk automatically.

- `submitFeedback` requires authentication and project access. `submittedBy` is derived from the authenticated authId; callers cannot supply it.
- `submitPublicFeedback` is permitted only for published projects and remains anonymous because `submittedBy` is undefined.
- Both submission mutations accept optional `submissionKey`. A repeated key returns the existing feedback ID with `duplicate: true` and does not insert another record.
- `getMyFeedbackStatus` and `listMyFeedback` return only the current citizen's submissions and omit internal category, confidence, graph, risk, and evidence details.
- `getMyFeedbackStatus` rejects requests for feedback owned by another citizen.
- Classification calls use bounded retries for transient 429/5xx/connection failures. Permanent 400/401/403/422 responses are not retried.

#### `concerns`
```typescript
{
  _id: Id<"concerns">
  projectId: Id<"projects">
  sourceDocumentIds: Id<"documents">[];  // Which documents this concern came from
  rawText: string;                  // Original concern text
  processedText?: string;           // After cleaning/transliteration
  language: "en" | "te" | "te-Latn" | "kn" | "kn-Latn";
  category: "environmental" | "social" | "technical" | "financial" | "legal";
  sentiment: "positive" | "neutral" | "negative";
  confidence: number;             // 0-1 from ML classification
  entities: {
    locations?: string[];         // Extracted place names
    stakeholders?: string[];      // People/orgs mentioned
    infrastructureTypes?: string[]; // Tech types mentioned
    dates?: string[];             // Date mentions
  };
  mitigationStatus: "covered" | "partial" | "none";
  priorityScore?: number;         // Computed in Phase 5 (Risk Engine)
  createdAt: Date;
  classifiedAt: Date;             // When ML processed
}
```

#### `infrastructure_types`
```typescript
{
  _id: Id<"infrastructure_types">
  name: string;                   // e.g., "water supply", "road"
  category: "environmental" | "social" | "technical" | "financial" | "legal";
  subcategories: string[];
  description: string;
  mitigations: string[];          // Default mitigations for this type
  createdAt: Date;
}
```

#### `historical_evidence`
```typescript
{
  _id: Id<"historical_evidence">
  title: string;
  source: string;                 // PDF URL, report name, etc.
  content: string;                // Full text or excerpt
  vectorEmbedding?: number[];     // For semantic search (Phase 4)
  relatedCategories: string[];    // Which concern categories this covers
  infrastructureTypes: string[];  // Which types this evidence relates to
  date?: Date;                    // Publication date if known
  fetchedAt: Date;
}
```

#### `mitigations`
```typescript
{
  _id: Id<"mitigations">
  category: "environmental" | "social" | "technical" | "financial" | "legal";
  infrastructureType?: string;    // Optional: specific to infra type
  description: string;
  standard?: boolean;             // Is this an industry standard mitigation?
  references?: string[];        // Links to evidence or standards
}
```

#### `users`
```typescript
{
  _id: Id<"users">
  email: string;                  // Unique
  name?: string;
  role: "admin" | "planner" | "analyst";
  createdAt: Date;
  lastLogin: Date;
}
```

#### `graph_entities` (Phase 4)
```typescript
{
  _id: Id<"graph_entities">
  projectId: Id<"projects">      // Reference to project
  entityType: "activity" | "stakeholder" | "location" | "receptor" | "infrastructure_type" | "impact" | "mitigation";
  name: string;                   // Entity name
  description?: string;           // Optional description
  createdAt: Date;
  createdBy: string;              // authId of creator
}
```

#### `graph_relationships` (Phase 4)
```typescript
{
  _id: Id<"graph_relationships">
  projectId: Id<"projects">      // Reference to project
  sourceType: "entity" | "project" | "historical_case";
  sourceId: Id<"graph_entities"> | Id<"projects"> | Id<"historical_evidence">;
  targetType: "entity" | "project" | "historical_case";
  targetId: Id<"graph_entities"> | Id<"projects"> | Id<"historical_evidence">;
  relationshipType: "HAS_ACTIVITY" | "LOCATED_IN" | "AFFECTS" | "MAY_IMPACT" | "SUPPORTED_BY" | "RELATED_TO" | "ADDRESSES";
  evidenceRef: Id<"documents"> | Id<"citizen_feedback"> | Id<"historical_evidence">;  // Evidence source
  sourcePassage?: string;           // Excerpt/paragraph reference in evidence
  evidenceType: "verified_fact" | "reported_concern" | "inferred_relationship" | "unverified_hypothesis";
  confidence?: number;            // 0-1 confidence for inferred relationships
  createdBy: string;                // authId of creator
  createdAt: Date;
}
```

**Source/Target Types:**
- `entity`: A graph entity (activity, stakeholder, location, receptor, infrastructure_type, impact, mitigation)
- `project`: A project record - enables `Project HAS_ACTIVITY Activity` and `Project RELATED_TO HistoricalCase`
- `historical_case`: A historical_evidence record - enables `Project RELATED_TO HistoricalCase`

**Evidence Assertion Types:**
- `verified_fact`: Documented evidence (from documents or verified feedback)
- `reported_concern`: Citizen concern that raises the issue
- `inferred_relationship`: Analyst or ML inference (marked as inference, not fact)
- `unverified_hypothesis`: Speculative connection, not yet validated

**Confidence:** Values must be in range [0, 1]. Not a substitute for verified facts.

**Historical analogue links:** The current fixed `0.35` value/cap is a heuristic marker for an unverified historical analogue, not a calibrated probability or evidence that the historical outcome applies to the current project. Keep historical analogues distinct from current-project evidence and preserve their historical evidence provenance.

**Owner:** Dev 1 (Coordinator)
**Validation:** Run `bunx convex dev` to generate TypeScript types

---

## 3. Knowledge Graph API (Convex Functions)

**Implemented:** Prompts 4-6 complete (November 2026)
**Owner:** Dev 1 (Coordinator)

### 3.1 Entity Management

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `createEntity` | mutation | `projectId, entityType, name, description?` | Creates a new graph entity |
| `getEntity` | query | `entityId` | Gets entity with project access check |
| `listProjectEntities` | query | `projectId, entityType?` | Lists all entities in a project |
| `deleteEntity` | mutation | `entityId` | Deletes entity and related relationships (owner only) |

**Entity Types:** `activity`, `stakeholder`, `location`, `receptor`, `infrastructure_type`, `impact`, `mitigation`

### 3.2 Relationship Management

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `createRelationship` | mutation | `projectId, sourceType, sourceId, targetType, targetId, relationshipType, documentId?, feedbackId?, evidenceId?, sourcePassage?, evidenceType, confidence?` | Creates a relationship with evidence provenance |
| `getEntityRelationships` | query | `entityId, includeEvidence?` | Gets inbound/outbound relationships for an entity |
| `getEvidenceForRelationship` | query | `relationshipId` | Gets relationship with its evidence |
| `findEntitiesByEvidence` | query | `projectId, documentId?, feedbackId?, evidenceId?` | Finds entities linked to specific evidence |
| `deleteRelationship` | mutation | `relationshipId` | Deletes a relationship (owner only) |

**Relationship Types:** `HAS_ACTIVITY`, `LOCATED_IN`, `AFFECTS`, `MAY_IMPACT`, `SUPPORTED_BY`, `RELATED_TO`, `ADDRESSES`

**Evidence Types:** `verified_fact`, `reported_concern`, `inferred_relationship`, `unverified_hypothesis`

**Type/ID Validation:**
- `sourceType: "entity"` → sourceId must exist in `graph_entities`
- `sourceType: "project"` → sourceId must exist in `projects` (owner check)
- `sourceType: "historical_case"` → sourceId must exist in `historical_evidence` (global)
- Same validation for target

### 3.3 Impact Analysis

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `getImpactTrace` | query | `projectId, impactId` | Traces impacts: what affects them, what supports them |
| `getProjectActivities` | query | `projectId` | Gets activities linked to project (HAS_ACTIVITY) |
| `getHistoricalCases` | query | `projectId` | Gets historical cases related to project (RELATED_TO) |

### 3.4 Access Control

- All functions require authentication
- Project-level access: owner or member
- Entity operations require project membership
- Relationship creation validates source/target exist and are accessible
- Historical evidence is global (not project-scoped)

### 3.5 Validation Rules

1. **Confidence:** Must be in range [0, 1] for inferred relationships
2. **Type/ID Mismatch:** Explicit table lookups reject mismatched combinations
3. **Cross-project access:** Source entities cannot belong to other projects
4. **Evidence provenance:** All relationships link to document, feedback, or historical evidence

---

## 4. Risk Analysis API (Convex Functions)

**Implemented:** Prompts 4-7 complete (November 2026)
**Owner:** Dev 1 (Coordinator)

### 4.1 Risk Identification

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `identifyRisk` | mutation | `projectId, title, description, category, entityId?, stakeholderId?, locationId?, likelihood, impact, exposure, evidenceRef, evidenceType, sourcePassage?` | Creates an evidence-grounded risk with likelihood, impact, exposure scales (1-5) |

Evidence validation:
- Validates evidenceRef exists and belongs to the same project
- Validates evidenceType matches the evidenceRef source type
- Creates evidence_items record as part of the same transaction

### 4.2 Risk Retrieval

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `getRisksForProject` | query | `projectId, category?, status?, riskLevel?` | Lists all risks with optional filters |
| `getRiskWithEvidence` | query | `riskId` | Gets risk with full evidence chain |
| `getPrioritizedRisks` | query | `projectId` | Gets risks sorted by inherent risk score (descending) |
| `getRiskImpactTrace` | query | `projectId, riskId` | Gets risk with related entities and evidence |

### 4.3 Evidence Management

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `addEvidence` | mutation | `riskId, evidenceType, evidenceRef, sourceEvidenceType, relevance, evidenceStrength, verificationStatus, sourcePassage?` | Adds evidence to a risk with project isolation for documents and feedback |

**Historical Evidence Rules:**
- Historical evidence is global (not project-scoped)
- Cross-project restriction: Document evidence and citizen feedback evidence cannot cross projects
- Historical evidence alone cannot establish a verified current risk without additional verification
- Historical evidence always derives `evidenceStrength` and `verificationStatus` as "unverified" from source record

### 4.4 Mitigation Management

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `suggestMitigations` | query | `riskId` | Finds candidate mitigations from evidence |
| `createMitigationCandidate` | mutation | `riskId, mitigationId, notes?` | Creates a mitigation candidate from template |
| `getMitigationsForRisk` | query | `riskId` | Lists all mitigation candidates for a risk |
| `approveMitigation` | mutation | `mitigationId, notes?` | Approves a mitigation candidate |
| `rejectMitigation` | mutation | `mitigationId, notes?` | Rejects a mitigation candidate |
| `implementMitigation` | mutation | `mitigationId, implementationEvidenceRef, notes?` | Implements an approved mitigation with same-project evidence |
| `verifyMitigationEffectiveness` | mutation | `mitigationId, effectivenessPercent, effectivenessEvidenceRef, notes?, assessmentBasis?` | Assesses mitigation effectiveness. **Always returns PROVISIONAL** - there is no defensible quantitative validation method yet. Evidence references are validated (existence, same-project) but do not constitute quantitative effectiveness. |

**Mitigation Effectiveness Rules:**
- `NOT_ASSESSED` - No verified mitigation effectiveness available (initial state)
- `PROVISIONAL` - Effectiveness level for all outputs of this function. A caller-supplied percentage plus evidence reference does NOT constitute quantitative effectiveness without a validated methodology.
- `ASSESSED` - Not currently achievable. When a quantitative validation method is implemented in the project, this state will become available.
- Unapproved mitigations do not reduce residual risk score
- Unverified effectiveness does not reduce residual risk score

### 4.5 Risk Status Lifecycle

**Status Values:**
- `PENDING_REVIEW` - Risk identified, under initial review
- `ACCEPTED` - Risk accepted as valid
- `REJECTED` - Risk rejected as invalid
- `UNRESOLVED` - Risk returned for further work

**Valid State Transitions:**
```
PENDING_REVIEW → ACCEPTED, REJECTED, UNRESOLVED
ACCEPTED → UNRESOLVED
REJECTED → UNRESOLVED, PENDING_REVIEW
UNRESOLVED → PENDING_REVIEW, ACCEPTED, REJECTED
```

### 4.6 Residual Risk Lifecycle

**Effectiveness Levels:**
- `NOT_ASSESSED` - No verified mitigation effectiveness available
- `PROVISIONAL` - Some mitigation information exists, but evidence is insufficient for a defensible residual assessment
- `ASSESSED` - Sufficient verified mitigation effectiveness evidence exists

**Residual Risk Calculation Rules:**
- Inherent risk score must NEVER change because of mitigation
- Proposed, rejected, merely approved, or unimplemented mitigations must NOT reduce residual risk
- Unverified or provisional effectiveness must NOT reduce residual risk
- Only eligible implemented mitigations with assessed effectiveness may contribute to residual-risk assessment
- If a defensible residual score cannot be calculated, leave it unset (`undefined`) and explain why in `residualRiskAssessmentNotes`
- Preserve evidence references and assessment history supporting an assessed residual score
- Do not silently treat missing evidence as zero risk
- Do not invent a formula for combining multiple mitigations

**Assessment States:**
| State | Conditions | Residual Score |
|-------|------------|----------------|
| `NOT_ASSESSED` | No implemented mitigations with ASSESSED effectiveness | `undefined` |
| `PROVISIONAL` | Multiple eligible mitigations (no combination formula) OR single mitigation missing verified effective percent | `undefined` |
| `ASSESSED` | Single implemented mitigation with ASSESSED effectiveness and verified percent | Calculated: `inherentRiskScore × (1 - effectiveness/100)` |

**Multiple Mitigation Combination:**
The test formula `combined = m1 + m2 × (1 - m1/100) × overlap` exists in tests but is NOT used in production residual risk calculation. No validated methodology or evidence source exists for the `overlap` parameter. When multiple assessed mitigations exist, residual risk remains `PROVISIONAL` with score `undefined`.

**Assessment History:**
Each residual risk assessment is appended to the `residual_risk_assessments` table as an immutable record with:
- `riskId`, `assessmentState`, `residualRiskScore`, `inherentRiskScore`
- `evidenceRefs`, `assessmentNotes`, `assessedBy`, `assessedAt`

### 4.7 Risk Data Model Extensions

**New Tables:**

#### `risks`
```typescript
{
  _id: Id<"risks">,
  projectId: Id<"projects">,
  entityId?: Id<"graph_entities">,
  stakeholderId?: Id<"graph_entities">,
  locationId?: Id<"graph_entities">,
  title: string,
  description: string,
  category: "environmental" | "social" | "technical" | "financial" | "legal",
  // Risk factors are OPTIONAL - if any is missing, inherentRiskScore will be null (INSUFFICIENT_DATA)
  likelihood?: 1 | 2 | 3 | 4 | 5,
  impact?: 1 | 2 | 3 | 4 | 5,
  exposure?: 1 | 2 | 3 | 4 | 5,
  // Inherent risk score: null if any factor is missing (INSUFFICIENT_DATA)
  inherentRiskScore: number | null,
  residualRiskScore?: number,
  residualRiskAssessment?: "NOT_ASSESSED" | "PROVISIONAL" | "ASSESSED",
  residualRiskEvidenceRefs?: (Id<"documents"> | Id<"citizen_feedback">)[],
  residualRiskAssessmentNotes?: string,
  riskLevel: "low" | "medium" | "high" | "critical" | "INSUFFICIENT_DATA",
  status: "PENDING_REVIEW" | "ACCEPTED" | "REJECTED" | "UNRESOLVED",
  auditTrail: [...],
  createdBy: string,
  createdAt: number,
  updatedAt: number,
}
```

**Missing Factor Handling:**
- Each risk factor (likelihood, impact, exposure) is independently validated when supplied
- If ANY required factor is unavailable, `inherentRiskScore` is `null` and `riskLevel` is `"INSUFFICIENT_DATA"`
- The formula `Likelihood × Impact × Exposure` is only applied when all three factors are present
- `getPrioritizedRisks` returns scored risks first, then unscored (INSUFFICIENT_DATA) risks sorted by title

**Note:** The `confidence` field has been removed from the risks table. All risk values are directly specified (likelihood, impact, exposure) and must be evidence-grounded.

#### `risk_mitigations`
```typescript
{
  _id: Id<"risk_mitigations">,
  riskId: Id<"risks">,
  description: string,
  status: "proposed" | "approved" | "rejected" | "implemented",
  supportingEvidenceType?: "verified_fact" | "reported_concern" | "inferred_relationship" | "unverified_hypothesis",
  supportingEvidenceRef?: Id<"documents"> | Id<"citizen_feedback"> | Id<"historical_evidence">,
  supportingEvidencePassage?: string,
  existingMitigationRef?: Id<"mitigations">,
  missingCoverage: boolean,
  coverageReason?: string,
  recommendationReason: string,
  effectivenessLevel: "NOT_ASSESSED" | "PROVISIONAL" | "ASSESSED",
  verifiedEffectivePercent?: number,  // 0-100, only when ASSESSED
  assessmentBasis?: {
    methodology: string,
    outcomeMetric: string,
    measurementPeriod: string,
    supportingEvidenceRef: Id<"documents"> | Id<"citizen_feedback">,
    rationale: string,
  },
  effectivenessEvidenceRef?: Id<"documents"> | Id<"citizen_feedback">,  // Documents/citizen_feedback only
  implementationEvidenceRef?: Id<"documents"> | Id<"citizen_feedback">,  // No historical_evidence allowed
  createdBy: string,
  createdAt: number,
  updatedAt: number,
  reviewHistory: [...],
}
```

#### `evidence_items`
```typescript
{
  _id: Id<"evidence_items">,
  riskId: Id<"risks">,
  evidenceType: "DOCUMENTED" | "CITIZEN_VOICE" | "PATTERN_INFERRED" | "HISTORICAL_ANALOG",
  evidenceRef: Id<"documents"> | Id<"citizen_feedback"> | Id<"historical_evidence">,
  sourceEvidenceType: "verified_fact" | "reported_concern" | "inferred_relationship" | "unverified_hypothesis",
  relevance: "primary" | "supporting",
  evidenceStrength: "verified" | "unverified",  // Derived from source record, not caller-supplied
  verificationStatus: "verified" | "unverified",  // Derived from source record for project evidence
  sourcePassage?: string,
  addedBy: string,
  addedAt: number,
}
```

#### `residual_risk_assessments`
```typescript
{
  _id: Id<"residual_risk_assessments">,
  riskId: Id<"risks">,
  assessmentState: "NOT_ASSESSED" | "PROVISIONAL" | "ASSESSED",
  residualRiskScore?: number,
  inherentRiskScore: number,
  // Mitigation-related fields for audit trail and context
  eligibleMitigationIds?: Id<"risk_mitigations">[],
  mitigationEffectivenessSnapshots?: Array<{
    mitigationId: Id<"risk_mitigations">,
    verifiedEffectivePercent: number,
    effectivenessEvidenceRef: Id<"documents"> | Id<"citizen_feedback">,
    implementationEvidenceRef: Id<"documents"> | Id<"citizen_feedback">,
  }>,
  evidenceRefs?: (Id<"documents"> | Id<"citizen_feedback">)[],
  assessmentNotes?: string,
  assessedBy: string,
  assessedAt: number,
}
```

**Assessment History:**
Each residual risk assessment is appended to the `residual_risk_assessments` table as an immutable record with complete mitigation context for auditability.

**Evidence Provenance Types:**
- `DOCUMENTED` - Risks from project documents (EIA, DPR, etc.)
- `CITIZEN_VOICE` - Risks from citizen feedback/concerns
- `PATTERN_INFERRED` - Risks inferred from ML analysis
- `HISTORICAL_ANALOG` - Risks from historical evidence comparisons (global, not project-scoped)

**Note:** Historical evidence is global (not project-scoped) but requires verification before it can establish a verified current risk in a project.

---

**Implemented:** Prompts 4-7 complete (November 2026)
**Owner:** Dev 1 (Coordinator)

### 5.1 Risk Identification

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `identifyRisk` | mutation | `projectId, title, description, category, entityId?, stakeholderId?, locationId?, likelihood?, impact?, exposure?, evidenceRef, evidenceType, sourcePassage?` | Creates an evidence-grounded risk. Factors are optional - if any is missing, inherentRiskScore will be null (INSUFFICIENT_DATA) |

### 5.2 Risk Retrieval

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `getRisksForProject` | query | `projectId, category?, status?, riskLevel?` | Lists all risks with optional filters, supports `INSUFFICIENT_DATA` risk level |
| `getRiskWithEvidence` | query | `riskId` | Gets risk with full evidence chain, handles null factors gracefully |
| `getPrioritizedRisks` | query | `projectId` | Returns scored risks first, then unscored (INSUFFICIENT_DATA) risks sorted by title |
| `getRiskImpactTrace` | query | `projectId, riskId` | Gets risk with related entities and evidence |

### 5.3 Evidence Management

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `addEvidence` | mutation | `riskId, evidenceType, evidenceRef, sourceEvidenceType, relevance, evidenceStrength, verificationStatus, sourcePassage?` | Adds evidence to a risk. Verification status derived from `evidence_verifications` table for documents/feedback |

**Historical Evidence Rules:**
- Historical evidence is global (not project-scoped)
- Cross-project restriction: Document evidence and citizen feedback evidence cannot cross projects
- Historical evidence alone cannot establish a verified current risk without additional verification
- Historical evidence is always unverified for current-project facts

### 5.4 Mitigation Management

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `suggestMitigations` | query | `riskId` | Finds candidate mitigations from evidence |
| `createMitigationCandidate` | mutation | `riskId, mitigationId, notes?` | Creates a mitigation candidate from template. Coverage check uses template's category via `existingMitigationRef` |
| `getMitigationsForRisk` | query | `riskId` | Lists all mitigation candidates for a risk |
| `approveMitigation` | mutation | `mitigationId, notes?` | Approves a mitigation candidate |
| `rejectMitigation` | mutation | `mitigationId, notes?` | Rejects a mitigation candidate |
| `implementMitigation` | mutation | `mitigationId, implementationEvidenceRef, notes?` | Implements an approved mitigation |
| `verifyMitigationEffectiveness` | mutation | `mitigationId, effectivenessPercent, effectivenessEvidenceRef, notes?, assessmentBasis?` | Assesses mitigation effectiveness. **Always returns PROVISIONAL** - there is no defensible quantitative validation method yet. Evidence references are validated (existence, same-project) but do not constitute quantitative effectiveness. |

**Mitigation Effectiveness Rules:**
- `NOT_ASSESSED` - No verified mitigation effectiveness available (initial state)
- `PROVISIONAL` - Effectiveness level for all outputs of this function. A caller-supplied percentage plus evidence reference does NOT constitute quantitative effectiveness without a validated methodology.
- `ASSESSED` - Not currently achievable. When a quantitative validation method is implemented in the project, this state will become available.
- Unapproved mitigations do not reduce residual risk score
- Unverified or provisional effectiveness does not reduce residual risk score
- Historical evidence cannot be used for implementationEvidenceRef or effectivenessEvidenceRef

### 5.5 Human Review Workflow

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `updateRiskStatus` | mutation | `riskId, status, notes?` | Updates risk status. **Action is derived internally as "status_updated"** - caller-supplied action is rejected |
| `requestAdditionalEvidence` | mutation | `riskId, notes?` | Flags risk for more evidence |

**Status Valid Transitions:**
- `PENDING_REVIEW` → `ACCEPTED`, `REJECTED`, `UNRESOLVED`
- `ACCEPTED` → `UNRESOLVED`
- `REJECTED` → `UNRESOLVED`, `PENDING_REVIEW`
- `UNRESOLVED` → `PENDING_REVIEW`, `ACCEPTED`, `REJECTED`

### 5.6 Authorization Rules

| Role | Can View | Can Create | Can Edit |
|------|----------|------------|----------|
| Owner | ✅ | ✅ | ✅ |
| Editor | ✅ | ✅ | ✅ |
| Viewer | ✅ | ❌ | ❌ |

**Project Isolation:**
- All operations require project membership verification
- Document evidence must belong to the same project
- Citizen feedback evidence must belong to the same project
- Historical evidence is global

### 5.7 Audit Trail

Each risk maintains an `auditTrail` array with entries containing:
- `action` - The action performed
- `performedBy` - authId of the actor
- `performedAt` - Timestamp (milliseconds since epoch)
- `notes` - Optional notes
- `previousValue` - Optional: value before change
- `newValue` - Optional: value after change

---

## 6. ML Service API Contracts

**Owner:** Dev 1 (Coordinator) — ML service integration ownership confirmed

### 6.1 Health Check

**Endpoint:** `GET /health`
**Response:**
```json
{
  "status": "ok",
  "service": "ml-service",
  "python": "3.14.6",
  "torch": "2.15.0+cu132",
  "cuda_available": true,
  "models_loaded": false,
  "models": [],
  "device": "cuda:0"
}
```
**Note:** `models_loaded: false` accurately reflects that no trained models (mBERT/XLM-R) are loaded. Keyword-based fallback is always available.

### 6.2 Language Detection

**Endpoint:** `POST /detect-language`
**Request:**
```json
{
  "text": "string (up to 1000 characters per request)"
}
```
**Response:**
```json
{
  "language": "en",
  "confidence": 0.98,
  "script": "Latin"
}
```
**Supported languages:** en, te, te-Latn, kn, kn-Latn
**Authentication:** Bearer `ML_SERVICE_API_KEY`
**Local verification:** Native Telugu and Kannada script detection uses Unicode ranges; Romanized detection uses explicit keyword heuristics and must not be treated as calibrated language identification.

### 6.3 Concern Classification

**Endpoint:** `POST /classify`
**Request:**
```json
{
  "texts": ["string"],
  "languages": ["en", "te", "te-Latn"]  // Optional, auto-detect if omitted
}
```
**Response:**
```json
{
  "results": [
    {
      "category": "environmental",
      "confidence": 0.85,
      "subcategory": "water quality",
      "method": "keyword",
      "isModelReady": false
    }
  ]
}
```
**Categories:** environmental, social, technical, financial, legal, unclassified
**Note:** Current implementation uses keyword-based fallback (method: "keyword", isModelReady: false). Supervised ML models (mBERT/XLM-R) are NOT loaded due to lack of labeled Telugu/Kannada infrastructure data. Returns "unclassified" with confidence 0.3 when below threshold.
**Protected route:** Requires Bearer `ML_SERVICE_API_KEY`.

### 6.4 Entity Extraction

**Endpoint:** `POST /extract`
**Request:**
```json
{
  "texts": ["string"],
  "languages": ["en", "kn"]  // Optional
}
```
**Response:**
```json
{
  "results": [
    {
      "locations": ["Central Park", "Chennai"],
      "stakeholders": ["Residents", "City Council"],
      "infrastructureTypes": ["water supply", "road"],
      "dates": ["2023-06-15", "June 2023"]
    }
  ]
}
```
**Note:** Current implementation uses pattern-based regex extraction (not model-based NER). English, Telugu, Kannada, and Romanized terms have separate pattern sets, but coverage is limited and not equivalent to trained NER. No trained NER model is loaded.
**Protected route:** Requires Bearer `ML_SERVICE_API_KEY`.

### 6.5 Combined Analyze (Batch)

**Endpoint:** `POST /analyze`
**Request:**
```json
{
  "texts": ["string"],
  "languages": ["en"]  // Optional
}
```
**Response:**
```json
{
  "results": [
    {
      "language": "en",
      "languageConfidence": 0.99,
      "classification": {
        "category": "environmental",
        "confidence": 0.85
      },
      "entities": {
        "locations": ["Downtown"],
        "stakeholders": ["Citizens"],
        "infrastructureTypes": ["water"],
        "dates": ["2023"]
      }
    }
  ]
}
```

### 6.6 Error Responses

All endpoints may return:
```json
{
  "error": "string",
  "details": "string (optional)"
}
```

**Status codes:**
- 200: Success
- 400: Bad request (invalid payload)
- 422: Unprocessable entity (text too long, language not supported)
- 500: Server error (model crashed, GPU OOM)

---

## 7. Next.js Route Handlers (API Routes)

**Status:** Phase 7 - Frontend Implementation Complete (2026-12-09)
**Owner:** Dev 3 (Lucky)

### 7.1 Better Auth Route Handler (Existing)

**Location:** `src/app/api/auth/[...all]/route.ts`
```typescript
import { handler } from "@/lib/auth-server";
export const { GET, POST } = handler;
```

This is the only REST API route currently implemented. It delegates to Better Auth for authentication.

### 7.2 Convex Functions Used by Frontend (Primary API Surface)

The frontend uses Convex React client (`api.*` references) directly. These are the **actual** API contracts:

#### 7.2.1 Authentication & User Management

| Function | Type | Args | Description | Auth |
|----------|------|------|-------------|------|
| `auth.getUserWithRole` | query | `{}` | Get current user with role | Authenticated |
| `users.listUsers` | query | `{}` | List all users | Admin |
| `users.searchUsers` | query | `search?, role?, registrationCompleted?, isBlocked?, departmentId?, limit?` | Search/filter users | Admin |
| `users.assignRole` | mutation | `userId, role` | Assign role to user | Admin |
| `users.assignDepartmentToUser` | mutation | `userId, departmentId` | Assign user to department | Admin |
| `users.getAccountStatus` | query | `userId` | Get full account status | Admin |

#### 7.2.2 Department Management (Convex Functions)

| Function | Type | Args | Description | Auth |
|----------|------|------|-------------|------|
| `departments.listDepartments` | query | `{}` | List all departments (public view: _id, name, code, isActive) | None |
| `departments.getDepartment` | query | `departmentId` | Get department details | Authenticated |
| `departments.createDepartment` | mutation | `name, description, code` | Create new department | Admin |
| `departments.updateDepartment` | mutation | `departmentId, name?, description?, isActive?` | Update department | Admin |
| `departments.deleteDepartment` | mutation | `departmentId` | Delete department | Admin |
| `departments.addDepartmentMember` | mutation | `departmentId, userId, role` | Add member to department | Dept admin (own dept) |
| `departments.removeDepartmentMember` | mutation | `departmentId, userId` | Remove member from department | Dept admin (own dept) |
| `departments.listDepartmentProjects` | query | `departmentId` | List department's projects | Dept admin (own dept) |
| `departments.assignProjectToDepartment` | mutation | `projectId, departmentId` | Assign project to department | Owner or dept admin |
| `departments.removeProjectFromDepartment` | mutation | `projectId` | Remove project from department | Owner or dept admin |

#### 7.2.3 Project Management (Convex Functions)

| Function | Type | Args | Description | Auth |
|----------|------|------|-------------|------|
| `projects.listProjects` | query | `{}` | List user's projects (owned + member) | Authenticated |
| `projects.getProject` | query | `projectId` | Get project details | Member |
| `projects.createProject` | mutation | `name, description, location, startDate, expectedEndDate` | Create project | Authenticated |
| `projects.updateProject` | mutation | `projectId, name?, description?, ...other fields` | Update project | Owner |
| `projects.deleteProject` | mutation | `projectId` | Delete project | Owner |
| `projects.listOwnedProjects` | query | `{}` | List projects owned by current user | Authenticated |
| `projects.listPublishedProjects` | query | `{}` | List published projects (public) | None |
| `projects.getPublishedProject` | query | `projectId` | Get published project (public) | None |
| `projects.publishProject` | mutation | `projectId` | Publish a project | Owner |
| `projects.addProjectMember` | mutation | `projectId, userId, role` | Add member to project | Owner |
| `projects.listProjectMembers` | query | `projectId` | List project members | Member |
| `projects.removeProjectMember` | mutation | `projectId, userId` | Remove member from project | Owner |

### 7.3 Authentication Flow

Users authenticate via Better Auth at:
- Sign up: `/auth/signup`
- Login: `/auth/login`

After authentication, the Convex React client provides:
- `fetchAuthQuery()` - for queries
- `fetchAuthMutation()` - for mutations

The `getUserWithRole` query returns:
```typescript
{
  email: string,
  subject: string,  // Better Auth user ID
  role: "admin" | "department_admin" | "project_manager" | "analyst" | "citizen"
}
```

### 7.4 Development Convex Query/Mutation Access

For direct Convex access (e.g., debugging, CLI):

```typescript
// Using Convex CLI
bunx convex run functionName --args='{"arg": "value"}'

// Example: List departments
bunx convex run departments.listDepartments

// Example: Create department (admin only)
bunx convex run departments.createDepartment --args='{"name": "Test", "description": "Desc", "code": "TEST"}'
```

---

## 8. ML Service Client Interface (TypeScript)

**Owner:** Dev 3 (Lucky) - implementation; Dev 2 (Akshay) - API definition

### `ml-client.ts`

```typescript
interface MLResponse {
  status: number;
  data: any;
  error?: string;
}

class MLClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async health(): Promise<MLResponse> {
    // GET /health
  }

  async detectLanguage(text: string): Promise<MLResponse> {
    // POST /detect-language
  }

  async classify(texts: string[], languages?: string[]): Promise<MLResponse> {
    // POST /classify
  }

  async extract(texts: string[], languages?: string[]): Promise<MLResponse> {
    // POST /extract
  }

  async analyze(texts: string[], languages?: string[]): Promise<MLResponse> {
    // POST /analyze
  }
}

export const mlClient = new MLClient(process.env.NEXT_PUBLIC_ML_SERVICE_URL);
```

**Environment variable:** `NEXT_PUBLIC_ML_SERVICE_URL` (http://localhost:8000 in dev)

---

## 9. Integration Patterns

### 9.1 Document Upload Flow

```
1. Frontend: POST /api/documents (multipart/form-data)
2. Route Handler: Save file to Convex storage, extract text if small PDF/txt
3. Route Handler: Call ML analyze endpoint for classification/extraction
4. ML Service: Return language, category, entities
5. Route Handler: Create Document + Concern records in Convex
6. Return: Document ID, Concern IDs
```

### 9.2 Evidence Retrieval Flow

```
1. Frontend: GET /api/evidence?query=criteria
2. Route Handler: Build Convex query with semantic search (Phase 4)
   OR: Proxy to ML service if using sentence-transformers
3. ML Service (optional): Compute embeddings, FAISS/convex vector search
4. Route Handler: Filter by category/infrastructure type
5. Return: Ranked list of evidence
```

### 9.3 Concern Prioritisation Flow

```
1. Concerns have: category, mitigationStatus, evidence strength
2. Algorithm (Phase 5):
   priority = severity_weight × category_severity
           + frequency_weight × concern_frequency
           + evidence_weight × evidence_strength
3. Computed on read (via Convex query) or stored in concern record
4. API: GET /api/concerns/prioritized/[projectId]
```

---

## 10. Error Handling

### 10.1 ML Service Errors

- **Model load failure:** `/health` returns `models_loaded: false`, 500
- **GPU OOM:** Return 500 with "resource exhausted" message
- **Text too long:** Return 422 with character limit
- **Language not supported:** Return 422 with supported languages list

### 10.2 Convex Errors

- Use Convex's built-in error handling in mutations/queries
- Propagate meaningful messages to Route Handlers
- Frontend: Display user-friendly toast/snackbar

### 10.3 Route Handler Errors

- Always return JSON: `{ error: "message" }`
- Use appropriate HTTP status codes
- Log errors (stdout is captured by Convex logs)

---

## 11. Rate Limits & Constraints

### ML Service
- Request size: 1000 characters per text
- Batch size: 32 items per request
- Rate limit: 100 requests/minute (documented, adjust as needed)
- Model loading time: ~30s at startup

### Convex
- Query size: 10MB limit for file storage
- Mutation input: 1MB limit
- Free tier limits (Phase 9): Check before production deployment

---

## 12. Version History

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 0.1 | 2026-11-22 | Initial: Phase 0 data models, ML API shapes, Route Handler structure | Dev 1 |
| 1.0 | 2026-11-26 | Prompts 4-6: Auth, Documents, Feedback, Knowledge Graph APIs | Dev 1 |
| 2.0 | 2026-11-27 | Prompt 7: Risk Analysis Engine, Evidence Traceability, Mitigation Management | Dev 1 |
| 3.0 | 2026-11-27 | Prompt 7 Defect Corrections: Added INSUFFICIENT_DATA risk level, nullable risk factors/schemas, single source of truth for verification, PROVISIONAL-effectiveness default, mitigation snapshots in residual assessment, category-based coverage via existingMitigationRef, derived audit action in updateRiskStatus, safe prioritized retrieval for unscored risks | Dev 1 |
| 3.1 | 2026-12-06 | ML Service contracts updated: models_loaded=false, keyword-based fallback documented, supervised ML BLOCKED, entity extraction noted as pattern-based (English only) | Dev 1 |
| 4.0 | 2026-12-09 | Task 8 Security Fixes: listDepartments returns only public fields; getDepartment requires auth with tiered access (admin/full details, member/full details, other/public only); deleteDepartment checks for projects before deletion (no cascade delete); addDepartmentMember restricts department_admin role to department scope only; department isolation verified for all project queries; added 61 comprehensive security contract tests. Fix: Corrected API contract documentation - removed false REST routes, documented actual Convex functions. Fix: ML endpoints use keyword fallback (not 503 errors). Added seedTestData.ts for development data seeding. | Dev 1 |
| 4.1 | 2026-12-09 | Fixed API contract documentation: removed false REST routes, documented actual Convex functions; added seedTestData.ts with idempotent test data seeding and role assignment utilities | Dev 1 |

---

## 12. Department API Security Notes

**Security Verified:** All 956 Convex tests pass, including 61 new security contract tests.

### Access Control Matrix

| Function | Public | Citizen | Analyst | Dept Admin | Project Mgr | Admin |
|----------|--------|---------|---------|------------|-------------|-------|
| `listDepartments` | ✅ (public fields only) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `getDepartment` | ❌ | ❌ | ❌ | ✅ (own dept) | ❌ | ✅ |
| `createDepartment` | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| `updateDepartment` | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| `deleteDepartment` | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| `addDepartmentMember` | ❌ | ❌ | ❌ | ✅ (own dept) | ❌ | ✅ |
| `removeDepartmentMember` | ❌ | ❌ | ❌ | ✅ (own dept) | ❌ | ✅ |
| `assignProjectToDepartment` | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| `listDepartmentProjects` | ❌ | ❌ | ❌ | ✅ (own dept) | ❌ | ✅ |

### Department Deletion Safety Rules

1. **Project Check:** `deleteDepartment` throws error if department has any assigned projects
2. **No Cascade Delete:** Projects are NOT auto-deleted with department
3. **Member Cleanup:** Users' department association removed, membership records deleted
4. **User Preservation:** User accounts remain intact (only department reference removed)

### Department Member Role Restriction

The `role` in `department_members` table is **ONLY** for department scoping (admin/member access level). It does NOT grant application-level privileges. Application roles (`admin`, `department_admin`, `project_manager`, `analyst`, `citizen`) are stored in the `user.role` table field.

---

## Notes

- **Contract ownership:** Dev 1 (Convex), Dev 2 (ML), Dev 3 (Frontend) - each section updated by respective owner
- **Version bump:** Any breaking change increments version number
- **Mock servers:** Use for parallel testing until Phase 5
- **Typescript interfaces:** Generate from this document (keep source of truth)
- **Free tier constraints apply** - all services must fit within free limits

## 13. Frontend Implementation Status (Phase 7 - Complete)

**Status:** Complete as of 2026-12-09

### Implemented Pages

| Page | Path | API Functions Used |
|------|------|-------------------|
| Documents Detail | `/documents/[id]` | `getDocument`, `getDocumentExtractedText`, `listProjectDocuments`, `getDownloadUrl` |
| Risk Detail | `/risk/[id]` | `getRiskWithEvidence`, `getMitigationsForRisk`, `approveMitigation`, `rejectMitigation`, `implementMitigation`, `verifyMitigationEffectiveness`, `createMitigationCandidate` |
| Evidence Search | `/evidence-search` | `listProjects`, `listProjectDocuments`, `listProjectFeedback`, `findEntitiesByEvidence` |
| Admin | `/admin` | `getUserWithRole`, `listUsers`, `assignRole`, `listDepartments` |
| Departments | `/departments` | `getUserWithRole`, `listDepartments`, `listUsers`, `getDepartment`, `listDepartmentProjects`, `addDepartmentMember`, `removeDepartmentMember` |

### Implemented Components

- **Mitigation Workflow UI:** Risk detail page with propose, approve, reject, implement, verify flows
- **Document Download:** Download button using `getDownloadUrl` API
- **Evidence Search:** Cross-project entity search by evidence document/feedback/historical reference
- **User Management:** Admin page with user listing, search, role assignment, department assignment, account status, and block/unblock actions
- **Department Management:** Admin page with department creation and listing; Department page with member management and project assignment
- **Department Detail Page:** `/departments` - Shows department members, allows adding/removing members (dept_admin only), lists department projects

### Key Implementation Notes

1. **Risk Detail Page:** Created modal dialogs for propose, implement, verify, and reject actions. Uses `risk_id` param as `riskId`, not `documentId`.

2. **Mitigation Creation:** `createMitigationCandidate` requires:
   - `riskId`: Risk identifier
   - `mitigationId`: Template mitigation from `mitigations` table
   - `supportingEvidenceRef`: Optional document/feedback ID

3. **Document Download:** Uses `getDownloadUrl` query (not mutation). Increments download count automatically.

4. **Evidence Search:** Uses conditional query pattern to avoid type errors when project not selected.

5. **Admin User Management:** Complete implementation with:
   - User listing via `listUsers`
   - Search via `searchUsers`
   - Role assignment via `assignRole`
   - Department assignment via `assignDepartmentToUser`
   - Account status via `getAccountStatus`
   - Block/unblock via `updateUserAccountStatus`

6. **Department Management:** Complete implementation with:
   - Department listing via `listDepartments` (public view: name, code, isActive)
   - Department details via `getDepartment` (full view for admin/member, public view for others)
   - Member management: add/remove via `addDepartmentMember`/`removeDepartmentMember`
   - Project assignment: list via `listDepartmentProjects`, assign via `assignProjectToDepartment`
   - Deletion protection: `deleteDepartment` requires no assigned projects

7. **Role-Specific Access:**
   - `admin`: Full access to all admin and department management features
   - `department_admin`: Limited to their own department's member and project management
   - `project_manager`, `analyst`, `citizen`: Redirected to department-specific views

### 13.6 Version History Update

| Version | Date | Changes | Author |
|---------|------|---------|--------|
| 4.0 | 2026-12-09 | Task 8: Added departments schema/table, department_members table, departmentId field on user and projects. Implemented listUsers, searchUsers, assignDepartmentToUser, removeDepartmentFromUser, getAccountStatus, updateUserAccountStatus in users.ts. Implemented createDepartment, listDepartments, getDepartment, updateDepartment, deleteDepartment, addDepartmentMember, removeDepartmentMember, assignProjectToDepartment, listDepartmentProjects in departments.ts. Enhanced getHistoricalEvidence with date range and search filters. | Dev 1 |

### 13.1 User Management API (Complete)

#### Data Model Extensions

**Updated `user` table:**
```typescript
{
  _id: Id<"user">,
  authId: string,                  // Better Auth user ID
  name: string,
  email: string,
  role: "admin" | "department_admin" | "project_manager" | "analyst" | "citizen",
  verificationStatus: "unverified" | "verified",
  isBlocked: boolean,
  registrationCompleted: boolean,
  createdAt: number,
  departmentId?: Id<"departments">, // New: department association
}
```

**New `departments` table:**
```typescript
{
  _id: Id<"departments">,
  name: string,
  description: string,
  code: string,                      // Short code (e.g., "PWD", "IRRIGATION")
  createdAt: number,
  updatedAt: number,
  createdBy: string,                 // authId of admin who created
  isActive: boolean,
}
```

**New `department_members` table:**
```typescript
{
  _id: Id<"department_members">,
  departmentId: Id<"departments">,
  userId: string,                    // authId
  role: "admin" | "member",
  joinedAt: number,
}
```

**Updated `projects` table:**
```typescript
{
  // ... existing fields ...
  departmentId?: Id<"departments">,  // New: department association
}
```

### 13.2 User Management Functions

| Function | Type | Args | Description | Auth |
|----------|------|------|-------------|------|
| `completeRegistration` | mutation | `name` | Complete signup with name | Auth (self) |
| `assignRole` | mutation | `userId, role` | Admin-only role assignment | Admin |
| `listUsers` | query | `{}` | List all users | Admin |
| `searchUsers` | query | `search?, role?, registrationCompleted?, isBlocked?, departmentId?, limit?` | Search/filter users | Admin |
| `assignDepartmentToUser` | mutation | `userId, departmentId` | Assign user to department | Admin |
| `removeDepartmentFromUser` | mutation | `userId` | Remove department from user | Admin |
| `getAccountStatus` | query | `userId` | Get full account status | Admin |
| `updateUserAccountStatus` | mutation | `userId, isBlocked` | Block/unblock user | Admin |

### 13.3 Department Management Functions

| Function | Type | Args | Description | Auth |
|----------|------|------|-------------|------|
| `createDepartment` | mutation | `name, description, code` | Create new department | Admin |
| `listDepartments` | query | `{}` | List all departments (public view: name, code, isActive only) | None |
| `getDepartment` | query | `departmentId` | Get department with members | Authenticated: Admin/Dept Admin/Member gets full details, others get public view only |
| `updateDepartment` | mutation | `departmentId, name?, description?, isActive?` | Update department | Admin |
| `deleteDepartment` | mutation | `departmentId` | Delete department (requires no assigned projects) | Admin |
| `addDepartmentMember` | mutation | `departmentId, userId, role` | Add member to department | Department admin (own department only) |
| `removeDepartmentMember` | mutation | `departmentId, userId` | Remove member from department | Department admin (own department only) |
| `assignProjectToDepartment` | mutation | `projectId, departmentId` | Assign project to department | Project owner or dept admin |
| `listDepartmentProjects` | query | `departmentId` | List department's projects | Department admin (own department only) |

### 13.4 Department Project Isolation Rules

1. **Project Ownership:** A department admin can only manage projects within their department
2. **Cross-department access:** Regular members cannot access projects outside their department
3. **Admin override:** Admin role bypasses department scoping
4. **Public projects:** `listPublishedProjects` and `getPublishedProject` are always public

### 13.5 Historical Evidence Search (Enhanced)

The `getHistoricalEvidence` query now supports additional filters:

| Function | Type | Args | Description |
|----------|------|------|-------------|
| `getHistoricalEvidence` | query | `infrastructureType?, category?, startDate?, endDate?, search?, limit?` | Search historical evidence with filtering |

**New Filters:**
- `startDate`, `endDate` - Date range filtering (ISO date strings)
- `search` - Search in title, content, or source text