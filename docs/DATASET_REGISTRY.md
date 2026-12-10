# Dataset Registry — Infrastructure Stakeholder Intelligence

**Project:** Infrastructure Stakeholder Intelligence  
**Owner:** Developer 2 (Akshay)  
**Status:** Research Complete — Local Acquisition & Inspection Complete for P1 HF Datasets; Licence Verification & Remaining Acquisition Incomplete  
**Last Updated:** 2026-11-28  
**Phase:** Phase 3 (ML Core) — Dataset Research & Acquisition Complete

---

## Executive Summary

Research complete for 15+ publicly available datasets across 8 categories. Critical gaps identified for **Romanized Telugu (te-Latn)** and **Romanized Kannada (kn-Latn)** — no labeled **infrastructure stakeholder classification** (5 categories: environmental, social, technical, financial, legal) or **entity extraction** (4 types: PROJECT, LOCATION, PERSON, ORG) datasets exist in these scripts. Available Romanized resources: language identification (Bhasha-Abhijnaanam Romanized records) and transliteration parallel corpus (Dakshina). **Licence verification incomplete for several P1 datasets — see Licence Discrepancies section.** All record counts reflect locally downloaded and inspected files only. **Local acquisition and record inspection are complete for downloaded HuggingFace datasets; licence verification is not complete.**

---

## Dataset Registry

