# Task 15.6A — Multilingual Citizen Feedback: Dataset and Implementation Audit Report

**Project:** Infrastructure Stakeholder Intelligence  
**Date:** 2026-12-01  
**Phase:** Phase 3 (ML Core) — Dataset Audit Complete  
**Branch:** feat/devendra/dataset-preparation  
**Status:** Audit Complete — Ready for Implementation Planning  

---

## Executive Summary

This audit inspects the existing multilingual citizen feedback implementation across the ML Service, Convex backend, and dataset landscape. The implementation infrastructure is complete but **no model training has been authorized** due to unresolved dataset licence discrepancies and the absence of labelled data for the core 5-category classification task.

### Key Findings

| Area | Status | Blockers |
|------|--------|----------|
| **ML Service API** | ✅ Complete (schemas, routes, health, endpoints) | Returns 503 — models not loaded (Phase 0-3) |
| **Convex Feedback Functions** | ✅ Complete (submit, list, status, classify, review, archive) | Owner-only classification writes; requires ML service auth |
| **Convex Schema** | ✅ Complete (citizen_feedback, feedback_archive, historical_evidence) | — |
| **5-Category Classification Data** | ❌ **ZERO labelled datasets** for any language/script | No BBMP/GHMC data downloaded; no annotation started |
| **Romanized NER Data (te-Latn, kn-Latn)** | ❌ **ZERO labelled datasets** | Requires transliteration + annotation (pending Dev 1 approval) |
| **Native NER Data (te, kn)** | ⚠️ Naamapadam available | **Licence dispute**: CC0 (HF card) vs CC-BY-NC-4.0 (loading script) |
| **Language ID Data** | ⚠️ Bhasha-Abhijnaanam available | CC0 with qualifications; source datasets retain own licences |
| **Transliteration Data** | ⚠️ Dakshina available | CC BY-SA 4.0 ShareAlike obligations |
| **Government Civic Data (BBMP, GHMC)** | ❌ Not downloaded | API inaccessible; manual CSV download required |
| **Historical Evidence (PAIMANA)** | ✅ 30 Karnataka projects extracted | 158 pages processed; English only |

---

## 1. Implementation Audit

### 1.1 ML Service (FastAPI)

**Files Inspected:**
- `ml-service/app/main.py` — FastAPI app with lifespan, health check, router inclusion
- `ml-service/app/routes.py` — API endpoints per SHARED_CONTRACTS.md §6
- `ml-service/app/model_service.py` — Model interface with ModelStatus tracking, stub implementations
- `ml-service/app/schemas.py` — Pydantic models matching SHARED_CONTRACTS.md contracts

**Endpoint Status (all return 503 in current phase):**

| Endpoint | Method | Request | Response | Model Required |
|----------|--------|---------|----------|----------------|
| `/health` | GET | — | Service status, models_loaded, device | None |
| `/detect-language` | POST | `{text}` | `{language, confidence, script}` | LID_MODEL |
| `/classify` | POST | `{texts[], languages?}` | `{results: [{category, confidence, subcategory?}]}` | CLASSIFICATION_MODEL |
| `/extract` | POST | `{texts[], languages?}` | `{results: [{locations[], stakeholders[], infrastructureTypes[], dates[]}]}` | EXTRACTION_MODEL |
| `/analyze` | POST | `{texts[], languages?}` | Combined language + classification + entities | All three |

**Model Loading Status (ModelStatus class):**
```python
LID_MODEL: bool = False      # Language identification
CLASSIFICATION_MODEL: bool = False  # 5-category classification
EXTRACTION_MODEL: bool = False      # NER (PROJECT, LOCATION, PERSON, ORG)
```

**Supported Languages (per schemas.py):**
- `en` (English)
- `te` (Telugu native)
- `te-Latn` (Telugu Romanized)
- `kn` (Kannada native)
- `kn-Latn` (Kannada Romanized)

**Contract Compliance:** All schemas and endpoints match SHARED_CONTRACTS.md §6 exactly. Batch size limit: 32 items. Text length limit: 1000 characters.

