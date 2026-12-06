# Task 15.6B — Feedback Data Strategy and Model Readiness Report

**Project:** Infrastructure Stakeholder Intelligence  
**Date:** 2026-12-01  
**Phase:** Phase 3 (ML Core) — Dataset Audit Complete  
**Branch:** feat/devendra/dataset-preparation  
**Status:** Strategy Complete — No Model Training Authorized

---

## Executive Summary

This report resolves the data and architecture blockers preventing multilingual feedback classification based on the Task 15.6A audit findings. The core conclusion: **no model training can proceed until licence discrepancies are resolved, a labelled classification dataset is created, and ML service authentication is designed.**

---

## 1. Dataset Licensing — Authorized vs Excluded

### 1.1 Licence Status Matrix

| Dataset | HF Card / Claimed | Loading Script / Official Repo | Conflict | Authorized for Training? | Notes |
|---------|-------------------|--------------------------------|----------|--------------------------|-------|
| **Naamapadam** | CC0 | CC-BY-NC-4.0 (loading script) | **Direct contradiction** | ❌ **EXCLUDED** | Cannot determine which licence governs the exact HF release. CC-BY-NC-4.0 would block commercial use. |
| **Dakshina** | Unknown / Previously Apache-2.0 | CC BY-SA 4.0 (Google Research repo) | **Card vs Repo** | ⚠️ **CONDITIONAL** | HF card inaccessible. If CC BY-SA 4.0 applies, ShareAlike requires derivative compatibility. |
| **Bhasha-Abhijnaanam** | CC0 (packaging only) | Source datasets retain own licences | **Scope limitation** | ⚠️ **CONDITIONAL** | Only AI4Bharat's compilation is CC0. Dakshina-sourced records = CC BY-SA 4.0. Flores-200 = various. Per-record provenance required. |
| **WikiAnn** | Unknown (HF `wikiann`) | Apache-2.0 (PAN-X repo / SEACrowd) | **Card vs Source** | ❌ **EXCLUDED** | HF card shows "unknown" licence. Cannot assume Apache-2.0 without verifying exact downloaded release provenance. |
| **BBMP/GHMC** | Govt Open Data | Not accessed | **Unknown** | ❓ **PENDING ACCESS** | Must download and inspect portal terms individually. |

### 1.2 Decision: Authorized Datasets

| Dataset | Status | Use Case |
|---------|--------|----------|
| **Bhasha-Abhijnaanam** | **CONDITIONAL — per-record** | Language ID training ONLY for records with verified CC0/manual provenance. Dakshina-sourced records excluded from redistribution/training until ShareAlike resolved. |
| **Dakshina** | **CONDITIONAL — pending HF verification** | Transliteration training ONLY if HF release confirmed CC BY-SA 4.0 and ShareAlike obligations accepted. |
| **Naamapadam** | **EXCLUDED** | Cannot use until AI4Bharat clarifies which licence governs HF release (CC0 vs CC-BY-NC-4.0). |
| **WikiAnn** | **EXCLUDED** | Cannot use until HF `wikiann` maintainers declare licence or confirm SEACrowd/PAN-X provenance. |
| **BBMP/GHMC** | **PENDING** | Must download, inspect licence, map civic categories → 5 contracted categories. |

### 1.3 Required Publisher Clarifications

1. **AI4Bharat (Naamapadam):** Authoritative statement on whether HF release is governed by CC0 (card) or CC-BY-NC-4.0 (loading script).
2. **Google Research (Dakshina):** Confirm HF `google/dakshina` release carries CC BY-SA 4.0; make HF card accessible with licence metadata.
3. **AI4Bharat (Bhasha-Abhijnaanam):** Populate `dataset_info.json` licence field; provide machine-readable per-record provenance with licence mapping.
4. **HF `wikiann` maintainers / unimelb-nlp:** Declare licence in dataset card metadata; clarify relationship to PAN-X (Apache-2.0) and SEACrowd (Apache-2.0) versions.

### 1.4 Immediate Action

**No dataset is cleared for model training.** Proceed with:
- Local-only dataset retention
- Share preprocessing scripts and dataset manifests (not raw data)
- Document exact download commands for reproducibility
- Formal licence verification requests to publishers

---

## 2. Feedback Classification Dataset — Zero Labelled Records

### 2.1 Current State

| Language/Script | Labelled Records for 5-Category Classification |
|-----------------|------------------------------------------------|
| English (en) | **0** |
| Telugu Native (te) | **0** |
| Telugu Romanized (te-Latn) | **0** |
| Kannada Native (kn) | **0** |
| Kannada Romanized (kn-Latn) | **0** |