| ID | Dataset | Source | Languages/Scripts | Records (Verified) | Labels / Format | Licence | Priority | Acquisition Status |
|----|---------|--------|-------------------|---------------------|-----------------|---------|----------|-------------------|
| **D01** | **Bhasha-Abhijnaanam** | IIT Madras / ULCA | en, te, te-Latn, kn, kn-Latn, +22 more | 88,014 total (te: 5,766; kn: 5,861); Romanized: te-Latn 4,754, kn-Latn 4,849 | Language ID (22 langs × native; Romanized records only) | **PENDING VERIFICATION** (HF dataset card: CC0 with qualifications) | **P1** | ✅ Downloaded & Inspected (HuggingFace: `ai4bharat/bhasha-abhijnaanam`) |
| **D02** | **Dakshina** | Google Research | te, te-Latn, kn, kn-Latn, +10 more | 128,825 total (te: 10,224; kn: 10,209) | Native ↔ Romanized parallel transliteration | **PENDING VERIFICATION** (Google Research README: CC BY-SA 4.0) | **P1** | ✅ Downloaded & Inspected (HuggingFace: `google/dakshina`) |
| **D03** | **Naamapadam** | AI4Bharat | te, kn, +13 Indic | te: 507,741 train / 2,700 val / 847 test; kn: 471,763 train / 2,381 val / 1,019 test | NER: PER, LOC, ORG (BIO); DATE present but not used | **PENDING VERIFICATION** (HF metadata: CC0 vs dataset script: CC-BY-NC-4.0) | **P1** | ✅ Downloaded & Inspected (HuggingFace: `ai4bharat/naamapadam`) |
| **D04** | **IL-NER** | LTRC / IIIT Hyderabad, CDAC Noida, IIIT Bhubaneswar | hi, ur, or, te | Not yet downloaded | NER: PER, LOC, ORG, MISC | CC-BY-4.0 | **P2** | ⏳ Researched (HuggingFace: `cfilt/il-ner`) |
| **D05** | **IndicNER** | AI4Bharat / Microsoft | en, as, bn, gu, hi, kn, ml, mr, or, pa, ta, te | **Identical to Naamapadam for te/kn** (verified byte-for-byte) | NER: PER, LOC, ORG (BIO) | CC-BY-4.0 | **P2** | ⚠️ Duplicate — **Not additional data** (HuggingFace: `ai4bharat/indicner`) |
| **D06** | **WikiAnn (PAN-X)** | Rahimi et al. (PAN-X) / HF `wikiann` | 282 langs incl. en, te, kn | te: 1,000 per split; kn: 100 per split | NER: PER, LOC, ORG | **PENDING VERIFICATION** (HF `wikiann` card: unknown; PAN-X source repo: Apache-2.0) | **P2** | ✅ Downloaded & Inspected (HuggingFace: `wikiann`) |
| **D07** | **BBMP Grievances** | Bengaluru Smart City Limited snapshot | Language not verified | **1,230,890 rows locally present**; schema inspected | Civic category/subcategory, status, ward, date, staff remarks, staff name; no citizen complaint-text field | ODbL text is present; content/privacy review pending | **P1** | ⚠️ Local snapshot present; not suitable for text-classifier training without a verified text field and review |
| **D08** | **GHMC Grievances** | GHMC Open Data | te, en | **Not downloaded** — API inaccessible; portal references only | Civic categories, status, zone, date | **Unverified** | **P1** | ❌ **Not acquired** (data.ghmc.gov.in) |
| **D09** | **CPGRAMS** | DARPG, Govt of India | en, hi, +12 regional | Not downloaded | Ministry, category, status | Govt Open Data | **P2** | ⏳ Researched (pgportal.gov.in) |
| **D10** | **INDCORP v2** | AI4Bharat | 23 Indic langs incl. te, kn | Not downloaded | Raw monolingual corpus | Apache-2.0 | **P3** | ⏳ Researched (HuggingFace: `ai4bharat/indcorp-v2`) |
| **D11** | **IndicSentiment** | AI4Bharat | hi, bn, te, ta, mr, gu, kn, ml | Not downloaded | Sentiment: pos/neg/neu | CC-BY-4.0 | **Reject** | ⚠️ **Domain mismatch: product/movie reviews, not infrastructure feedback** |
| **D12** | **XNLI** | Facebook AI | en, hi, ur, +12 (no te/kn) | Not downloaded | NLI: entail/contrad/neutral | MIT | **P3** | ❌ No te/kn |
| **D13** | **IndicGLUE** | AI4Bharat | hi, bn, gu, kn, ml, mr, or, pa, ta, te | Not downloaded | Multi-task benchmark | CC-BY-4.0 | **P3** | ⏳ Researched (HuggingFace: `ai4bharat/indicglue`) |
| **D14** | **MASSIVE** | Amazon Alexa | 51 langs incl. en, te, kn | Not downloaded | Intent classification, slots | CC-BY-4.0 | **P3** | ⏳ Researched (HuggingFace: `AmazonScience/massive`) |
| **D15** | **CivicIssues-India** | CivicDataLab | en, hi, regional | Not downloaded | Category, location, status | ODbL | **P2** | ⚠️ Limited te/kn |

---

## Critical Gap Analysis

### ❌ Romanized Telugu (te-Latn) — NO SUITABLE LABELLED DATASETS IDENTIFIED AMONG THE RESEARCHED AND LOCALLY INSPECTED RESOURCES FOR:
- **5-category infrastructure stakeholder classification** (environmental, social, technical, financial, legal)
- **4-type entity extraction** (PROJECT, LOCATION, PERSON, ORG)
- **Sentiment/emotion in infrastructure domain**

**Available Romanized resources (different tasks; verified from locally inspected files only):**
- Dakshina: native ↔ romanized parallel transliteration (~10,224 pairs for te)
- Bhasha-Abhijnaanam: language identification — **Romanized records** (4,754 te-Latn records; no Romanized training split was verified in the locally inspected files)
- **Separately identified:** The official IndicLID repository lists separate Roman-script training resources for language identification. These have been **identified but not locally acquired or verified**.

### ❌ Romanized Kannada (kn-Latn) — NO SUITABLE LABELLED DATASETS IDENTIFIED AMONG THE RESEARCHED AND LOCALLY INSPECTED RESOURCES FOR:
- **5-category infrastructure stakeholder classification**
- **4-type entity extraction**
- **Sentiment/emotion in infrastructure domain**

