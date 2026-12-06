# Task 15.6C.3 — ML Classification Pipeline Integration Report

**Date:** 2026-12-01
**Branch:** feat/devendra/dataset-preparation
**Status:** Complete — Integration implemented and tested

---

## Summary

Implemented the classification pipeline integration connecting the existing ML classification workflow to the authenticated Convex write-back endpoint (`/ml_service/classification-results`). The integration reuses existing implementations without duplicating functionality.

---

## Files Created / Modified

### New Files
- `ml-service/app/classification_integration.py` — Core integration module
- `ml-service/tests/test_classification_integration.py` — Focused tests (25 tests)

### Existing Files Reused
- `ml-service/app/convex_client.py` — `post_classification_results()` (Task 15.6C.2)
- `ml-service/app/model_service.py` — Classification inference interface
- `ml-service/app/schemas.py` — Pydantic schemas
- `convex/ml_service.ts` — Authenticated HTTP endpoint + internal mutation
- `convex/schema.ts` — `ml_classification_results` table + `citizen_feedback` table

---

## Integration Flow

```
Citizen Feedback (Convex)
        │
        ▼
┌────────────────────────────────────────────┐
│ submit_classification(feedback_id, text,   │
│                     language)              │
│  (classification_integration.py)           │
└────────────────────────────────────────────┘
        │
        ▼
┌────────────────────────────────────────────┐
│ 1. Check ML_SERVICE_API_KEY + CONVEX_URL   │
│ 2. Run classify(text, language)            │
│    → ModelNotReadyError → "model_not_ready"│
│    → Returns ClassificationResult          │
│ 3. Validate prediction (category, conf)    │
│ 4. post_classification_results()           │
│    → 401 → "authentication_error"          │
│    → 404 → "not_found"                     │
│    → 400 → "validation_error"              │
│    → network → "submission_error"          │
│    → 200 + duplicate → "duplicate"         │
│    → 200 + success → "success"             │
└────────────────────────────────────────────┘
        │
        ▼
Convex: ml_classification_results table
       citizen_feedback updated (category, confidence, entities, statuses)
```

---

## Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| **Separate inference from write-back** | `classify()` called independently from `post_classification_results()` |
| **No fake predictions** | `ModelNotReadyError` → returns `model_not_ready` status; feedback stays `pending` |
| **Preserve original text & language** | `feedback_id` + `text` + `language` passed through; Convex stores original |
| **Idempotency** | Handled by Convex mutation (checks `ml_classification_results` by `feedbackId`) |
| **No new dependencies** | Uses existing `httpx`, `pydantic`, `fastapi` |
| **Batch support** | `submit_batch_classification()` for multiple feedback items |

---

## Test Results

### Classification Integration Tests (`test_classification_integration.py`)

```
✓ 25 tests passed

Test Categories:
- Validation: 8 tests (category, confidence bounds, types)
- Entities dict building: 3 tests
- Model readiness check: 1 test
- submit_classification: 13 tests
  - model_not_ready handling
  - successful submission
  - duplicate handling
  - invalid prediction validation
  - 401 authentication error
  - 404 not found
  - 400 validation error
  - network error
  - unexpected inference error
  - missing config
  - entities omitted when None
- submit_batch_classification: 2 tests
  - processes all items
  - handles missing fields
```

### Convex Client Tests (`test_convex_client.py`)

```
✓ 7 tests passed
- Environment validation (missing API key, missing site URL)
- Request construction (URL, headers, payload)
- Entities omitted when None
- Trailing slash handling
- Error responses (401, 404, duplicate)
- No API key in error messages
```

### Schema Tests (`test_schemas.py`)

```
✓ 17 tests passed
- Language codes (en, te, te-Latn, kn, kn-Latn)
- Request validation (length, batch size, empty text)
- All 5 supported languages accepted
```

### Convex ML Service Tests (`ml_service.test.ts`)

```
✓ 35 tests passed
- Authentication (missing header, malformed, invalid key, missing env)
- Payload validation (feedbackId, category enum, confidence range, entities)
- Unknown field rejection
- Idempotency (duplicate detection, update on different results)
- Feedback validation (not found, wrong table)
- Status updates (classificationStatus, entitiesStatus, processingStatus)
```

---

## What Remains Blocked by Absence of Trained Models

### Blocked: Actual Classification Inference

| Component | Status | Blocker |
|-----------|--------|---------|
| `model_service.classify()` | **Returns `ModelNotReadyError`** | No trained classification model |
| `ModelStatus.CLASSIFICATION_MODEL` | `False` | Model not trained/loaded |
| `POST /classify` endpoint | Returns 503 | Model not ready |
| `POST /analyze` endpoint | Returns 503 | Requires all 3 models |
| End-to-end classification flow | **Integration works, but returns `model_not_ready`** | Needs trained model |

### What Works Without Models

| Component | Status |
|-----------|--------|
| Configuration validation | ✅ Works |
| Classification result validation | ✅ Works |
| Convex write-back (auth, payload, idempotency) | ✅ Works |
| Error handling (auth, network, 404, 400, duplicate) | ✅ Works |
| Batch submission | ✅ Works |
| Status contracts preserved (pending → completed) | ✅ Works |
| Model readiness check (`check_model_readiness()`) | ✅ Works |

---

## Model Training Requirements (Future Work)

Per `docs/IMPLEMENTATION_ROADMAP.md` and `model_service.py`:

1. **Classification model** — Requires BBMP/GHMC data labeling (TODO)
2. **Language detection (LID)** — Requires Bhasha-Abhijnaanam trained model
3. **Entity extraction (NER)** — Requires Naamapadam + custom PROJECT annotation
4. **Transliteration** — Requires Dakshina data

**All three models (mBERT + XLM-R) must be loaded** for `analyze` endpoint to work.

---

## Verification Checklist

- [x] Inspected existing ML service endpoints and classification pipeline
- [x] Inspected Convex client and classification results endpoint
- [x] Connected model predictions to `convex_client.post_classification_results()`
- [x] Preserved original feedback text and language/script metadata
- [x] Validated predictions before submission
- [x] Handled authentication failures, network errors, duplicate submissions
- [x] Model unavailable → feedback stays unclassified/pending
- [x] No fake predictions generated
- [x] Model inference kept separate from Convex write-back
- [x] Added focused Python tests for integration and failure cases (25 tests)
- [x] All tests pass (52 Python + 35 TypeScript)
- [x] No new dependencies added
- [x] No frontend changes
- [x] No unrelated refactoring
- [x] PAIMANA files and existing uncommitted work preserved
- [x] No Git commits, pushes, merges, resets or stashes

---

## Next Steps

1. **Train classification model** on labeled BBMP/GHMC data
2. **Train LID model** on Bhasha-Abhijnaanam data
3. **Train NER model** on Naamapadam + PROJECT annotations
4. **Set `ModelStatus.CLASSIFICATION_MODEL = True`** when model loads
5. **Deploy models** to ML service
6. **End-to-end test** with real predictions