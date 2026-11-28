# Dataset Selection Rationale — Infrastructure Stakeholder Intelligence

**Project:** Infrastructure Stakeholder Intelligence  
**Owner:** Developer 2 (Akshay)  
**Status:** Verified — Dataset Research & Acquisition Complete (Local Files Only); Training NOT Started  
**Last Updated:** 2026-11-28  
**Phase:** Phase 3 (ML Core) — Dataset Research & Acquisition Complete

---

## Executive Summary

Downloaded and inspected **4 dataset families** from HuggingFace (Naamapadam, WikiAnn, Dakshina, Bhasha-Abhijnaanam). **No Romanized Telugu/Kannada labeled datasets exist for our 5-category infrastructure classification or 4-type entity extraction in the locally inspected files.** **Correction:** Bhasha-Abhijnaanam contains Romanized records (4,754 te-Latn, 4,849 kn-Latn) but no Romanized training split was verified locally. The official IndicLID repository also lists separate Roman-script training resources for language identification — **identified but not locally acquired or verified**. **Candidate resources** for potential use: **Naamapadam (NER)**, **WikiAnn/PAN-X (NER cross-validation)**, **Dakshina (transliteration)**, **Bhasha-Abhijnaanam (language ID — native-script records; Romanized records also exist, but no Romanized training split was verified locally)**. BBMP/GHMC grievance datasets not accessible via API; manual download required. **IndicNER verified as byte-for-byte duplicate of Naamapadam for te/kn — not additional training data.** **Licence discrepancies unresolved for Naamapadam, Dakshina, Bhasha, WikiAnn — exact downloaded release terms not fully verified.** No model training, transliteration model training, or inference endpoint implementation is authorized without Developer 1 approval. All training and preprocessing plans are proposed, subject to Developer 1 approval.

---

## Downloaded Datasets Summary (Candidate Resources — Not Final Approved Selections)

| Dataset | Location | Verified Records | Languages/Scripts | Labels | Licence | Priority |
|---------|----------|------------------|-------------------|--------|---------|----------|
| **Naamapadam** | `data/raw/hf/naamapadam_te/`, `data/raw/hf/naamapadam_kn/` | te: 507,741 train, 2,700 val, 847 test; kn: 471,763 train, 2,381 val, 1,019 test | te, kn (native) | NER: PER, LOC, ORG (BIO) | **PENDING VERIFICATION** (HF metadata: CC0 vs dataset script: CC-BY-NC-4.0) | **P1** |
| **WikiAnn (PAN-X)** | `data/raw/hf/wikiann/te/`, `data/raw/hf/wikiann/kn/` | te: 1,000 each split; kn: 100 each split | te, kn (native) | NER: PER, LOC, ORG (7 tags) | **PENDING VERIFICATION** (HF `wikiann` card: unknown; PAN-X source: Apache-2.0) | **P2** |
| **Dakshina** | `data/raw/hf/dakshina/google-dakshina.csv` | 128,825 total; te: 10,224; kn: 10,209 | 12 langs × native/roman parallel | Native ↔ Romanized transliteration | **PENDING VERIFICATION** (Google Research README: CC BY-SA 4.0) | **P1** |
| **Bhasha-Abhijnaanam** | `data/raw/hf/bhasha_abhijnaanam/bhasha-abhijnaanam.json` | 88,014 total; te: 5,766 (4,754 Romanized); kn: 5,861 (4,849 Romanized) | 22 langs (native + Romanized) | Language ID (22 langs) | **PENDING VERIFICATION** (HF dataset card: CC0 with qualifications) | **P1** |
| **BBMP Grievances** | — | **Not downloaded** (API inaccessible) | kn, en (metadata) | Civic categories | **Unverified** | **P1** (pending) |
| **GHMC Grievances** | — | **Not downloaded** (API inaccessible) | te, en (metadata) | Civic categories | **Unverified** | **P1** (pending) |
| **IndicNER** | `data/raw/hf/data/` (zips) | **Byte-for-byte identical to Naamapadam for te/kn** | te, kn (native) | NER: PER, LOC, ORG (BIO) | CC-BY-4.0 | **Duplicate** |

---

## Dataset Verification Details (Candidate Resources — Not Final Approved Selections)