**Available Romanized resources (different tasks; verified from locally inspected files only):**
- Dakshina: native ↔ romanized parallel transliteration (~10,209 pairs for kn)
- Bhasha-Abhijnaanam: language identification — **Romanized records** (4,849 kn-Latn records; no Romanized training split was verified in the locally inspected files)
- **Separately identified:** The official IndicLID repository lists separate Roman-script training resources for language identification. These have been **identified but not locally acquired or verified**.

### ⚠️ Native Script Datasets — Limited domain relevance (civic categories ≠ our 5):

| Dataset | Verified Records | Classification Labels | Entity Types | Domain Match |
|---------|------------------|----------------------|--------------|--------------|
| BBMP Grievances | **1,230,890 rows locally present** | Civic categories (not our 5); no complaint-text column in inspected schema | Staff remarks are not citizen complaint text | Potentially relevant metadata, but not a usable text-classification corpus |
| GHMC Grievances | **Not downloaded** (API inaccessible) | Civic categories (not our 5) | Implicit in text | High (municipal) |
| CPGRAMS | Not downloaded | Ministry categories (not our 5) | Implicit in text | Medium (central govt) |
| Naamapadam (te) | 507,741 train / 2,700 val / 847 test | None (NER only) | PER, LOC, ORG | Medium (general) |
| Naamapadam (kn) | 471,763 train / 2,381 val / 1,019 test | None (NER only) | PER, LOC, ORG | Medium (general) |
| WikiAnn (te) | 1,000 per split | None (NER only) | PER, LOC, ORG | Low (Wikipedia) |
| WikiAnn (kn) | 100 per split | None (NER only) | PER, LOC, ORG | Low (Wikipedia) |
| IndicSentiment | Not downloaded | pos/neg/neu (not our 5) | None | Low (general) |
| MASSIVE | Not downloaded | Intent domains (not our 5) | Slot types (not our 4) | Low (voice assistant) |
| IndicGLUE | Not downloaded | Task-specific (not our 5) | Task-specific | Low (benchmark) |

---

## Licence Discrepancies (Unresolved — Requires Coordinator Verification)

| Dataset | Claimed/Displayed Licence | Actual/Conflicting Evidence | Status |
|---------|---------------------------|----------------------------|--------|
| **Naamapadam** | HF metadata: CC0 | Dataset script (`loading_script.py`): CC-BY-NC-4.0 | **PENDING COORDINATOR VERIFICATION** — Exact downloaded release terms must be reconciled |
| **Bhasha-Abhijnaanam** | Previously: Apache-2.0 | HF dataset card: CC0 for manually collected data, with qualifications concerning underlying source material | **CC0 with qualifications** — Not Apache-2.0 |
| **Dakshina** | Previously: Apache-2.0 | Google Research dataset README: CC BY-SA 4.0 | **CC BY-SA 4.0** — Requires attribution + ShareAlike |
| **WikiAnn (PAN-X)** | HF `wikiann` card: unknown; PAN-X source: Apache-2.0 | HF metadata shows "license: unknown"; original PAN-X repo (afshinrahimi/mmner) is Apache-2.0; SEACrowd repackaging is Apache-2.0 | **PENDING VERIFICATION** — Exact downloaded `wikiann` release licence unknown |
| **BBMP Grievances** | ODbL file included with local snapshot | Local file/schema inspected; rights over individual contents and privacy still require review | **REVIEW REQUIRED** |
| **GHMC Grievances** | Govt Open Data | Not accessed; no data downloaded | **UNVERIFIED** |

**All blanket claims of commercial compatibility have been removed.** Each dataset's licence must be verified individually against the exact downloaded release before use.

---

## Acquisition Plan

