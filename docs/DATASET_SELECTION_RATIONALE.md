# Dataset Selection Rationale — Infrastructure Stakeholder Intelligence

**Project:** Infrastructure Stakeholder Intelligence
**Owner:** Devendra (Coordinator)
**Status:** Research Complete — Dataset Acquisition Pending Verification
**Last Updated:** 2026-11-29
**Phase:** Phase 3 (ML Core) — Research Complete, Verification Pending

---

## Project Scope

This document describes the dataset landscape for the project's two combined ideas:

### Track A — Infrastructure Knowledge and Risk Evidence (Idea 1)

Infrastructure/project risk validation using:
- Civil and infrastructure engineering knowledge
- Manufacturing-related knowledge
- Software and technology-related knowledge
- Applicable rules, regulations and standards
- Historical evidence, risks, impacts and mitigation measures

**Track A data sources** connect through the shared Infrastructure Knowledge Graph and evidence layer.

### Track B — Multilingual Citizen Feedback (Idea 2)

Citizen feedback analysis for:
- English, native Telugu, Romanized Telugu, native Kannada, Romanized Kannada
- Language identification, 5-category concern classification, entity extraction
- Connectivity to infrastructure projects and knowledge
- Evidence-grounded question answering

**Track B data sources** connect through the shared Infrastructure Knowledge Graph and evidence layer.

---

## Executive Summary

Downloaded and inspected **4 dataset families** from HuggingFace (Naamapadam, WikiAnn, Dakshina, Bhasha-Abhijnaanam). These represent **candidate resources** for potential use, not approved datasets.

**No dataset is approved for model training yet.** All licence discrepancies must be resolved by the Coordinator before any training begins.

Key findings:
- **Naamapadam:** Contains NER-labelled records (PER, LOC, ORG) for native Telugu/Kannada only; no Romanized scripts; CC0 vs CC-BY-NC-4.0 licence discrepancy.
- **WikiAnn:** Very small for Kannada (100 train); licence unknown on exact downloaded release.
- **Dakshina:** Parallel native↔Romanized corpus; CC BY-SA 4.0 obligations must be verified.
- **Bhasha-Abhijnaanam:** Language identification records with qualifications on underlying source rights; Romanized records exist but not verified as training-suited.

**CRITICAL:** No genuine five-category infrastructure-feedback classification dataset has been established. Synthetic data is only for development/testing and is never genuine citizen or historical evidence.

---

## DLicensed Datasets Summary (Candidate Resources — Not Approved for Training)

| Dataset | Location | Verified Records | Languages/Scripts | Labels | Licence | Priority |
|---------|----------|------------------|-------------------|--------|---------|----------|
| **Naamapadam** | `data/raw/hf/naamapadam_te/`, `data/raw/hf/naamapadam_kn/` | te: 507,741 train, 2,700 val, 847 test; kn: 471,763 train, 2,381 val, 1,019 test | te, kn (native) | NER: PER, LOC, ORG (BIO) | **PENDING VERIFICATION** (HF metadata: CC0 vs dataset script: CC-BY-NC-4.0) | **P1** |
| **WikiAnn (PAN-X)** | `data/raw/hf/wikiann/te/`, `data/raw/hf/wikiann/kn/` | te: 1,000 each split; kn: 100 each split | te, kn (native) | NER: PER, LOC, ORG (7 tags) | **PENDING VERIFICATION** (HF `wikiann` card: unknown; PAN-X source: Apache-2.0) | **P2** |
| **Dakshina** | `data/raw/hf/dakshina/google-dakshina.csv` | 128,825 total; te: 10,224; kn: 10,209 | 12 langs × native/roman parallel | Native ↔ Romanized transliteration | **PENDING VERIFICATION** (Google Research README: CC BY-SA 4.0) | **P1** |
| **Bhasha-Abhijnaanam** | `data/raw/hf/bhasha_abhijnaanam/bhasha-abhijnaanam.json` | 88,014 total; te: 5,766 (4,754 Romanized); kn: 5,861 (4,849 Romanized) | 22 langs (native + Romanized) | Language ID (22 langs) | **PENDING VERIFICATION** (HF dataset card: CC0 with qualifications) | **P1** |
| **BBMP Grievances** | — | **Not downloaded** (API inaccessible) | kn, en (metadata) | Civic categories | **Unverified** | **P1** (pending) |
| **GHMC Grievances** | — | **Not downloaded** (API inaccessible) | te, en (metadata) | Civic categories | **Unverified** | **P1** (pending) |
| **IndicNER** | `data/raw/hf/data/` (zips) | **Byte-for-byte identical to Naamapadam for te/kn** | te, kn (native) | NER: PER, LOC, ORG (BIO) | CC-BY-4.0 | **Duplicate** |
| **IndicLID Training Archives** | **Identified but not locally acquired** | — | Multiple | Language ID | **PENDING VERIFICATION** | Candidate |