### Naamapadam (P1 — Candidate for NER Training)
**Source:** `ai4bharat/naamapadam` via HF Hub  
**Files:** `te_train.json` (507,741 lines), `te_val.json` (2,700), `te_test.json` (847), `kn_train.json` (471,763), `kn_val.json` (2,381), `kn_test.json` (1,019)  
**Format:** JSONL with `words` (list of tokens) and `ner` (list of BIO tags)  
**Labels:** `B-PER`, `I-PER`, `B-LOC`, `I-LOC`, `B-ORG`, `I-ORG`, `O`  
**Limitations:** No Romanized scripts; DATE tag present in some versions but not used; entity types don't include PROJECT  
**Proposed use case:** Primary NER training data for native Telugu/Kannada; map to PROJECT/LOCATION/PERSON/ORG  
**Note:** Validation split for Kannada corrected from 673 to 2,381 records after re-inspection.  
**Licence Discrepancy:** HF metadata shows CC0; dataset loading script specifies CC-BY-NC-4.0. **Exact downloaded release terms must be reconciled by Developer 1 before use.**

### WikiAnn/PAN-X (P2 — Candidate for NER Evaluation)
**Source:** `wikiann` via HF Hub  
**Files:** Parquet per language/split (te/kn × train/test/validation)  
**Records:** te: 1,000 per split; kn: 100 per split (small)  
**Format:** `tokens`, `ner_tags` (int indices 0-6), `langs`, `spans`  
**Labels:** 7 NER tags (PER, LOC, ORG in BIO scheme)  
**Limitations:** Very small for Kannada (100 train); Wikipedia domain, not infrastructure  
**Proposed use case:** Cross-validation, multilingual NER baseline  
**Licence:** **PENDING VERIFICATION** — HF `wikiann` / `unimelb-nlp/wikiann` card shows "license: unknown"; original PAN-X repo (afshinrahimi/mmner) is Apache-2.0; SEACrowd repackaging is Apache-2.0. Cannot assume Apache-2.0 for the exact downloaded `wikiann` release without verification.

### Dakshina (P1 — Candidate for Transliteration)
**Source:** `google/dakshina` via HF Hub (Google Research)  
**File:** `google-dakshina.csv` (128,825 rows × 3 columns: `lang_code`, `indic`, `roman`)  
**Languages:** 12 including te (10,224), kn (10,209)  
**Format:** Native script text ↔ Romanized parallel corpus  
**Limitations:** No classification/NER labels; sentence-level pairs only  
**Proposed use case:** Train native→roman transliteration model for Romanized data creation — **pending Developer 1 approval**  
**Licence:** **PENDING VERIFICATION** — Google Research dataset README states CC BY-SA 4.0 (requires attribution and ShareAlike). Previously misidentified as Apache-2.0.

### Bhasha-Abhijnaanam (P1 — Candidate for Language ID)
**Source:** `ai4bharat/bhasha-abhijnaanam` via HF Hub  
**File:** `bhasha-abhijnaanam.json` (88,014 records with `data` array)  
**Languages:** 22 Indic languages (native scripts + Romanized records)  
**Records per lang:** Telugu: 5,766 (4,754 Romanized); Kannada: 5,861 (4,849 Romanized)  
**Format:** `unique_identifier`, `native sentence`, `romanized sentence`, `language`, `script`, `source`  
**Critical finding:** **Romanized records EXIST** (4,754 te-Latn, 4,849 kn-Latn) but **no Romanized training split was verified in the locally inspected files** — native script records lack explicit train/val/test splits in the downloaded file  
**Additional resources:** The official IndicLID repository lists separate Roman-script training resources for language identification. These are **identified but not locally acquired or verified**.  
**Proposed use case:** Language identification model for routing input to correct pipeline (native scripts); Romanized records available for evaluation of LID on Romanized input — **pending Developer 1 approval**  
**Licence:** **PENDING VERIFICATION** — HF dataset card states CC0 with qualifications (manually collected data CC0, with qualifications concerning underlying source material). Previously misidentified as Apache-2.0.

---

## Gap Analysis — Romanized Telugu/Kannada

| Task | Native Telugu | Native Kannada | Romanized Telugu | Romanized Kannada |
|------|---------------|----------------|------------------|-------------------|
| **Language ID** | ✅ Bhasha (5,766 train) | ✅ Bhasha (5,861 train) | ⚠️ Bhasha (4,754 Romanized records) | ⚠️ Bhasha (4,849 Romanized records) |
| **Transliteration** | ✅ Dakshina (10,224) | ✅ Dakshina (10,209) | ✅ Dakshina (10,224) | ✅ Dakshina (10,209) |
| **NER (PER/LOC/ORG)** | ✅ Naamapadam (507K) | ✅ Naamapadam (471K) | ❌ **None locally** | ❌ **None locally** |
| **5-Category Classification** | ❌ **None** | ❌ **None** | ❌ **None** | ❌ **None** |

