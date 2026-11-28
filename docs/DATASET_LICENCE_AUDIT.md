# Dataset Licence Evidence and Redistribution Audit

**Project:** Infrastructure Stakeholder Intelligence  
**Owner:** Developer 2 (Akshay)  
**Date:** 2026-11-28  
**Branch:** feat/Akshay/ml-setup  
**Status:** Evidence Collection Complete — No Redistribution Authorized

---

## Executive Summary

All four locally downloaded P1 datasets have **unresolved licence discrepancies** between their Hugging Face dataset cards, loading scripts, and official source repositories. **No dataset is cleared for redistribution** (GitHub upload or sharing) without explicit verification of the exact downloaded release terms and resolution of conflicting licence statements.

| Dataset | HF Card Licence | Loading Script / Official Repo | Conflict | Redistribution Status |
|---------|----------------|-------------------------------|----------|----------------------|
| Naamapadam | CC0 | CC-BY-NC-4.0 (loading script) | **Direct conflict** | UNRESOLVED |
| Dakshina | Unknown / Previously Apache-2.0 | CC BY-SA 4.0 (Google Research repo) | **Card vs Repo** | UNRESOLVED |
| Bhasha-Abhijnaanam | CC0 (for packaging only) | Source datasets retain own licences | **Scope limitation** | CONDITIONAL |
| WikiAnn | Unknown (HF) | Apache-2.0 (original PAN-X repo) | **Card vs Source** | UNRESOLVED |

---

## Dataset-by-Dataset Findings

### 1. Naamapadam

**Local Files:**
- `ml-service/data/raw/hf/naamapadam_te/te_train.json` (147 MB, 507,741 records)
- `ml-service/data/raw/hf/naamapadam_te/te_val.json` (0.8 MB, 2,700 records)
- `ml-service/data/raw/hf/naamapadam_te/te_test.json` (0.25 MB, 847 records)
- `ml-service/data/raw/hf/naamapadam_kn/kn_train.json` (134 MB, 471,763 records)
- `ml-service/data/raw/hf/naamapadam_kn/kn_val.json` (0.67 MB, 2,381 records)
- `ml-service/data/raw/hf/naamapadam_kn/kn_test.json` (0.27 MB, 1,019 records)

**Exact Download Source:**
- HF Repo: `ai4bharat/naamapadam`
- Download method: `datasets.load_dataset("ai4bharat/naamapadam")` via Hugging Face `datasets` library
- Download date: 2026-11-25 to 2026-11-26

**Official Licence Evidence:**

| Source | Licence Claimed | Evidence |
|--------|----------------|----------|
| HF Dataset Card | `cc0-1.0` (CC0) | "AI4Bharat has waived all copyright and related or neighboring rights to Naamapadam data" |
| Loading Script (`naamapadam.py`) | `Creative Commons Attribution-NonCommercial 4.0 International Public License` (CC-BY-NC-4.0) | `_LICENSE = "Creative Commons Attribution-NonCommercial 4.0 International Public License"` in source code |
| Citation Requirement | Attribution required | "Users should cite the following article (Arnav Mhaske et al., 2022)" |

**Conflict Analysis:**
- **Direct contradiction**: HF metadata says CC0 (no rights reserved), loading script says CC-BY-NC-4.0 (attribution required, non-commercial only)
- The loading script is the authoritative source for the dataset's programmatic distribution
- The HF card may reflect an intent that was not implemented in the actual release code

**Source-Data Restrictions:**
- If CC-BY-NC-4.0 applies: **Non-commercial use only** — blocks commercial redistribution
- If CC0 applies: Attribution requested but not legally required for the compilation
- Underlying source text (Wikipedia/other corpora) may have separate restrictions

**Attribution Obligations:**
- At minimum: Cite Mhaske et al. 2022 paper
- If CC-BY-NC-4.0: Must include licence notice, attribute AI4Bharat, no commercial use

**Redistribution Status:** **UNRESOLVED** — Cannot determine which licence governs the exact downloaded release without publisher clarification.

---

### 2. Dakshina

**Local Files:**
- `ml-service/data/raw/hf/dakshina/google-dakshina.csv` (39 MB, 128,825 rows)

**Exact Download Source:**
- HF Repo: `google/dakshina`
- Download method: `datasets.load_dataset("google/dakshina")` via Hugging Face `datasets` library
- Download date: 2026-11-25 to 2026-11-26

**Official Licence Evidence:**