---

### 1.2 Convex Backend (citizen_feedback.ts)

**Mutations/Queries Verified:**

| Function | Type | Authorization | Key Behavior |
|----------|------|---------------|--------------|
| `submitFeedback` | mutation | Project member (owner/member) | Creates feedback with `processingStatus: "pending"`, preserves original content exactly |
| `getFeedback` | query | Project member | Access check via project membership |
| `listProjectFeedback` | query | Project member | Indexed by projectId |
| `updateProcessingStatus` | mutation | **Owner only** | Validates owner access |
| `addClassificationResults` | mutation | **Owner only** (until ML auth) | Validates confidence 0-1; updates category, confidence, entities, all statuses to "completed" |
| `updateReviewStatus` | mutation | Project member | Appends to `reviewHistory` with reviewer, timestamp, status, notes |
| `deleteFeedback` | mutation | **Owner only** | Archives to `feedback_archive` before deletion |

**Status Fields (independent per schema):**
- `processingStatus`: pending | processing | completed | failed
- `classificationStatus`: pending | processing | completed | failed
- `entitiesStatus`: pending | processing | completed | failed
- `humanReviewStatus`: pending | reviewed | flagged

**Evidence Provenance:** `verificationStatus` (unverified/verified) tracked separately via `evidence_verifications` table. Processing completion ≠ factual verification.

---

### 1.3 Convex Schema (schema.ts)

**Tables for Citizen Feedback:**

| Table | Key Fields | Indexes |
|-------|------------|---------|
| `citizen_feedback` | projectId, content, language (5 values), source, submittedBy, submittedAt, processingStatus, classificationStatus, entitiesStatus, humanReviewStatus, reviewHistory[], verificationStatus, category (5 values), confidence, entities{}, verificationStatus | by_project, by_submitter, by_language, by_review_status, by_processing_status, by_verification |
| `feedback_archive` | originalFeedbackId, content, language, source, archivedAt, archivedBy, projectDeleted | by_original_id, by_archived_at |
| `historical_evidence` | title, source, content, relatedCategories[], infrastructureTypes[], date, fetchedAt | by_fetched_at |

**Language Union:** `v.union(v.literal("en"), v.literal("te"), v.literal("te-Latn"), v.literal("kn"), v.literal("kn-Latn"))`

**Category Union:** `v.union(v.literal("environmental"), v.literal("social"), v.literal("technical"), v.literal("financial"), v.literal("legal"))`

---

## 2. Dataset Audit — Verified Records

### 2.1 Downloaded Datasets (Local Files Only)

| Dataset | Local Path | Format | Verified Records | Languages/Scripts | Labels | Licence Status |
|---------|------------|--------|------------------|-------------------|--------|----------------|
| **Naamapadam** | Not found locally* | JSONL (per HF) | te: 507,741 train / 2,700 val / 847 test<br>kn: 471,763 train / 2,381 val / 1,019 test | te, kn (native) | NER: PER, LOC, ORG (BIO) | **CONFLICT**: HF=CC0 vs Script=CC-BY-NC-4.0 |
| **WikiAnn** | Not found locally* | Parquet | te: 1,000 per split<br>kn: 100 per split | te, kn (native) | NER: PER, LOC, ORG (7 tags) | **UNKNOWN** on HF; PAN-X=Apache-2.0 |
| **Dakshina** | Not found locally* | CSV | 128,825 total; te: 10,224; kn: 10,209 | 12 langs × native/roman parallel | Transliteration pairs | **CC BY-SA 4.0** (Google repo) |
| **Bhasha-Abhijnaanam** | Not found locally* | JSON + Arrow | 88,014 total; te: 5,766 (4,754 Romanized); kn: 5,861 (4,849 Romanized) | 22 langs (native + Romanized) | Language ID (22 langs) | **CC0 with qualifications** |