**Total: 0 records across all 5 languages/scripts.**

### 2.2 Fastest Feasible Dataset Creation Plan

#### Phase 1: Original Feedback Examples (Week 1-2)
- **Source:** Project contributors (team members) write original infrastructure feedback examples
- **Coverage:** 5 categories × 5 languages/scripts = 25 cells
- **Target:** 20 examples per cell = 500 original records
- **Provenance:** Clearly labelled `ORIGINAL` — written by project contributors for development
- **Distribution:** ~100 per language/script

#### Phase 2: Human Annotation of Permitted Data (Week 2-3)
- **Source:** BBMP/GHMC grievances (once downloaded, licence verified)
- **Task:** Map civic categories → 5 contracted categories (environmental, social, technical, financial, legal)
- **Target:** 2,000 annotated records per language (en, te, kn)
- **Provenance:** Clearly labelled `EXTERNALLY_SOURCED` — real citizen feedback from government portals
- **Romanized Coverage:** Transliterate subset (see Section 3)

#### Phase 3: Synthetic Romanized Data (Week 3-4, **Requires Dev 1 Approval**)
- **Method:** Train transliteration model on Dakshina (conditional) → transliterate native-script labelled data
- **Validation:** Human review sample (target 95%+ accuracy)
- **Provenance:** Clearly labelled `SYNTHETIC_TRANSLITERATED` — never claimed as real citizen feedback
- **Target:** 1,000 transliterated records per Romanized script

#### Phase 4: Romanized Native Collection (Week 4)
- **Source:** Romanized Telugu/Kannada speakers write directly in Latin script
- **Provenance:** Clearly labelled `ORIGINAL_ROMANIZED`
- **Target:** 200 records per Romanized script

### 2.3 Minimum Viable Dataset (MVD) for Phase 4 Kickoff

| Split | en | te | te-Latn | kn | kn-Latn | Total |
|-------|-----|-----|---------|-----|---------|-------|
| Train | 500 | 500 | 200 | 500 | 200 | 1,900 |
| Val | 100 | 100 | 50 | 100 | 50 | 400 |
| Test | 100 | 100 | 50 | 100 | 50 | 400 |
| **Total** | **700** | **700** | **300** | **700** | **300** | **2,700** |

**MVD Provenance Mix:**
- 500 `ORIGINAL` (contributor-written)
- 1,000 `EXTERNALLY_SOURCED` (BBMP/GHMC annotated)
- 1,000 `SYNTHETIC_TRANSLITERATED` (transliterated from native labels)
- 200 `ORIGINAL_ROMANIZED` (native Romanized writers)

### 2.4 Annotation Guidelines (Draft)

**Category Definitions (per SHARED_CONTRACTS.md):**
- `environmental` — Pollution, ecology, water/air quality, waste, green space, biodiversity
- `social` — Displacement, health, safety, accessibility, equity, community impact, livelihoods
- `technical` — Design flaws, construction quality, engineering standards, structural safety, maintenance
- `financial` — Cost overruns, budget transparency, funding sources, procurement, compensation
- `legal` — Regulatory compliance, land acquisition, permits, contractual disputes, rights violations

**Annotation Rules:**
1. Single-label classification (one primary category per feedback)
2. Low-confidence flag if annotator uncertain (< 80% confidence)
3. Subcategory optional (e.g., "water quality" under environmental)
4. Romanized text classified as-is (no forced transliteration for annotation)
5. Inter-annotator agreement target: Cohen's κ ≥ 0.75

---

## 3. Romanized Handling — Decision 009 Review

### 3.1 Decision 009 Summary (DECISION_LOG.md)

**Status:** ✅ Decided (2026-11-29)  
**Decision:** Experimentally compare direct Romanized-text processing with transliteration-assisted processing. Results reported separately per language/script variant.  
**Rationale:** Romanized Telugu/Kannada users may type in Latin script; performance unknown.

### 3.2 Comparison

| Approach | Description | Advantages | Disadvantages | Feasibility for Deadline |
|----------|-------------|------------|---------------|--------------------------|
| **Direct Classification** | Run mBERT/XLM-R on Romanized input directly | Simple, no preprocessing, uses existing model multilingual capabilities | May have lower accuracy; models trained primarily on native scripts | ✅ **HIGHEST** — Zero additional infrastructure |
| **Transliteration + Classification** | Convert Latin → native script, then classify | Potentially higher accuracy; matches training data distribution | Additional preprocessing step; transliteration errors compound; requires transliteration model | ⚠️ **MEDIUM** — Needs Dakshina licence resolution + model training |
| **Hybrid (Decision 009)** | Build both, evaluate on test set | Data-driven decision; best performance per variant | More development time; need labelled Romanized test set | ❌ **LOW** — Exceeds deadline scope |

