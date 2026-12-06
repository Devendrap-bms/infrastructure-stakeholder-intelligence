# Task 15.6C.1 — Citizen Feedback Submission and Lifecycle Workflow Backend Report

**Project:** Infrastructure Stakeholder Intelligence  
**Date:** 2026-12-01  
**Branch:** feat/devendra/dataset-preparation  
**Status:** ✅ Implementation Complete — All Requirements Met  

---

## Executive Summary

The citizen feedback submission and lifecycle workflow backend is **fully implemented** in the existing Convex architecture. All requirements specified in Task 15.6C.1 are satisfied by the current implementation in `convex/citizen_feedback.ts` and the Convex schema (`convex/schema.ts`). No new implementation was required — the workflow was already complete as part of Prompt 5 (Documents & Citizen Feedback).

---

## 1. Files Inspected

| File | Purpose | Status |
|------|---------|--------|
| `convex/citizen_feedback.ts` | Main feedback mutations/queries | ✅ Complete |
| `convex/schema.ts` | Database schema (citizen_feedback, feedback_archive tables) | ✅ Complete |
| `convex/citizen_feedback.test.ts` | Unit tests for language, access control, archive | ✅ 36 tests pass |
| `docs/SHARED_CONTRACTS.md` | API contracts §5 (Feedback API) | ✅ Aligned |

---

## 2. Implemented Workflow

### 2.1 Citizen Feedback Submission

**Function:** `submitFeedback` (mutation)

```typescript
args: {
  projectId: v.id("projects"),
  content: v.string(),           // Original text preserved exactly
  language: "en" | "te" | "te-Latn" | "kn" | "kn-Latn",
  source: "web" | "mobile" | "api",
  submittedBy?: v.string(),      // Optional citizen identifier
}
```

**Behavior:**
- Authenticated user must be project member (owner, editor, or viewer)
- Content length validated (max 10,000 characters)
- Original feedback text stored **exactly as submitted** — no modification
- Language and source stored with correct enum values
- Initial statuses set: `processingStatus: "pending"`, `classificationStatus: "pending"`, `entitiesStatus: "pending"`, `humanReviewStatus: "pending"`
- `reviewHistory` initialized as empty array
- `submittedAt` timestamp recorded (milliseconds since epoch)
- Returns `{ feedbackId }`

### 2.2 Feedback Retrieval

**Function:** `getFeedback` (query)
- Retrieves single feedback by ID with project access check
- Returns full feedback record including all status fields and review history

**Function:** `listProjectFeedback` (query)
- Lists all feedback for a project using `by_project` index
- Optional `limit` parameter
- Requires project membership

### 2.3 Status Transitions

| Status Field | Values | Transition Control |
|--------------|--------|-------------------|
| `processingStatus` | pending → processing → completed/failed | **Owner only** via `updateProcessingStatus` |
| `classificationStatus` | pending → processing → completed/failed | Set to completed by `addClassificationResults` (owner only) |
| `entitiesStatus` | pending → processing → completed/failed | Set to completed by `addClassificationResults` (owner only) |
| `humanReviewStatus` | pending → reviewed/flagged | Any project member via `updateReviewStatus` |

**Status Independence:** Each status field is independent — classification can complete while entities are still processing, human review can happen at any time.

### 2.4 Classification Results (ML Service Integration)

**Function:** `addClassificationResults` (mutation) — **Owner only**

```typescript
args: {
  feedbackId: v.id("citizen_feedback"),
  category: "environmental" | "social" | "technical" | "financial" | "legal",
  confidence: v.number(),  // Validated 0–1
  entities: {
    locations?: string[],
    stakeholders?: string[],
    infrastructureTypes?: string[],
    dates?: string[],
  },
}
```

**Behavior:**
- Validates confidence is in range [0, 1]
- Populates `category`, `confidence`, `entities`
- Sets `classificationStatus`, `entitiesStatus`, `processingStatus` to "completed"
- **Restricted to project owner** until trusted ML service authentication is implemented (see blockers)

### 2.5 Human Review

**Function:** `updateReviewStatus` (mutation) — **Any project member**

```typescript
args: {
  feedbackId: v.id("citizen_feedback"),
  status: "pending" | "reviewed" | "flagged",
  notes?: string,
}
```