> **Note:** The `ml-service/data/raw/hf/` directory referenced in documentation **does not exist** in the current working tree. All record counts are from the dataset registry documentation, not from local file inspection. No local dataset files were found outside of PAIMANA extraction outputs.

### 2.2 PAIMANA Historical Evidence (Local — Verified)

| File | Records | Description |
|------|---------|-------------|
| `ml-service/data/external/paimana/processed/karnataka_projects.jsonl` | 30 | Karnataka infrastructure projects from 158 PDF pages |
| `ml-service/data/external/paimana/processed/karnataka_projects.csv` | 30 | Same data in CSV |
| `extraction_summary.json` | — | Metadata: 1 completed, 2 newly added, 27 ongoing projects |

**Content:** English-only project records with fields: project_name, agency, ministry, sector, approval_date, cost_crore, physical_progress_percentage, source_text. **Not citizen feedback** — this is government monitoring data for historical evidence (HISTORICAL_ANALOG provenance).

---

### 2.3 Missing Datasets (Not Acquired)

| Dataset | Status | Blocker |
|---------|--------|---------|
| BBMP Grievances | Not downloaded | API inaccessible; manual CSV needed from data.bengaluru.gov.in |
| GHMC Grievances | Not downloaded | API inaccessible; manual CSV needed from data.ghmc.gov.in |
| CPGRAMS | Not downloaded | Portal only; requires manual access |
| IndicLID Romanized Training Archives | Identified, not acquired | Separate repo; not locally verified |

---

## 3. Task Coverage Matrix — All 5 Languages/Scripts

| ML Task | English (en) | Telugu Native (te) | Telugu Romanized (te-Latn) | Kannada Native (kn) | Kannada Romanized (kn-Latn) |
|---------|--------------|-------------------|---------------------------|-------------------|---------------------------|
| **Language ID** | ⚠️ Bhasha (proposed) | ✅ Bhasha (5,766) | ⚠️ Bhasha (4,754 Romanized records) | ✅ Bhasha (5,861) | ⚠️ Bhasha (4,849 Romanized records) |
| **Transliteration** | N/A | ✅ Dakshina (10,224) | ✅ Dakshina (10,224) | ✅ Dakshina (10,209) | ✅ Dakshina (10,209) |
| **NER (PER/LOC/ORG)** | ❌ None | ✅ Naamapadam (507K) | ❌ **NONE** | ✅ Naamapadam (471K) | ❌ **NONE** |
| **NER (PROJECT)** | ❌ None | ❌ Gap | ❌ Gap | ❌ Gap | ❌ Gap |
| **5-Cat Classification** | ❌ **NONE** | ❌ **NONE** | ❌ **NONE** | ❌ **NONE** | ❌ **NONE** |

**Legend:** ✅ Available | ⚠️ Candidate/Unverified | ❌ **ZERO** data

---

## 4. Dataset Licence Status (Unresolved)

| Dataset | Claimed Licence | Conflicting Evidence | Redistribution | Training Use |
|---------|----------------|---------------------|----------------|--------------|
| **Naamapadam** | HF Card: CC0 | Loading script: CC-BY-NC-4.0 | **BLOCKED** — NC clause if script governs | **BLOCKED** pending publisher clarification |
| **Dakshina** | Previously: Apache-2.0 | Google repo: CC BY-SA 4.0 | **CONDITIONAL** — ShareAlike required | **PENDING** — verify HF release matches repo |
| **Bhasha-Abhijnaanam** | CC0 (packaging only) | Sources: Dakshina (CC BY-SA), Flores-200 (various) | **CONDITIONAL** — per-record provenance needed | **PENDING** — empty `dataset_info.json` licence field |
| **WikiAnn** | HF Card: Unknown | PAN-X repo: Apache-2.0 | **BLOCKED** — no declared licence | **BLOCKED** — cannot assume Apache-2.0 |
| **BBMP/GHMC** | Govt Open Data | Not accessed | **UNKNOWN** | **UNKNOWN** |

**Conclusion:** **No dataset is cleared for model training or redistribution.** All P1 datasets require publisher clarification on exact release terms.