| Source | Licence Claimed | Evidence |
|--------|----------------|----------|
| Google Research GitHub Repo | CC BY-SA 4.0 | "The Dakshina dataset is licensed under CC BY-SA 4.0" — [github.com/google-research-datasets/dakshina](https://github.com/google-research-datasets/dakshina) |
| HF Dataset Card | Not accessible (401) | Previously misidentified as Apache-2.0 in project docs |
| External Data Disclaimer | "As Is" without warranty | "External data is provided 'As Is' without any warranty, express or implied" |

**Conflict Analysis:**
- Project documentation previously claimed Apache-2.0 (incorrect)
- Official Google Research repository clearly states **CC BY-SA 4.0**
- ShareAlike requirement means derivative works must be licensed under same or compatible licence

**Source-Data Restrictions:**
- Parallel corpus from existing sources (Wikipedia, etc.) — underlying text may have separate licences
- Google Research disclaims warranties on external data
- CC BY-SA 4.0 requires **ShareAlike** — any redistribution must use CC BY-SA 4.0 or later/compatible

**Attribution Obligations:**
- Attribute Google Research / Dakshina dataset
- Include CC BY-SA 4.0 licence notice
- ShareAlike: Derivatives must be CC BY-SA 4.0+

**Redistribution Status:** **UNRESOLVED** — HF card not accessible to verify exact release terms; official repo says CC BY-SA 4.0 but downloaded HF release may differ.

---

### 3. Bhasha-Abhijnaanam

**Local Files:**
- `ml-service/data/raw/hf/bhasha_abhijnaanam/bhasha-abhijnaanam.json` (66 MB, 88,014 records)
- `ml-service/data/raw/hf/bhasha-abhijnaanam/data-00000-of-00001.arrow` (34 MB, HF Arrow format)
- `ml-service/data/raw/hf/bhasha/bhasha-abhijnaanam.zip` (11 MB, raw download)

**Exact Download Source:**
- HF Repo: `ai4bharat/bhasha-abhijnaanam`
- Download method: `datasets.load_dataset("ai4bharat/bhasha-abhijnaanam")` via Hugging Face `datasets` library
- Download date: 2026-11-25 to 2026-11-26

**Official Licence Evidence:**

| Source | Licence Claimed | Evidence |
|--------|----------------|----------|
| HF Dataset Card | CC0 (for packaging of manually collected data only) | "We license the actual packaging of manually collected data under the Creative Commons CC0 license ('no rights reserved')" — [HF card](https://huggingface.co/datasets/ai4bharat/Bhasha-Abhijnaanam) |
| HF Dataset Card | Source datasets retain own licences | "We do not own any of the text from which this data has been extracted. Existing source datasets (Dakshina, Flores-200) retain their own licenses." |
| Local `dataset_info.json` | Empty string (`"license": ""`) | No licence field populated in downloaded metadata |

**Conflict Analysis:**
- CC0 applies **only to AI4Bharat's compilation/packaging rights** — not to underlying source text
- Source datasets include Dakshina (CC BY-SA 4.0) and Flores-200 (various)
- The exact downloaded release contains mixed provenance records with different upstream licences
- `dataset_info.json` has empty licence field — no machine-readable licence in the release

**Source-Data Restrictions:**
- Each record has a `source` field indicating provenance (Dakshina, Flores-200, manual)
- Dakshina-sourced records: CC BY-SA 4.0 (ShareAlike)
- Flores-200 records: Various (need per-source verification)
- Manually collected records: CC0 (only AI4Bharat's rights waived)

**Attribution Obligations:**
- For Dakshina-sourced records: Attribute Google Research, CC BY-SA 4.0
- For Flores-200 records: Per Flores-200 licence terms
- For manual records: CC0 (no legal requirement, citation requested)

**Redistribution Status:** **CONDITIONAL — REQUIREMENTS IDENTIFIED** — Redistribution possible only with per-record provenance tracking and compliance with each source dataset's licence. Not a blanket CC0 release.

---

### 4. WikiAnn (PAN-X)

**Local Files:**
- `ml-service/data/raw/hf/wikiann/te/train-00000-of-00001.parquet` (88 KB, 1,000 records)
- `ml-service/data/raw/hf/wikiann/te/validation-00000-of-00001.parquet` (86 KB, 1,000 records)
- `ml-service/data/raw/hf/wikiann/te/test-00000-of-00001.parquet` (87 KB, 1,000 records)
- `ml-service/data/raw/hf/wikiann/kn/train-00000-of-00001.parquet` (15 KB, 100 records)
- `ml-service/data/raw/hf/wikiann/kn/validation-00000-of-00001.parquet` (16 KB, 100 records)
- `ml-service/data/raw/hf/wikiann/kn/test-00000-of-00001.parquet` (14 KB, 100 records)

**Exact Download Source:**
- HF Repo: `wikiann` (also `unimelb-nlp/wikiann`, `SEACrowd/wikiann`)
- Download method: `datasets.load_dataset("wikiann")` via Hugging Face `datasets` library
- Download date: 2026-11-25 to 2026-11-26
- Format: Parquet (HF Arrow/Parquet conversion)

**Official Licence Evidence:**

| Source | Licence Claimed | Evidence |
|--------|----------------|----------|
| HF Dataset Card (`unimelb-nlp/wikiann`) | `unknown` | Metadata section shows "license: unknown" |
| Original PAN-X Repo (`afshinrahimi/mmner`) | Apache-2.0 | GitHub repo license: Apache-2.0 — [github.com/afshinrahimi/mmner](https://github.com/afshinrahimi/mmner) |
| SEACrowd Version (`SEACrowd/wikiann`) | Apache-2.0 | HF dataset card explicitly lists `apache-2.0` |
| TensorFlow Datasets | Not explicitly stated | Source code references PAN-X repo (Apache-2.0) |

**Conflict Analysis:**
- HF `wikiann` / `unimelb-nlp/wikiann` card: **Licence unknown** — no licence declared
- Original PAN-X source (Rahimi et al. 2019): **Apache-2.0** on GitHub
- SEACrowd repackaging: **Apache-2.0**
- The downloaded `wikiann` dataset may be a different packaging than SEACrowd or original PAN-X

**Source-Data Restrictions:**
- Source: Wikipedia articles — Wikipedia text is CC BY-SA 3.0 / GFDL
- PAN-X annotations: Apache-2.0 (if from original repo)
- If downloaded HF version differs from SEACrowd/PAN-X: Licence unknown

**Attribution Obligations:**
- If Apache-2.0: Include licence notice, attribute Rahimi et al. 2019
- Wikipedia source text: CC BY-SA 3.0 attribution requirements

**Redistribution Status:** **UNRESOLVED** — The exact `wikiann` HF repo downloaded has no declared licence. Cannot assume Apache-2.0 without verifying the specific release provenance.

---

## Evidence Matrix

| Dataset | Exact Revision | Official Licence Evidence | Source-Data Restrictions | Attribution Obligations | Redistribution Status |
|---------|----------------|---------------------------|-------------------------|------------------------|----------------------|
| **Naamapadam** | HF `ai4bharat/naamapadam` (default revision, downloaded 2026-11-25/26) | **Conflict**: HF card = CC0; Loading script = CC-BY-NC-4.0 | Unknown — depends on which licence governs | Cite Mhaske et al. 2022; if CC-BY-NC-4.0: full attribution + non-commercial | **UNRESOLVED** |
| **Dakshina** | HF `google/dakshina` (default revision, downloaded 2026-11-25/26) | Google Research repo = CC BY-SA 4.0; HF card inaccessible | Underlying parallel sources may have separate licences; "As Is" disclaimer | Attribute Google Research; CC BY-SA 4.0 notice; ShareAlike | **UNRESOLVED** |
| **Bhasha-Abhijnaanam** | HF `ai4bharat/bhasha-abhijnaanam` (default revision, downloaded 2026-11-25/26) | CC0 for packaging only; source datasets retain own licences | Per-record: Dakshina (CC BY-SA 4.0), Flores-200 (various), Manual (CC0) | Per-source: Dakshina → Google Research + CC BY-SA 4.0; Flores-200 → per Flores; Manual → citation | **CONDITIONAL** — Requirements identified, per-record tracking needed |
| **WikiAnn** | HF `wikiann` (default revision, downloaded 2026-11-25/26) | HF card = unknown; PAN-X source = Apache-2.0; SEACrowd = Apache-2.0 | Wikipedia source = CC BY-SA 3.0; Annotations = ? | If Apache-2.0: Rahimi et al. 2019; Wikipedia: CC BY-SA 3.0 | **UNRESOLVED** |

---

## Conflicting Licence Statements Summary

| Dataset | Statement A | Source A | Statement B | Source B | Resolution Needed |
|---------|------------|----------|-------------|----------|-------------------|
| Naamapadam | CC0 | HF Dataset Card | CC-BY-NC-4.0 | Loading Script (`naamapadam.py`) | Publisher clarification on which governs the release |
| Dakshina | Apache-2.0 (historical claim) | Project docs (incorrect) | CC BY-SA 4.0 | Google Research GitHub Repo | Confirm HF release matches repo licence |
| Bhasha-Abhijnaanam | CC0 (blanket) | Misinterpretation of HF card | CC0 for packaging only; sources retain licences | HF Card (qualified) | Already clarified — scope limited to compilation |
| WikiAnn | MIT (historical claim) | Project docs (incorrect) | Unknown / Apache-2.0 | HF Card / PAN-X Repo | Verify which HF repo was downloaded and its licence |

---

## Redistribution Risks

| Risk | Datasets Affected | Impact |
|------|------------------|--------|
| **Non-commercial restriction** | Naamapadam (if CC-BY-NC-4.0 governs) | CC-BY-NC-4.0 prohibits commercial use; GitHub hosting of raw data may violate |
| **ShareAlike requirement** | Dakshina (CC BY-SA 4.0 per Google repo), Bhasha (Dakshina-sourced records) | CC BY-SA 4.0 requires derivatives to carry same licence; incompatible with proprietary/closed redistribution |
| **Unknown licence** | WikiAnn (HF `wikiann`), Bhasha (empty `dataset_info.json`) | Legal uncertainty; cannot safely redistribute |
| **Mixed provenance** | Bhasha-Abhijnaanam | Per-record licence compliance required; complex |
| **Underlying source rights** | All datasets | Wikipedia, Flores-200, other corpora have separate terms |

---

## Required Follow-Up from Dataset Publishers

1. **Naamapadam (AI4Bharat):** Clarify whether the HF release is governed by CC0 (card) or CC-BY-NC-4.0 (loading script). Provide authoritative licence for the exact downloaded revision.

2. **Dakshina (Google Research):** Confirm the HF `google/dakshina` release carries the same CC BY-SA 4.0 licence as the GitHub repository. Make HF card accessible or add licence metadata.

3. **Bhasha-Abhijnaanam (AI4Bharat):** Populate `dataset_info.json` licence field. Provide machine-readable per-record provenance (source field) and corresponding licence mapping.

4. **WikiAnn (HF `wikiann` maintainers / unimelb-nlp):** Declare licence in HF dataset card metadata. Clarify relationship to PAN-X (Apache-2.0) and SEACrowd (Apache-2.0) versions.

---

## Final Recommendation for GitHub Sharing

| Dataset | Recommendation | Rationale |
|---------|----------------|-----------|
| **Naamapadam** | **DO NOT UPLOAD** | CC-BY-NC-4.0 in loading script blocks commercial/GitHub use; conflict unresolved |
| **Dakshina** | **DO NOT UPLOAD** | CC BY-SA 4.0 ShareAlike requires derivative compatibility; HF card unverified |
| **Bhasha-Abhijnaanam** | **DO NOT UPLOAD (raw)** | CONDITIONAL — Redistribution only possible with per-record provenance tracking and compliance with each source dataset's licence (Dakshina: CC BY-SA 4.0, Flores-200: various, Manual: CC0). Empty `dataset_info.json` licence field. |
| **WikiAnn** | **DO NOT UPLOAD** | HF card shows "unknown" licence; cannot assume Apache-2.0 without verification |

**Alternative approach for team sharing:**
- Share **dataset manifests** (file lists, checksums, record counts, schema)
- Share **preprocessing scripts** (not raw data)
- Document **exact download commands** for reproducibility
- Keep raw datasets **local only** until licence verification complete

---

## Evidence Remaining Unavailable

1. **Naamapadam:** Authoritative statement from AI4Bharat on which licence (CC0 vs CC-BY-NC-4.0) governs the HF release
2. **Dakshina:** Accessible HF dataset card with licence metadata for `google/dakshina`
3. **Bhasha-Abhijnaanam:** Machine-readable per-record licence mapping; populated `dataset_info.json` licence field
4. **WikiAnn:** Licence declaration on HF `wikiann` / `unimelb-nlp/wikiann` dataset cards; confirmation of which version was downloaded

---

## Conclusion

**No raw dataset is currently cleared for GitHub upload or team redistribution.** All four P1 datasets require publisher clarification on their exact release licences. The project should proceed with:
1. Local-only dataset retention
2. Manifest and preprocessing script sharing
3. Formal licence verification requests to dataset publishers
4. Developer 1 approval before any redistribution decision

---

*This audit is dataset research and documentation only. Developer 1 retains approval authority for redistribution and storage decisions.*