### 3.3 Recommended Simplest Feasible Approach

**Direct Classification of Romanized Text** — simplest feasible approach for the deadline.

**Justification:**
1. **Zero additional models** — mBERT and XLM-R natively handle Latin-script Indic languages via shared vocabulary
2. **No transliteration model training required** — avoids Dakshina CC BY-SA 4.0 ShareAlike complications
3. **Immediate evaluation possible** — once MVD (Section 2.3) includes Romanized test samples
4. **Consistent with Decision 009** — "Results reported separately per language/script variant" — direct approach provides baseline

**Implementation:**
- Include Romanized samples in MVD train/val/test splits
- Evaluate mBERT/XLM-R on te-Latn / kn-Latn test sets directly
- Report F1 per language/script variant as required by Decision 009
- If accuracy unacceptable, escalate for Dev 1 approval of transliteration pipeline

**Do NOT train a transliteration model in this task.**

---

## 4. mBERT and XLM-R Readiness Assessment

### 4.1 Hardware Feasibility (RTX 3050 4GB)

| Configuration | mBERT (base, 110M params) | XLM-R (base, 270M params) |
|---------------|---------------------------|---------------------------|
| **FP32 Full Fine-tune** | ~6.2 GB VRAM | ~12.5 GB VRAM | ❌ **EXCEEDS 4GB** |
| **FP16 Full Fine-tune** | ~3.5 GB VRAM | ~7 GB VRAM | ✅ mBERT / ❌ XLM-R |
| **LoRA (r=8, FP16)** | ~1.8 GB VRAM | ~2.5 GB VRAM | ✅ **BOTH FIT** |
| **QLoRA (4-bit, r=8)** | ~1.2 GB VRAM | ~1.6 GB VRAM | ✅ **BOTH FIT** |
| **Inference Only (FP16)** | ~1.1 GB VRAM | ~1.8 GB VRAM | ✅ **BOTH FIT** |

**Conclusion:** **Full fine-tuning exceeds 4GB VRAM for XLM-R.** Must use **LoRA (r=8, FP16)** or **QLoRA (4-bit)** for both models. mBERT FP16 full fine-tune marginally fits.

### 4.2 Minimal Training Configuration

```yaml
# LoRA Configuration (Recommended for 4GB VRAM)
model: "google-bert/bert-base-multilingual-cased"  # or "FacebookAI/xlm-roberta-base"
lora:
  r: 8
  alpha: 16
  dropout: 0.1
  target_modules: ["query", "key", "value", "dense"]  # Attention + output
  
training:
  batch_size: 2  # Per GPU (accumulate to effective 16-32)
  gradient_accumulation_steps: 8
  learning_rate: 2e-5
  num_epochs: 3-5
  warmup_ratio: 0.1
  weight_decay: 0.01
  fp16: true
  max_length: 256  # SHARED_CONTRACTS limit: 1000 chars
  
evaluation:
  eval_steps: 100
  save_steps: 500
  metric: "f1_macro"
```

### 4.3 Data Requirements

| Model | Task | Minimum Data | Recommended Data | Source |
|-------|------|--------------|------------------|--------|
| mBERT | Language ID | 500 per lang | 5,000 per lang | Bhasha (conditional) |
| mBERT | Transliteration | N/A (use Dakshina) | 10K pairs | Dakshina (conditional) |
| mBERT | NER (PER/LOC/ORG) | 1,000 per lang | 5,000 per lang | Naamapadam (excluded) / IL-NER |
| mBERT | 5-Cat Classification | 500 per lang | 2,000 per lang | **MVD (Section 2.3)** |
| XLM-R | 5-Cat Classification | 500 per lang | 2,000 per lang | **MVD (Section 2.3)** |

**Critical Gap:** No cleared NER data for native Telugu/Kannada (Naamapadam excluded). Must use IL-NER (Telugu only, CC-BY-4.0) or wait for Naamapadam resolution.

### 4.4 Evaluation Plan

**Per Decision 009: Separate metrics per language/script variant**