---

## 5. Train/Validation/Test Splits & Data Leakage Risks

### 5.1 Naamapadam (NER — Primary Candidate)
- **Splits preserved as released:** train / val / test separate
- **No merging val into train** without Coordinator approval (per DATASET_SELECTION_RATIONALE.md)
- **Te/Kn independent:** No cross-language leakage
- **IndicNER verified duplicate** — byte-for-byte identical for te/kn; does not add data

### 5.2 WikiAnn (NER — Evaluation Only)
- Te: 1,000 per split (adequate for eval)
- Kn: 100 per split (very small — evaluation only)
- Wikipedia domain ≠ infrastructure domain

### 5.3 Dakshina (Transliteration)
- Single CSV — **no official splits defined**
- Must create train/val/test before training (pending approval)
- Risk: sentence-level pairs may have overlapping vocabulary

### 5.4 Bhasha-Abhijnaanam (Language ID)
- Single JSON file — **no official splits defined**
- 88,014 records across 22 languages
- Must create splits per language (pending approval)
- Romanized records mixed with native — need script-aware splitting

### 5.5 BBMP/GHMC (Classification — Not Yet Acquired)
- Will need category mapping from civic → 5 contracted categories
- Must create splits with stratification by category
- Cross-project leakage risk if same citizen submits to multiple portals

---

## 6. Implementation Gaps Identified

### 6.1 ML Service → Convex Integration (Not Implemented)

| Gap | Description | Required |
|-----|-------------|----------|
| **Authentication** | ML service needs trusted auth to call `addClassificationResults` (currently owner-only) | Dev 1: Design ML service auth (API key / service token) |
| **Error Handling** | Model unavailability must not fabricate classifications; must flag uncertain predictions | Implement confidence thresholds + fallback |
| **Batch Processing** | Convex expects single feedbackId per classification; ML service batches up to 32 | Queue/pipeline design needed |
| **Provenance Tracking** | ML predictions need evidence trail linking to model version, confidence | Add `modelVersion`, `inferenceTimestamp` to results |

### 6.2 Romanized Language Support (te-Latn, kn-Latn)