| Step | Action | Datasets | Target Location | Est. Size | Blockers |
|------|--------|----------|-----------------|-----------|----------|
| 1 | ✅ Download P1 HuggingFace datasets | Naamapadam, Dakshina, Bhasha-Abhijnaanam, WikiAnn | `ml-service/data/raw/hf/` | ~2 GB | **Complete (local files only)** |
| 2 | Acquire/review P1 Government datasets | BBMP snapshot locally present; GHMC not acquired | `ml-service/data/raw/gov/` | BBMP CSV.GZ has 1,230,890 rows | Verify source release, content rights, privacy, and whether a separate grievance-text field exists |
| 3 | Evaluate/download P2 HuggingFace dataset | IL-NER (Telugu only) | `ml-service/data/raw/hf/` | TBD — verify before download | Separate CC-BY-4.0 NER dataset; Telugu only; IndicNER/Naamapadam duplication does not apply to IL-NER; WikiAnn already downloaded in Step 1 |
| 4 | Inspect BBMP/GHMC schemas | BBMP schema inspected; GHMC not acquired | — | — | BBMP schema has no citizen complaint-text column |
| 5 | Design Romanized annotation guidelines | — | `ml-service/annotations/` | — | Requires DECISION_LOG #009 resolution + Dev 1 approval |
| 6 | Create synthetic Romanized data (proposed) | — | `ml-service/data/processed/` | — | Needs transliteration model + Dev 1 approval |

---

## Category Mapping Requirements (SHARED_CONTRACTS.md §2.2)

Our contracted 5 categories: **environmental, social, technical, financial, legal**  
Our contracted 4 entity types: **PROJECT, LOCATION, PERSON, ORG**

| Source Dataset | Source Categories | Mapping Needed |
|----------------|------------------|----------------|
| BBMP Grievances | Water, Waste, Roads, Parks, Building, Health, etc. | Map to 5 contracted categories |
| GHMC Grievances | Sanitation, Roads, Street Lights, Drainage, Building, etc. | Map to 5 contracted categories |
| CPGRAMS | Ministry-level categories | Map to 5 contracted categories |
| Dakshina | None (parallel corpus) | N/A — for transliteration only |
| Naamapadam | PER, LOC, ORG, DATE | Map DATE → (discard), add PROJECT |

---

## Romanized Data Creation Strategy (Proposed — Pending Developer 1 Approval)

Since **no labeled Romanized Telugu/Kannada datasets exist for our infrastructure classification and entity extraction tasks**, the following approaches are proposed (not yet approved):

1. **Source:** Dakshina native ↔ romanized parallel corpus (D02) — verified 10,224 te pairs, 10,209 kn pairs
2. **Method:** Train transliteration model (native → romanized) on Dakshina — **Unapproved proposal**
3. **Apply:** Transliterate native-script labeled data (BBMP, GHMC, Naamapadam, IL-NER)
4. **Validate:** Human review sample (target 95%+ accuracy) — Bhasha-Abhijnaanam provides 4,754 te-Latn and 4,849 kn-Latn Romanized records for evaluation
5. **Annotate:** New Romanized samples for infrastructure categories (target 2K per language)
6. **Synthetic Romanized data creation:** Create synthetic Romanized labeled data via transliteration — **Unapproved proposal**

**Estimated annotation effort:** ~2,000 samples × 2 languages × 2 tasks = 8,000 annotations

**Note:** The official IndicLID repository also lists separate Roman-script training resources for language identification. These have been identified but **not locally acquired or verified**.

**All transliteration-model training and synthetic Romanized data creation require Developer 1 approval before proceeding.**

---

## Verification Checklist