**Behavior:**
- Appends entry to `reviewHistory` with `reviewedBy`, `reviewedAt`, `status`, `notes`
- Updates `humanReviewStatus`
- Preserves full audit trail of all review actions

### 2.6 Feedback Deletion with Archive

**Function:** `deleteFeedback` (mutation) — **Owner only**

**Behavior:**
- Archives feedback content to `feedback_archive` table before deletion
- Preserves: `originalFeedbackId`, `content`, `language`, `source`, `archivedAt`, `archivedBy`, `projectDeleted`
- Deletes original feedback record
- Ensures no data loss on deletion

---

## 3. Data Model (Schema)

### `citizen_feedback` Table

```typescript
{
  projectId: v.id("projects"),
  content: v.string(),                          // Original text preserved exactly
  language: "en" | "te" | "te-Latn" | "kn" | "kn-Latn",
  source: "web" | "mobile" | "api",
  submittedBy: v.optional(v.string()),
  submittedAt: v.number(),
  processingStatus: "pending" | "processing" | "completed" | "failed",
  classificationStatus: "pending" | "processing" | "completed" | "failed",
  entitiesStatus: "pending" | "processing" | "completed" | "failed",
  humanReviewStatus: "pending" | "reviewed" | "flagged",
  reviewHistory: v.array({
    reviewedBy: v.string(),
    reviewedAt: v.number(),
    status: "pending" | "reviewed" | "flagged",
    notes: v.optional(v.string()),
  }),
  verificationStatus: "unverified" | "verified",  // Separate from human review
  verifiedBy: v.optional(v.string()),
  verifiedAt: v.optional(v.number()),
  verificationNotes: v.optional(v.string()),
  category: v.optional("environmental" | "social" | "technical" | "financial" | "legal"),
  confidence: v.optional(v.number()),
  entities: v.optional({
    locations: v.optional(v.array(v.string())),
    stakeholders: v.optional(v.array(v.string())),
    infrastructureTypes: v.optional(v.array(v.string())),
    dates: v.optional(v.array(v.string())),
  }),
}
```

**Indexes:** `by_project`, `by_submitter`, `by_language`, `by_review_status`, `by_processing_status`, `by_verification`

### `feedback_archive` Table

```typescript
{
  originalFeedbackId: v.string(),
  content: v.string(),
  language: "en" | "te" | "te-Latn" | "kn" | "kn-Latn",
  source: "web" | "mobile" | "api",
  archivedAt: v.number(),
  archivedBy: v.string(),
  projectDeleted: v.boolean(),
}
```

**Indexes:** `by_original_id`, `by_archived_at`

---

## 4. Access Control Behavior

| Operation | Required Role | Enforcement |
|-----------|---------------|-------------|
| `submitFeedback` | Project member (owner/editor/viewer) | `checkProjectAccess` → throws if "none" |
| `getFeedback` | Project member | `checkProjectAccess` → throws if "none" |
| `listProjectFeedback` | Project member | `checkProjectAccess` → throws if "none" |
| `updateProcessingStatus` | **Project owner only** | Throws if accessLevel !== "owner" |
| `addClassificationResults` | **Project owner only** | Throws if accessLevel !== "owner" |
| `updateReviewStatus` | Project member | `checkProjectAccess` → throws if "none" |
| `deleteFeedback` | **Project owner only** | Throws if accessLevel !== "owner" |

**Authentication:** All functions require valid Better Auth session via `authComponent.safeGetAuthUser`. Blocked users are rejected.

**Cross-Project Prevention:** Users cannot access feedback from projects they are not members of — enforced by `checkProjectAccess` on every operation.

---

## 5. Tests Executed

### 5.1 Citizen Feedback Specific Tests

```bash
bun test convex/citizen_feedback.test.ts
```

**Results:** ✅ 36 tests pass, 0 fail, 49 expect() calls

**Test Coverage:**
- Language support (5 variants: en, te, te-Latn, kn, kn-Latn)
- Feedback sources (web, mobile, api)
- Content length validation (10,000 char limit)
- Processing status independence (4 independent statuses)
- Review history preservation (reviewer, timestamp, status, notes)
- Original text preservation
- Unauthorized classification access (member vs owner)
- Classification confidence validation (0–1 range)
- Archive preservation (all fields preserved)
- Cross-project access prevention

### 5.2 Full Convex Test Suite

```bash
bun test convex/
```

**Results:** ✅ 522 tests pass, 0 fail, 1238 expect() calls

