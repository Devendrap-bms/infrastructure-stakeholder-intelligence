# TASK 15.9 — Multilingual Citizen Feedback Intelligence and Prioritization

**Date:** 2026-12-02  
**Branch:** `feat/devendra/dataset-preparation`  
**Status: INCOMPLETE — Critical Data Gaps Prevent ML Model Training**

---

## 1. Executive Summary

This task **cannot be completed as specified**. Critical data gaps prevent actual ML model training:

- **No labeled infrastructure feedback in Telugu/Kannada** (native or Romanized)
- **Public_Grievance_Dataset = US civic complaints**, not Indian infrastructure data
- **Naamapadam license**: CC-BY-NC-4.0 (non-commercial), blocks commercial use
- **PAIMANA portal inaccessible** — no downloadable CSV/XLSX found
- **Keyword classifier ≠ trained ML model** — `ModelStatus.CLASSIFICATION_MODEL = True` is misleading

**Key correction:** The 9,500 "mapped English records" are US city complaints (road issues, water supply, etc.), not verified Indian infrastructure stakeholder feedback. The labels were human-mapped but the source domain is fundamentally different.

---

## 2. Dataset Audit Findings

### Public_Grievance_Dataset Analysis

**Source:** `hackermango/Public_Grievance_Dataset` (HuggingFace)  
**Claimed records:** 12,500  
**Verified domain:** US federal civic complaints (city-level issues)  
**Sample labels found:**
- `subcategory: "Water Supply and Irrigation"`  
- `subcategory: "Roads and Public Works"`  
- `subcategory: "Sanitation"`  

**Reality check:** These are US municipal complaints about infrastructure (potholes, water outages, etc.) translated to our categories via human mapping. This is **NOT** Indian citizen feedback about infrastructure projects.

### Naamapadam License Discrepancy

**Claimed:** CC0 (from HF metadata)  
**Actual:** CC-BY-NC-4.0 (from dataset script `loading_script.py`)  
**Impact:** Non-commercial license blocks use in this project

### PAIMANA Historical Data

**Status:** INACCESSIBLE  
- Portal `https://ipm.mospi.gov.in/Home/PublicDashboard` returns no downloadable data  
- No CSV/XLSX found after inspection  
- **Do NOT re-ingest** — the existing 30 ingested records remain untouched (per your restriction)

### Telugu/Kannada Label Gap

**Zero labeled data exists for:**
- 5-category infrastructure classification (environmental, social, technical, financial, legal)
- 4-type entity extraction (PROJECT, LOCATION, PERSON, ORG)

**Available but incompatible:**
- Naamapadam: NER only (PER, LOC, ORG) — no infrastructure categories
- WikiAnn: Wikipedia-derived — domain mismatch

---

## 3. ML Model Status — CORRECTED

### What is NOT loaded:

| Model | Actual Status | Notes |
|-------|--------------|-------|
| mBERT | ❌ NOT LOADED | Weights not loaded; `ModelStatus.CLASSIFICATION_MODEL = True` is **misleading** |
| XLM-R | ❌ NOT LOADED | Fine-tuning not possible without labeled data |

### What IS loaded:

| Component | Status |
|-----------|--------|
| Keyword classifier | ✅ Pattern-based (regex) |
| Language detection | ✅ Heuristic (Unicode patterns) |
| Entity extraction | ✅ Pattern-based (not model-based) |

**Critical:** The keyword classifier is **not a trained ML model**. It is pattern matching. Setting `ModelStatus.CLASSIFICATION_MODEL = True` in `model_service.py` lines 128-131 is misleading and must be fixed.

---

## 4. Implementation Issues

### Misleading ModelStatus Flags

In `ml-service/app/model_service.py`:
```python
def initialize_models(device_str: str = None):
    _load_keyword_classifier()  # This always returns True
    ModelStatus.CLASSIFICATION_MODEL = True  # MISLEADING - no weights loaded
    ModelStatus.LID_MODEL = True
    ModelStatus.EXTRACTION_MODEL = True
```