- [x] All dataset sources researched via HuggingFace, official portals, or research papers
- [ ] **Licences confirmed compatible with commercial use** — **Multiple discrepancies unresolved; exact downloaded release terms not fully verified**
- [x] Language/script coverage mapped to all 5 required categories
- [x] Romanized gaps explicitly documented with evidence (corrected: Bhasha has Romanized records, not zero)
- [x] Priority order established (P1 → P2 → P3)
- [x] Acquisition paths identified (HuggingFace `datasets` library, government portals)
- [x] Category mapping requirements documented per SHARED_CONTRACTS.md
- [x] Romanized data creation strategy proposed (pending Developer 1 approval)
- [x] **P1 HuggingFace datasets downloaded & inspected** (Naamapadam, Dakshina, Bhasha-Abhijnaanam, WikiAnn)
- [x] **Naamapadam val split verified** (kn val = 2,381 records, not 673)
- [x] **IndicNER verified as duplicate** of Naamapadam for te/kn (not additional data)
- [ ] **DECISION_LOG.md #009** (Romanized handling strategy) resolved with team
- [x] BBMP local snapshot row count and schema inspected; GHMC remains unavailable
- [ ] Annotation guidelines drafted for Romanized infrastructure data (pending Dev 1 approval)
- [ ] Licence verification for government datasets (pending access)
- [ ] Naamapadam licence discrepancy resolved (CC0 vs CC-BY-NC-4.0)
- [ ] Dakshina CC BY-SA 4.0 obligations documented
- [ ] Bhasha-Abhijnaanam CC0 qualifications reviewed
- [ ] WikiAnn licence verified (HF `wikiann` card: unknown; PAN-X source: Apache-2.0)
- [ ] **Status clarification: Local acquisition and record inspection complete for downloaded datasets; licence verification not complete**

---

## Source References

| Ref | Dataset | Source URL | Accessed |
|-----|---------|------------|----------|
| S1 | Bhasha-Abhijnaanam | https://huggingface.co/datasets/ai4bharat/bhasha-abhijnaanam | 2026-11-25 |
| S2 | Dakshina | https://huggingface.co/datasets/google/dakshina | 2026-11-25 |
| S3 | Naamapadam | https://huggingface.co/datasets/ai4bharat/naamapadam | 2026-11-25 |
| S4 | IL-NER | https://huggingface.co/datasets/cfilt/il-ner | 2026-11-25 |
| S5 | IndicNER | https://huggingface.co/datasets/ai4bharat/indicner | 2026-11-25 |
| S6 | WikiAnn | https://huggingface.co/datasets/wikiann | 2026-11-25 |
| S7 | BBMP Grievances | https://data.bengaluru.gov.in/; local snapshot: `ml-service/data/raw/gov/bbmp-citizen-grievances/` | Local row count/schema inspected 2026-12-10; source/content rights still require review |
| S8 | GHMC Grievances | https://data.ghmc.gov.in/ | 2026-11-25 (portal only) |
| S9 | CPGRAMS | https://pgportal.gov.in/ | 2026-11-25 |
| S10 | INDCORP v2 | https://huggingface.co/datasets/ai4bharat/indcorp-v2 | 2026-11-25 |
| S11 | IndicSentiment | https://huggingface.co/datasets/ai4bharat/indic-sentiment | 2026-11-25 |
| S12 | MASSIVE | https://huggingface.co/datasets/AmazonScience/massive | 2026-11-25 |
| S13 | IndicGLUE | https://huggingface.co/datasets/ai4bharat/indicglue | 2026-11-25 |
| S14 | CivicIssues-India | https://github.com/CivicDataLab/civic-issues-india | 2026-11-25 |
| S15 | XNLI | https://huggingface.co/datasets/xnli | 2026-11-25 |

---

## Next Actions (Priority Order)

1. **Resolve DECISION_LOG.md #009** — Romanized strategy decision with Dev 1 (Coordinator)
2. **Resolve licence discrepancies** — Naamapadam, Dakshina, Bhasha, WikiAnn with Coordinator
3. **Download P1 Government datasets** — BBMP, GHMC (manual download required)
4. **Inspect BBMP/GHMC schemas** — Build category mapping to 5 contracted categories
5. **Draft annotation guidelines** — For Romanized Telugu/Kannada infrastructure data
6. **Update DEVELOPMENT_PROGRESS.md** — Mark Task 1 complete, Task 2 in progress

---

*This registry is a living document. Update with actual sample counts, quality metrics, and acquisition status as datasets are downloaded and inspected. All licence claims require Coordinator verification before any commercial use.*