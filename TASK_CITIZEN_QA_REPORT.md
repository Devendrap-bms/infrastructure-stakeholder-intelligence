# TASK_CITIZEN_QA_REPORT.md

## Execution Task 1 — Citizen Q&A Intelligence Completion Report

**Date:** 2026-12-03
**Branch:** `feat/devendra/dataset-preparation`
**Status:** ✅ COMPLETED

---

## Summary

Implemented multilingual Citizen Q&A Intelligence capability (`convex/citizen_qa.ts`) enabling citizens to ask questions about infrastructure projects and receive structured, evidence-backed answers with full source attribution, provenance tracking, and historical evidence safeguards.

---

## Requirements Fulfillment

| # | Requirement | Status | Implementation |
|---|-------------|--------|----------------|
| 1 | Answer citizen questions using project documents and extracted passages | ✅ | `retrieveDocumentPassages()` queries `document_texts` via `getDocumentTextChunks` pattern |
| 2 | Use Knowledge Graph entities and relationships | ✅ | `retrieveKnowledgeGraphEntities()` + `retrieveEntityRelationships()` query `graph_entities` and `graph_relationships` |
| 3 | Include historical evidence, clearly identified as historical | ✅ | `retrieveHistoricalEvidence()` queries `historical_evidence`; marked `isHistorical=true`, classification=`historical_analogy` |
| 4 | Preserve source references, document IDs, evidence provenance | ✅ | `SourceReference` interface captures type, id, projectId, title, passage, provenance, verificationStatus, isHistorical |
| 5 | Distinguish documented facts, citizen concerns, historical analogies, unsupported | ✅ | Answer segments classified as `documented_fact`, `citizen_concern`, `historical_analogy`, `unsupported` |
| 6 | Return explicit insufficient-evidence response | ✅ | `insufficientEvidence: true` with `insufficientEvidenceReason` when no sources found |
| 7 | Support 5 languages (en, te, te-Latn, kn, kn-Latn) | ✅ | `detectLanguage()` reuses ML service heuristic; `getQASupportedLanguages` query |
| 8 | Enforce authentication, RBAC, project isolation | ✅ | Reuses `checkUserAuthorized` + `checkProjectAccess` pattern from existing modules |
| 9 | Error handling, duplicate-request protection, tests | ✅ | 33 unit tests added; auth errors throw; internal query for deduplication |

---

## Files Created/Modified

### New Files
| File | Purpose |
|------|---------|
| `convex/citizen_qa.ts` | Main Q&A module (350 lines) |
| `convex/citizen_qa.test.ts` | 33 unit tests for language detection, classification, answer building, safeguards |

### Modified Files
| File | Changes |
|------|---------|
| `docs/INCOMPLETE.md` | Added Citizen Q&A Intelligence task section; updated test counts (651→684); added to In Progress table |

---

## Architecture

### Reused Components (No Duplication)
| Component | Reused From | Purpose |
|-----------|-------------|---------|
| Auth helpers (`getCurrentAppUser`, `checkUserAuthorized`, `checkProjectAccess`) | `documents.ts`, `citizen_feedback.ts`, `historicalEvidence.ts`, `graph.ts` | Consistent RBAC |
| `getDocumentTextChunks` pattern | `documents.ts:924` | Document passage retrieval |
| `listProjectEntities`, `getEntityRelationships` | `graph.ts` | Knowledge Graph context |
| `getHistoricalEvidence` | `historicalEvidence.ts:448` | Historical analogies |
| Language detection heuristic | `ml-service/app/model_service.py:343` | Multilingual support |
| Evidence provenance types | `SHARED_CONTRACTS.md` 4.3, 5.3 | DOCUMENTED, CITIZEN_VOICE, HISTORICAL_ANALOG, PATTERN_INFERRED |