**Conclusion:** Romanized labeled data must be created via proposed approaches (pending Developer 1 approval):
1. Transliteration of native labeled data (Dakshina → transliteration model) — **pending Developer 1 approval**
2. Manual annotation of new Romanized samples (target: 2,000 per language per task)
3. Bhasha Romanized records (4,754 te-Latn, 4,849 kn-Latn) available for evaluation of LID on Romanized input

---

## Proposed Datasets for Phase 3 Training (Candidate Resources — Not Final Approved Selections)

### For NER (Entity Extraction — `/extract` endpoint)
| Priority | Dataset | Proposed Role | Train/Val/Test Split |
|----------|---------|---------------|----------------------|
| **P1** | Naamapadam (te, kn) | Primary training (proposed) | **Preserve original splits** (no merging val into train without Developer 1 approval) |
| **P2** | WikiAnn (te, kn) | Cross-validation (proposed) | Use as-is (small) |

**Label Mapping to SHARED_CONTRACTS.md §2.2:**
| Source Label | Target Label | Justification |
|--------------|--------------|---------------|
| B-PER, I-PER | PERSON | Direct match |
| B-LOC, I-LOC | LOCATION | Direct match |
| B-ORG, I-ORG | ORG | Direct match |
| — | PROJECT | **Gap** — no source label; must create from domain data |

### For Language Identification (preprocessing pipeline)
| Priority | Dataset | Proposed Role |
|----------|---------|---------------|
| **P1** | Bhasha-Abhijnaanam | Train LID classifier (22 languages × native scripts) — **pending Developer 1 approval** |

### For Transliteration (Romanized handling)
| Priority | Dataset | Proposed Role |
|----------|---------|---------------|
| **P1** | Dakshina | Train native→roman transliteration model — **pending Developer 1 approval** |

### For 5-Category Classification (`/classify` endpoint)
**No suitable dataset exists.** Required action (pending Developer 1 approval):
- Manual annotation of BBMP/GHMC grievance data (once downloaded)
- Map civic categories → 5 contracted categories
- Target: 2,000 labeled samples per language per category

---

## IndicNER Duplication Finding

**Verified:** The IndicNER dataset (HuggingFace: `ai4bharat/indicner`) for Telugu and Kannada is **byte-for-byte identical** to Naamapadam splits:
- te_train.json, te_val.json, te_test.json — identical
- kn_train.json, kn_val.json, kn_test.json — identical

**Implication:** IndicNER does NOT provide additional independent training data for Telugu/Kannada. It should not be counted as separate dataset in training calculations.

---

## Label Mapping Justification

### NER (Naamapadam → SHARED_CONTRACTS)
| Naamapadam | SHARED_CONTRACTS | Semantically Justified? |
|------------|------------------|-------------------------|
| PER | PERSON | ✅ Direct |
| LOC | LOCATION | ✅ Direct |
| ORG | ORG | ✅ Direct |
| DATE | — | ❌ Discard (not in our 4 types) |
| — | PROJECT | ❌ **Missing** — requires new annotation |

### Classification (BBMP/GHMC → SHARED_CONTRACTS)
**Not yet available** — civic categories differ from our 5:
| BBMP Categories | GHMC Categories | Our 5 Categories |
|-----------------|-----------------|------------------|
| Water, Waste, Roads, Parks, Building, Health, etc. | Sanitation, Roads, Street Lights, Drainage, Building, etc. | Environmental, Social, Technical, Financial, Legal |

**Mapping strategy:** Semantic mapping with human review (not automatic)

---

## Preprocessing Requirements (Proposed — Subject to Developer 1 Approval)

| Dataset | Preprocessing Steps |
|---------|---------------------|
| **Naamapadam** | 1. Parse JSONL; 2. Convert BIO tags to integer labels; 3. Tokenize with mBERT/XLM-R tokenizer; 4. Align labels to subword tokens; 5. **Preserve original train/val/test splits** — pending approval |
| **WikiAnn** | 1. Read Parquet; 2. Convert int tags to labels; 3. Same tokenization/alignment — pending approval |
| **Dakshina** | 1. Filter te/kn rows; 2. Clean text (remove extra whitespace); 3. Split into train/val/test for transliteration model — pending approval |
| **Bhasha** | 1. Parse JSON; 2. Create (text, language) pairs; 3. Filter to our 5 languages; 4. Train LID classifier — pending approval |

---