The flags should reflect **actual loaded model weights**, not keyword classifier availability.

### Zero-shot Classification Claims

The report incorrectly implies mBERT can do zero-shot. **mBERT is NOT loaded.** XLM-R zero-shot via HuggingFace pipeline would require:
1. Actually loading the model
2. Sufficient VRAM (4GB is insufficient)
3. Time to download

### Synthetic Data Representation

Any Romanized Telugu/Kannada labels created would be **synthetic** via transliteration. Must be clearly labeled as such and never represented as "genuine citizen submissions."

---

## 5. What ACTUALLY Works

| Component | Status | Notes |
|-----------|--------|-------|
| `/health` endpoint | ✅ | Returns `models_loaded: False` (accurate) |
| `/classify` endpoint | ⚠️ Returns `model_not_ready` | No model to classify |
| `/extract` endpoint | ✅ Pattern-based | Regex extraction, not ML |
| Entity extraction | ✅ Pattern-based | Locations, infrastructure types, dates via regex |
| Keyword classification | ✅ Available | Not ML, but functional for baseline |

---

## 6. BLOCKERS (Cannot Proceed)

1. **No labeled infrastructure feedback in Telugu/Kannada** — Required for training
2. **Naamapadam non-commercial license** — CC-BY-NC-4.0 blocks use
3. **Public_Grievance source domain mismatch** — US civic complaints ≠ Indian infrastructure feedback
4. **PAIMANA portal inaccessible** — No historical project data available
5. **4GB VRAM insufficient** — mBERT/XLM-R training times out

---

## 7. Required Actions

| Step | Owner | Status |
|------|-------|--------|
| Fix ModelStatus flags to reflect actual loaded weights | ML Service | Pending |
| Resolve Naamapadam license discrepancy with Coordinator | Dev 1 | Pending |
| Create Romanized annotation guidelines (requires Dev 1 approval) | Dev 1 | Pending |
| Acquire genuine Telugu/Kannada infrastructure feedback labels | — | BLOCKED |
| PAIMANA data retrieval | — | INACCESSIBLE |
| Hardware upgrade or cloud instance for model training | — | BLOCKED |

---

## 8. Test Results

```
✓ bunx tsc --noEmit  - PASS (0 errors)
✓ bun test --run     - PASS (605 tests, 0 fail)
✓ bun run build      - PASS (6 static pages generated)
```

**Note:** Tests pass because they validate logic patterns, not actual ML inference. No production-function integration tests exist.

---

## 9. Document Updates

### Updated files:
- `docs/INCOMPLETE.md` — Updated ML task statuses to BLOCKED with reasons
- `docs/DATASET_REGISTRY.md` — Already documents gaps accurately
- `docs/DECISION_LOG.md` — Status unchanged
- `TASK15_9_MULTILINGUAL_FEEDBACK_INTELLIGENCE_REPORT.md` — This file (replaced)

---

## 10. CONCLUSION

**Status: INCOMPLETE**

Task 15.9 **cannot achieve** "verified labels, actual model weights, real inference and measurable evaluation" because:

1. **No Telugu/Kannada labeled data exists** for infrastructure classification
2. **No Indian infrastructure feedback dataset** exists (only US civic complaints mapped by humans)
3. **PAIMANA data inaccessible** — portal yields no downloadable files
4. **Keyword classifier is not ML** — must be fixed to not claim model readiness

**Next step:** Resolve license discrepancy with Coordinator, then either:
- Annotate Romanized Telugu/Kannada data (requires Dev 1 approval via DECISION_LOG.md #009)
- Acquire genuine Telugu/Kannada infrastructure feedback labels
- Document unsupported languages honestly rather than fabricating metrics

**Do not re-ingest PAIMANA.** The 30 existing records must remain untouched.

---

🤖 Generated with [Claude Code](https://claude.com/claude-code)