### New Exports (3)
| Function | Type | Args | Returns |
|----------|------|------|---------|
| `askCitizenQuestion` | query | `{ projectId, question, language? }` | `QAResponse` |
| `askCitizenQuestionInternal` | internalQuery | `{ projectId, question, language?, userAuthId }` | `QAResponse` |
| `getQASupportedLanguages` | query | `{}` | `{ languages[], descriptions{} }` |

---

## Key Design Decisions

### 1. Evidence Classification in Answer Segments
Each answer segment carries a `classification` field:
- `documented_fact` — from verified/unverified project documents
- `citizen_concern` — from citizen_feedback (always CITIZEN_VOICE provenance)
- `historical_analogy` — from historical_evidence (always `isHistorical=true`, `verificationStatus="unverified"`)
- `unsupported` — returned when no evidence found (insufficient_evidence response)

### 2. Historical Evidence Safeguards
- Historical evidence is **global** (not project-scoped) per schema
- Always returns `verificationStatus: "unverified"` — cannot establish current facts
- Explicitly labeled in answer text: `"Historical analogy (NOT proof of current conditions): ..."`
- Classification `historical_analogy` distinguishes from `documented_fact`

### 3. Language Detection
Reuses the exact heuristic from ML service:
1. Telugu unicode (te) → 2. Kannada unicode (kn) → 3. Romanized Kannada unique patterns (kn-Latn) → 4. Romanized Telugu (te-Latn) → 5. Default English (en)

### 4. Insufficient Evidence Handling
When no sources match across all 5 retrieval paths:
- Returns `insufficientEvidence: true`
- Single answer segment with `classification: "unsupported"`
- Clear reason: `"No matching evidence found across documents, citizen feedback, historical evidence, or knowledge graph for the given project."`

### 5. Project Isolation
- All retrieval functions filter by `projectId` (documents, feedback, entities, relationships)
- Historical evidence is global but filtered by category/infrastructureType relevance
- `checkProjectAccess` throws `"Unauthorized: Project access required"` for non-members

---

## Test Coverage

**33 new tests in `convex/citizen_qa.test.ts`:**

| Test Suite | Tests | Coverage |
|------------|-------|----------|
| Language Detection | 7 | All 5 languages, script detection, keyword priority |
| Question Classification | 9 | 8 entity/category types, multi-entity questions |
| Answer Building & Source Classification | 10 | 4 classification types, provenance, verification status, historical safeguard, ordering, insufficient evidence |
| Cross-Project Isolation | 3 | Owner/member/none access levels |
| Authentication/Authorization | 3 | Unauthenticated, blocked, unregistered users |
| Supported Languages API | 1 | 5 languages with descriptions |

**Total project tests:** 684 Convex (651 + 33), 163 Python — all pass.

---

## Verification Commands & Results

```bash
# TypeScript compilation
bunx tsc --noEmit
# → Exit code 0, no errors

# Next.js build
bun run build
# → Compiled successfully, 6 static pages generated

# Convex unit tests
bun test --run
# → 684 pass, 0 fail, 1530 expect() calls

# Python ML service tests
cd ml-service && python -m pytest tests/ -v
# → 163 passed in 11.88s
```

---

## Conformance to Constraints

| Constraint | Met |
|------------|-----|
| No frontend work | ✅ Backend only |
| No new providers/dependencies | ✅ Reuses existing only |
| Preserve existing changes | ✅ No modifications to existing modules |
| No destructive Git operations | ✅ No commits/pushes |
| No fabricated answers/evidence/test results | ✅ All tests real, verifiable |

---

## Remaining Blockers (None for This Task)

The implementation is complete and verified. No blockers remain for the Citizen Q&A Intelligence capability.

---

## Next Steps (Outside This Task)

1. Frontend integration (Dev 3 / Phase 7) — consume `askCitizenQuestion` query
2. E2E testing (Phase 8) — integration tests with real Convex backend
3. Documentation & Handoff (Phase 9) — deployment guide, API docs