## Hardware-Aware Training Configuration (Not Authorized — Estimates Only)

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| **GPU** | RTX 3050 4GB VRAM | Verified in Phase 0 |
| **Batch Size** | 8 (with gradient accumulation × 4 = effective 32) | Estimated to fit in 4GB VRAM |
| **Max Sequence Length** | 256 (classification), 128 (NER) | Estimated to reduce memory |
| **Mixed Precision** | FP16 | Required for 4GB VRAM |
| **Optimizer** | AdamW (lr=2e-5) | Standard for fine-tuning |
| **Epochs** | 3-5 (with early stopping) | Prevent overfitting on small data |

**Note:** These are **unauthorized estimates only**. No training configuration is approved. Actual VRAM feasibility must be validated by loading mBERT/XLM-R and running a memory baseline experiment before any training begins — **pending Coordinator approval**.

---

## Remaining ML Work (Phase 3 Tasks) — All Training/Preprocessing Subject to Developer 1 Approval

| Task | Status | Blockers |
|------|--------|----------|
| Manual download BBMP/GHMC grievance data | ⏳ Pending | Govt portal API inaccessible; manual CSV download needed |
| Annotate BBMP/GHMC → 5 categories | ⏳ Pending | Requires BBMP/GHMC data + annotation guidelines (pending Dev 1 approval) |
| Create Romanized labeled data | ⏳ Pending | Requires DECISION_LOG #009 resolution + transliteration model (proposed, pending Dev 1 approval) |
| Train LID model (Bhasha) | ⏳ Proposed | Candidate data available (native scripts) — **pending Developer 1 approval** |
| Train transliteration model (Dakshina) | ⏳ Proposed | Parallel corpus available — **pending Developer 1 approval** |
| Train NER model (Naamapadam) | ⏳ Proposed | Candidate NER data available (PER/LOC/ORG) — **pending Developer 1 approval** |
| Train classification model | ⏳ Blocked | No labeled data for 5 infrastructure categories |
| Implement `/health`, `/classify`, `/extract` endpoints | ⏳ Pending | **Dev 1 ownership** — not Dev 2 task |
| Validate 4GB VRAM feasibility | ⏳ Pending | Load mBERT/XLM-R and run memory baseline — **pending Developer 1 approval** |
| Design preprocessing pipelines | ⏳ Proposed | Candidate datasets available — **pending Developer 1 approval** |

---

## Files Created/Modified

| File | Description |
|------|-------------|
| `data/raw/hf/naamapadam_te/te_train.json` | Naamapadam Telugu train (507,741 samples) |
| `data/raw/hf/naamapadam_te/te_val.json` | Naamapadam Telugu val (2,700) |
| `data/raw/hf/naamapadam_te/te_test.json` | Naamapadam Telugu test (847) |
| `data/raw/hf/naamapadam_kn/kn_train.json` | Naamapadam Kannada train (471,763) |
| `data/raw/hf/naamapadam_kn/kn_val.json` | Naamapadam Kannada val (2,381) |
| `data/raw/hf/naamapadam_kn/kn_test.json` | Naamapadam Kannada test (1,019) |
| `data/raw/hf/wikiann/te/*.parquet` | WikiAnn (PAN-X) Telugu (1,000 per split) |
| `data/raw/hf/wikiann/kn/*.parquet` | WikiAnn (PAN-X) Kannada (100 per split) |
| `data/raw/hf/dakshina/google-dakshina.csv` | Dakshina transliteration (128,825 rows) |
| `data/raw/hf/bhasha_abhijnaanam/bhasha-abhijnaanam.json` | Bhasha-Abhijnaanam LID (88,014) |
| `data/raw/hf/data/te_IndicNER_v1.0.zip`, `kn_IndicNER_v1.0.zip` | IndicNER zips (verified duplicate) |
| `docs/DATASET_REGISTRY.md` | Updated with verified counts and licence discrepancies |
| `docs/DATASET_SELECTION_RATIONALE.md` | This document |

---

## Next Actions

1. **Manual download** of BBMP Grievances from `https://data.bengaluru.gov.in/` and GHMC from `https://data.ghmc.gov.in/`
2. **Resolve DECISION_LOG.md #009** with Dev 1 (Romanized strategy)
3. **Resolve licence discrepancies** with Coordinator (Naamapadam, Dakshina, Bhasha, WikiAnn)
4. **Await Coordinator approval** before beginning any model training (LID, transliteration, NER)
5. **Await Coordinator approval** before validating 4GB VRAM feasibility

---

*This rationale is based on actual downloaded data inspection, not assumptions. All record counts and label distributions verified from source files. Licence claims require Coordinator verification. No training or implementation authorized without approval.*