All related tests pass including auth, projects, documents, graph, risk engine, and citizen feedback.

---

## 6. Contract Compliance

### SHARED_CONTRACTS.md §5 (Feedback API)

| Endpoint | Contract | Implementation |
|----------|----------|----------------|
| `POST /api/feedback` | `submitFeedback` | ✅ Matches — `convex/citizen_feedback.ts:69` |
| `GET /api/projects/[projectId]/feedback` | `listProjectFeedback` | ✅ Matches — `convex/citizen_feedback.ts:153` |

**Contract Data Structure Alignment:**
- `content`: string (raw text input) ✅
- `language`: "en" | "te" | "te-Latn" | "kn" | "kn-Latn" ✅
- `source`: "web" | "mobile" | "api" ✅
- `submittedBy`: optional string ✅
- `submittedAt`: Date (stored as number) ✅

---

## 7. Verified Requirements Coverage

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Citizens can submit feedback against existing project | ✅ | `submitFeedback` mutation with projectId validation |
| Original feedback text preserved exactly | ✅ | `content: args.content` stored without modification (line 107) |
| Available language and script information stored correctly | ✅ | 5-language union enforced in schema and mutation args |
| Feedback persisted with correct ownership and timestamps | ✅ | `submittedBy`, `submittedAt`, project membership tracked |
| Existing feedback status transitions work correctly | ✅ | 4 independent statuses with proper transitions |
| Admins/authorized users can retrieve and review submitted feedback | ✅ | `getFeedback`, `listProjectFeedback`, `updateReviewStatus` |
| Existing role-based access restrictions enforced | ✅ | Owner-only for classification/status updates; member access for read/review |

---

## 8. Remaining Blockers

### 8.1 ML Service Authentication (Known Limitation)

**Blocker:** `addClassificationResults` is restricted to **project owner only** (line 271-275 in `citizen_feedback.ts`)

**Reason:** Trusted ML service authentication not yet implemented. The ML service (FastAPI) cannot currently call this mutation because there is no service-to-service authentication mechanism.

**Impact:** ML classification results cannot be written automatically by the ML service pipeline.

**Resolution Path (from DECISION_LOG.md and TASK15_6B_DATA_STRATEGY_REPORT.md):**
- Dev 1 must design ML service authentication (API key / service token via Convex HTTP Action)
- This is tracked in DECISION_LOG.md as a pending item for Prompt 8 (ML Service Integration)
- No code changes needed in this task — the restriction is intentional and documented

### 8.2 No Model Training (Intentional)

**Status:** ML models not trained/loaded — all inference endpoints return 503

**Reason:** Per Task 15.6A audit, zero labelled 5-category classification data exists. Licence discrepancies unresolved for Naamapadam, Dakshina, Bhasha-Abhijnaanam, WikiAnn.

**Impact:** Classification and extraction workflows cannot complete end-to-end.

**Resolution Path:** See TASK15_6B_DATA_STRATEGY_REPORT.md Section 8 — 8 prerequisites must be resolved before any training.

---

## 9. Files Changed

**No files were changed** — the implementation was already complete as part of Prompt 5 (Documents & Citizen Feedback), verified complete in DEVELOPMENT_PROGRESS.md.

---

## 10. Conclusion

The citizen feedback submission and lifecycle workflow backend is **fully implemented and tested**. All requirements from Task 15.6C.1 are satisfied:

- ✅ Citizens can submit feedback against projects
- ✅ Original text preserved exactly
- ✅ 5 language/script variants supported
- ✅ Correct ownership and timestamps
- ✅ Status transitions work correctly (4 independent statuses)
- ✅ Authorized users can retrieve and review feedback
- ✅ Role-based access control enforced (owner vs member)
- ✅ Archive preservation on deletion
- ✅ 36 citizen feedback tests pass
- ✅ 522 total convex tests pass

**No implementation work was required** — the task was to verify and document the existing complete implementation.

The only blocker for end-to-end ML integration is the ML service authentication design (owner-only restriction on `addClassificationResults`), which is a separate task (Prompt 8) and intentionally not addressed in this task per the strict restrictions.

---

**Report Generated:** 2026-12-01  
**Task:** 15.6C.1 — Feedback Data Strategy and Model Readiness: Citizen Feedback Backend Workflow  
**Status:** ✅ Complete — Implementation Verified