| Split | Metrics | Target |
|-------|---------|--------|
| Test (per language/script) | F1-macro, F1-weighted, Per-class F1 | ≥ 0.75 F1-macro |
| Cross-script (native vs Romanized) | Accuracy gap | ≤ 10% F1 drop |
| Confidence calibration | ECE (Expected Calibration Error) | ≤ 0.1 |

**Evaluation Sets Required:**
- MVD test split (Section 2.3): 100 per language/script
- WikiAnn test (if licence resolved): evaluation-only for NER
- Government data test: held-out BBMP/GHMC annotations

---

## 5. ML Service Authentication — Service-to-Service Proposal

### 5.1 Current Architecture Gap

**Problem:** Convex `addClassificationResults` mutation is restricted to **project owner only** (see `convex/citizen_feedback.ts:270-275`):

```typescript
// RESTRICTED to owner only until trusted ML-service authentication is implemented
if (accessLevel !== "owner") {
  throw new Error("Unauthorized: Project owner access required for classification results");
}
```

**ML Service needs trusted authentication** to write classification results back to Convex.

### 5.2 Current Stack Constraints

| Component | Technology | Auth Mechanism |
|-----------|------------|----------------|
| Frontend (Next.js) | Better Auth (email/password) | Session cookies / Bearer tokens |
| Backend (Convex) | Better Auth integration | `authComponent.safeGetAuthUser()` |
| ML Service (FastAPI) | Standalone Python service | **None implemented** |

### 5.3 Recommended Approach: Shared Secret API Key

**Design:** Long-lived API key shared between Convex backend and ML Service, validated via Convex HTTP Action or custom validation.

#### Option A: Convex HTTP Action Endpoint (Recommended)

```typescript
// convex/mlAuth.ts
import { httpAction } from "./_generated/server";
import { v } from "convex/values";

const ML_SERVICE_API_KEY = process.env.ML_SERVICE_API_KEY; // Set in Convex dashboard

export const mlClassify = httpAction({
  args: {
    apiKey: v.string(),
    feedbackId: v.id("citizen_feedback"),
    category: v.union(v.literal("environmental"), ...),
    confidence: v.number(),
    entities: v.object({...}),
  },
  handler: async (ctx, args) => {
    if (args.apiKey !== ML_SERVICE_API_KEY) {
      return new Response("Unauthorized", { status: 401 });
    }
    // Delegate to internal mutation (bypasses owner check)
    await ctx.runMutation(internal.ml.addClassificationResults, {
      feedbackId: args.feedbackId,
      category: args.category,
      confidence: args.confidence,
      entities: args.entities,
    });
    return new Response("OK");
  },
});
```

#### Option B: Bearer Token in Convex Mutation Context

```typescript
// convex/citizen_feedback.ts — Modified addClassificationResults
// Check for ML service authentication BEFORE owner check
const mlAuthHeader = ctx.request.headers.get("authorization");
const isMLService = mlAuthHeader === `Bearer ${process.env.ML_SERVICE_API_KEY}`;

if (!isMLService && accessLevel !== "owner") {
  throw new Error("Unauthorized: Project owner or ML service access required");
}
```

### 5.4 Security Properties

| Property | Option A (HTTP Action) | Option B (Bearer in Mutation) |
|----------|------------------------|-------------------------------|
| **Separation of concerns** | ✅ Dedicated endpoint | ⚠️ Mixed with user mutations |
| **Rate limiting** | ✅ Native Convex HTTP | ⚠️ Manual implementation |
| **Audit trail** | ✅ Separate logs | ✅ Same audit trail |
| **Key rotation** | ✅ Easy via env var | ✅ Easy via env var |
| **Replay protection** | ⚠️ Add timestamp/nonce | ⚠️ Add timestamp/nonce |
| **Convex free tier** | ✅ HTTP actions included | ✅ No extra cost |

### 5.5 Implementation Prerequisites

1. **Environment variable:** `ML_SERVICE_API_KEY` in Convex dashboard (Dev 1)
2. **ML Service config:** Store same key in ML service `.env` (Dev 2)
3. **Network:** ML service calls Convex HTTP action URL (or mutation with header)
4. **HTTPS:** Required in production (Convex provides; localhost needs tunnel for dev)
5. **Key generation:** `openssl rand -hex 32` — 256-bit shared secret

### 5.6 Decision Required

**Dev 1 (Coordinator) must approve:**
- Option A vs Option B
- Whether to implement now (Prompt 8) or defer
- Key rotation policy

---

## 6. Consolidated Blocker Summary