---

## Dataset Verification Details (Candidate Resources — Not Approved for Training)

### Naamapadam (P1 — Candidate for NER Training)
**Source:** `ai4bharat/naamapadam` via HF Hub
**Files:** `te_train.json` (507,741 lines), `te_val.json` (2,700), `te_test.json` (847), `kn_train.json` (471,763), `kn_val.json` (2,381), `kn_test.json` (1,019)
**Format:** JSONL with `words` (list of tokens) and `ner` (list of BIO tags)
**Labels:** `B-PER`, `I-PER`, `B-LOC`, `I-LOC`, `B-ORG`, `I-ORG`, `O`
**Limitations:** No Romanized scripts; DATE tag present in some versions but not used; entity types don't include PROJECT
**Proposed use case:** Primary NER training data for native Telugu/Kannada; map to PROJECT/LOCATION/PERSON/ORG
**Note:** Validation split for Kannada corrected from 673 to 2,381 records after re-inspection.

**Licence Preservation:** Naamapadam has a **CC0 versus CC-BY-NC-4.0 discrepancy** between HF metadata and dataset loading script. This blocker must be resolved before any use.

### WikiAnn/PAN-X (P2 — Candidate for NER Evaluation)
**Source:** `wikiann` via HF Hub
**Files:** Parquet per language/split (te/kn × train/test/validation)
**Records:** te: 1,000 per split; kn: 100 per split (small)
**Format:** `tokens`, `ner_tags` (int indices 0-6), `langs`, `spans`
**Labels:** 7 NER tags (PER, LOC, ORG in BIO scheme)
**Limitations:** Very small for Kannada (100 train); Wikipedia domain, not infrastructure

**Licence Preservation:** **WikiAnn exact release licence unknown** on HF card. Original PAN-X repo is Apache-2.0, but cannot assume this for the downloaded `wikiann` release without verification.

### Dakshina (P1 — Candidate for Transliteration)
**Source:** `google/dakshina` via HF Hub (Google Research)
**File:** `google-dakshina.csv` (128,825 rows × 3 columns: `lang_code`, `indic`, `roman`)
**Languages:** 12 including te (10,224), kn (10,209)
**Format:** Native script text ↔ Romanized parallel corpus
**Limitations:** No classification/NER labels; sentence-level pairs only

**Licence Preservation:** **CC BY-SA 4.0 obligations must be verified** — requires attribution and ShareAlike conditions. Previously misidentified as Apache-2.0.

### Bhasha-Abhijnaanam (P1 — Candidate for Language ID)
**Source:** `ai4bharat/bhasha-abhijnaanam` via HF Hub
**File:** `bhasha-abhijnaanam.json` (88,014 records with `data` array)
**Languages:** 22 Indic languages (native scripts + Romanized records)
**Records per lang:** Telugu: 5,766 (4,754 Romanized); Kannada: 5,861 (4,849 Romanized)
**Format:** `unique_identifier`, `native sentence`, `romanized sentence`, `language`, `script`, `source`

**Critical finding:** **Romanized records EXIST** (4,754 te-Latn, 4,849 kn-Latn) but **not verified as training-suited**.

**Additional resources:** The official IndicLID repository lists separate Roman-script training resources for language identification. These are **identified but not locally acquired or verified**.

**Licence Preservation:** HF dataset card states **CC0 with qualifications** (manually collected data CC0, with qualifications concerning underlying source rights).

**NOT TRAINING DATA:** Bhasha-Abhijnaanam contains language-labelled records but should not be designated as training data merely because it contains language-labelled records. It is a **candidate evaluation/test resource** until the exact release's training suitability, splits and licence are verified.

---