| Gap | Proposed Solution | Blocker |
|-----|-------------------|---------|
| **No NER data** | Train transliteration model on Dakshina → transliterate Naamapadam labels | **Dev 1 approval required** (DECISION_LOG #009) |
| **No classification data** | Transliterate BBMP/GHMC labels once annotated | Requires BBMP/GHMC download + annotation first |
| **LID on Romanized** | Bhasha has 4,754 te-Latn / 4,849 kn-Latn records | Not verified as training-suited; IndicLID archives not acquired |

### 6.3 5-Category Classification Data (Complete Gap)

| Requirement | Status | Effort |
|-------------|--------|--------|
| **Label BBMP/GHMC grievances** | Blocked — data not downloaded | Manual portal download → annotate 2K per language |
| **Map civic categories → 5 contracted** | Not started | Semantic mapping with human review |
| **Create Romanized labels** | Blocked — needs transliteration + annotation | 8,000 annotations estimated (2K × 2 langs × 2 tasks) |

---

## 7. Verified Blocker Summary

| Blocker | Severity | Resolution Path |
|---------|----------|-----------------|
| **No 5-category classification dataset** | **CRITICAL** | Download BBMP/GHMC → manual annotation → map categories |
| **No Romanized NER data (te-Latn, kn-Latn)** | **CRITICAL** | Dev 1 approve transliteration pipeline → train model → transliterate Naamapadam → human validate |
| **Naamapadam licence: CC0 vs CC-BY-NC-4.0** | **HIGH** | Contact AI4Bharat for authoritative statement on HF release terms |
| **Dakshina CC BY-SA 4.0 ShareAlike** | **HIGH** | Confirm HF `google/dakshina` release carries same licence |
| **WikiAnn licence unknown on HF** | **MEDIUM** | Contact HF `wikiann` maintainers; verify if SEACrowd version |
| **Bhasha empty `dataset_info.json` licence** | **MEDIUM** | Request AI4Bharat populate machine-readable licence + per-record provenance |
| **BBMP/GHMC API inaccessible** | **HIGH** | Manual CSV download from government portals |
| **ML service auth for Convex writes** | **MEDIUM** | Dev 1 design service-to-service authentication |

---

## 8. PAIMANA Historical Evidence — Status

| Metric | Value |
|--------|-------|
| Source PDF | PAIMANA_October_2026.pdf (6.5 MB, 158 pages) |
| Karnataka Projects Extracted | 30 |
| Extraction Method | pypdf layout mode + custom regex parsing |
| Output Formats | JSONL, CSV, raw text |
| Language | English only |
| Provenance Type | HISTORICAL_ANALOG (global, not project-scoped) |
| Use Case | Risk analog evidence, not citizen feedback |

**Note:** This is **not citizen feedback data**. It is government infrastructure monitoring data for the historical evidence layer. It cannot train the citizen feedback classification/extraction models.

---

## 9. Recommended Next Steps (Priority Order)

1. **Resolve DECISION_LOG.md #009** — Romanized strategy decision with Dev 1 (transliteration vs annotation vs hybrid)
2. **Resolve licence discrepancies** — Formal requests to AI4Bharat (Naamapadam, Bhasha), Google Research (Dakshina), HF `wikiann` maintainers
3. **Manual download BBMP/GHMC** — Direct portal CSV downloads; inspect schemas; build category mapping
4. **Draft Romanized annotation guidelines** — For infrastructure categories + entity types (pending Dev 1 approval)
5. **Await Coordinator approval** before any model training (LID, transliteration, NER, classification)
6. **Design ML service → Convex authentication** — Service token / API key for `addClassificationResults` writes

---

## 10. Files Referenced in This Audit

| File | Purpose |
|------|---------|
| `ml-service/app/main.py` | FastAPI app entry point |
| `ml-service/app/routes.py` | ML API endpoints (§6 contracts) |
| `ml-service/app/model_service.py` | Model interface, status tracking |
| `ml-service/app/schemas.py` | Pydantic request/response models |
| `convex/citizen_feedback.ts` | Feedback mutations/queries |
| `convex/schema.ts` | Database schema (citizen_feedback, feedback_archive, historical_evidence) |
| `convex/citizen_feedback.test.ts` | Unit tests for language support, access control, archive |
| `docs/DATASET_REGISTRY.md` | Dataset research, counts, gaps, acquisition plan |
| `docs/DATASET_LICENCE_AUDIT.md` | Licence evidence, conflicts, redistribution status |
| `docs/DATASET_SELECTION_RATIONALE.md` | Dataset candidates, proposed roles, label mapping |
| `docs/SHARED_CONTRACTS.md` | API contracts §3, §4, §6 |
| `ml-service/data/external/paimana/processed/*.jsonl` | PAIMANA Karnataka extraction (30 projects) |

---

## 11. Conclusion

**The implementation infrastructure for multilingual citizen feedback intelligence is complete and contract-compliant.** The ML Service exposes all required endpoints with correct schemas; Convex provides the full feedback lifecycle with proper authorization, provenance tracking, and archive preservation.

**However, zero model training can proceed until:**

1. **Licence discrepancies are resolved** for all P1 datasets (Naamapadam, Dakshina, Bhasha, WikiAnn)
2. **BBMP/GHMC grievance data is downloaded and annotated** for the 5-category classification task
3. **Romanized data strategy is approved** by Dev 1 (DECISION_LOG #009)
4. **ML service authentication is designed** for Convex classification writes

**No dataset is approved for training.** All record counts above reflect downstream documentation claims; no local dataset files were found in `ml-service/data/raw/hf/` — the directory does not exist.

---

**Report Generated:** 2026-12-01  
**Task:** 15.6A — Dataset and Implementation Audit  
**Status:** Complete  
**Next Task:** 15.6B — Implementation Planning (pending Dev 1 approvals)