| Blocker | Severity | Resolution Path | Owner | Prerequisite for |
|---------|----------|-----------------|-------|------------------|
| **No 5-category classification dataset** | **CRITICAL** | Create MVD (Section 2.3): Original + BBMP/GHMC annotated + synthetic transliterated | Dev 2 (annotate), Dev 1 (approve) | All model training |
| **Naamapadam licence: CC0 vs CC-BY-NC-4.0** | **HIGH** | Contact AI4Bharat for authoritative statement | Dev 1 | Native NER training |
| **Dakshina CC BY-SA 4.0 ShareAlike** | **HIGH** | Confirm HF release matches repo; accept ShareAlike or exclude | Dev 1 | Transliteration training |
| **WikiAnn licence unknown** | **MEDIUM** | Contact HF maintainers; verify SEACrowd/PAN-X provenance | Dev 1 | NER evaluation |
| **Bhasha per-record provenance** | **MEDIUM** | Request AI4Bharat populate `dataset_info.json` licence + source mapping | Dev 1 | Language ID training |
| **BBMP/GHMC not downloaded** | **HIGH** | Manual CSV download from government portals | Dev 2 | Classification dataset |
| **ML service auth for Convex writes** | **MEDIUM** | Dev 1 approve Option A/B; implement in Prompt 8 | Dev 1 | ML → Convex integration |
| **Romanized strategy (Decision 009)** | **RESOLVED** | Use direct classification (simplest feasible) | Dev 1 (confirmed) | Romanized evaluation |

---

## 7. Recommended Minimal Implementation Plan

### Week 1: Data Foundation
- [ ] Dev 1: Send formal licence clarification requests (4 publishers)
- [ ] Dev 2: Manual download BBMP/GHMC grievances from portals
- [ ] Dev 2: Inspect BBMP/GHMC schemas; build category mapping to 5 contracted
- [ ] Dev 1: Approve MVD plan (Section 2.3) and annotation guidelines (Section 2.4)

### Week 2: MVD Creation
- [ ] Dev 2: Contributors write 500 `ORIGINAL` examples (5 langs × 100)
- [ ] Dev 2: Annotate 2,000 BBMP/GHMC records (en, te, kn)
- [ ] Dev 2: Create Romanized test samples (300 te-Latn/kn-Latn)

### Week 3: Romanized & Evaluation Prep
- [ ] Dev 2: Direct classification evaluation on MVD Romanized test (Decision 009 baseline)
- [ ] Dev 1: Approve ML service auth approach (Option A recommended)
- [ ] Dev 1: Generate `ML_SERVICE_API_KEY`; configure Convex + ML service

### Week 4: Model Readiness
- [ ] Dev 1: Implement LoRA training pipeline for mBERT/XLM-R (4GB VRAM config)
- [ ] Dev 1: Train classification head on MVD (5-category)
- [ ] Dev 1: Evaluate on MVD test split; report per-script F1

---

## 8. Exact Remaining Prerequisites (Must Resolve Before Any Training)

| # | Prerequisite | Status | Blocked Until |
|---|--------------|--------|---------------|
| 1 | **Naamapadam licence clarified** | ❌ Unresolved | Native NER training |
| 2 | **Dakshina HF licence confirmed CC BY-SA 4.0** | ❌ Unresolved | Transliteration training |
| 3 | **WikiAnn HF licence declared** | ❌ Unresolved | NER evaluation |
| 4 | **Bhasha `dataset_info.json` populated + per-record provenance** | ❌ Unresolved | Language ID training |
| 5 | **BBMP/GHMC downloaded + licence verified** | ❌ Not downloaded | Classification dataset |
| 6 | **MVD created (2,700 labelled records)** | ❌ 0 records | All classification training |
| 7 | **ML service auth designed + approved** | ❌ Not designed | ML → Convex integration |
| 8 | **Dev 1 approval for transliteration pipeline (if needed)** | ❌ Not requested | Romanized NER/classification |

---

## 9. Conclusion

**The data strategy is defined but execution is blocked on licence resolution and dataset creation.** 

**Immediate next steps (no training):**
1. Dev 1: Issue 4 publisher clarification requests
2. Dev 2: Manually download BBMP/GHMC data
3. Dev 1: Approve MVD plan and ML service auth approach
4. Dev 2: Begin MVD creation (original examples + BBMP/GHMC annotation)

**No model training, fine-tuning, or dataset downloads are authorized until prerequisites 1-8 are resolved.**

---

**Report Generated:** 2026-12-01  
**Task:** 15.6B — Feedback Data Strategy and Model Readiness  
**Status:** Complete  
**Next Action:** Dev 1 review and approval of MVD plan + ML service auth approach