## Key ML Tasks (Distinct from Dataset Acquisition)

The following ML tasks are conceptually distinct from dataset selection:

1. **Language identification** — Determining language/script of input text
2. **Five-category concern classification:** environmental, social, technical, financial, legal
3. **Named entity recognition** — Extracting LOCATION, PERSON, ORG, PROJECT entities
4. **Transliteration experiments** — Converting between native script and Romanized forms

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

## Proposal: No Dataset Approved for Training

**As of 2026-11-29: No dataset is approved for model training yet.**

**Explicit statements:**
- **Naamapadam: Licence blocker remains.** The CC0 vs CC-BY-NC-4.0 discrepancy has not been resolved.
- **WikiAnn: Licence unknown on exact downloaded release.** Cannot assume Apache-2.0 without verification.
- **Dakshina: CC BY-SA 4.0 obligations must be verified** before use.
- **Bhasha-Abhijnaanam: CC0 qualification and underlying source rights require verification.** Not approved as training data.
- **IndicLID Training Archives: Individual data licences must be verified.**
- **IndicLID Training Resources (Roman-script): Identified but not locally acquired or verified.**

**No genuine five-category infrastructure-feedback classification dataset has been established.**

---

## Synthetic Data Policy

Synthetic data is only for development/testing and is **never genuine citizen or historical evidence**. Synthetic records must always be explicitly labelled when used.

---

## Proposed Datasets for Phase 3 Training (Candidate Resources — Not Approved)

### For NER (Entity Extraction — `/extract` endpoint)
| Priority | Dataset | Proposed Role | Train/Val/Test Split |
|----------|---------|---------------|----------------------|
| **P1** | Naamapadam (te, kn) | Primary training (proposed) | **Preserve original splits** (no merging val into train without Coordinator approval) |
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
| **P1** | Bhasha-Abhijnaanam | Train LID classifier (22 languages × native scripts) — **pending Coordinator approval** |

### For Transliteration (Romanized handling)
| Priority | Dataset | Proposed Role |
|----------|---------|---------------|
| **P1** | Dakshina | Train native→roman transliteration model — **pending Coordinator approval** |

### For 5-Category Classification (`/classify` endpoint)
**No suitable dataset exists.** Required action (pending Coordinator approval):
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

## Preprocessing Requirements (Proposed — Subject to Coordinator Approval)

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

## Remaining ML Work (Phase 3 Tasks) — All Training/Preprocessing Subject to Coordinator Approval

| Task | Status | Blockers |
|------|--------|----------|
| Manual download BBMP/GHMC grievance data | ⏳ Pending | Govt portal API inaccessible; manual CSV download needed |
| Annotate BBMP/GHMC → 5 categories | ⏳ Pending | Requires BBMP/GHMC data + annotation guidelines (pending approval) |
| Create Romanized labeled data | ⏳ Pending | Requires DECISION_LOG #009 resolution + transliteration model (proposed, pending approval) |
| Train LID model (Bhasha) | ⏳ Proposed | Candidate data available (native scripts) — **pending Coordinator approval** |
| Train transliteration model (Dakshina) | ⏳ Proposed | Parallel corpus available — **pending Coordinator approval** |
| Train NER model (Naamapadam) | ⏳ Proposed | Candidate NER data available (PER/LOC/ORG) — **pending Coordinator approval** |
| Train classification model | ⏳ Blocked | No labeled data for 5 infrastructure categories |
| Implement `/health`, `/classify`, `/extract` endpoints | ⏳ Pending | **Pending Phase 3 approval** |
| Validate 4GB VRAM feasibility | ⏳ Pending | Load mBERT/XLM-R and run memory baseline — **pending Coordinator approval** |
| Design preprocessing pipelines | ⏳ Proposed | Candidate datasets available — **pending Coordinator approval** |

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
2. **Verify licence discrepancies** with Coordinator (Naamapadam, Dakshina, Bhasha, WikiAnn, IndicLID archives)
3. **Await Coordinator approval** before beginning any model training (LID, transliteration, NER)
4. **Await Coordinator approval** before validating 4GB VRAM feasibility

---

*This rationale is based on actual downloaded data inspection, not assumptions. All record counts and label distributions verified from source files. Licence claims require Coordinator verification. No training or implementation authorized without approval.*