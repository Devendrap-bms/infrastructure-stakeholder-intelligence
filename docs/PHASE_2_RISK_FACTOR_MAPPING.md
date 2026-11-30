# Phase 2: Risk Factor Mapping — Project Input to Risk Intelligence

**Project:** Infrastructure Stakeholder Intelligence  
**Date:** 2026-11-29  
**Version:** 1.0  
**Status:** Draft — Awaiting Coordinator Review  

---

## 1. Existing Project Inputs Reviewed

### 1.1 Project Core Fields (`projects` table)
| Field | Type | Description |
|-------|------|-------------|
| `name` | string | Project name |
| `description` | string | Free-text project description |
| `location` | `{lat, lng, address?}` | Geographic coordinates + optional address |
| `startDate` | number (timestamp) | Planned start date |
| `expectedEndDate` | number \| null (timestamp) | Expected completion |
| `status` | `planning` \| `active` \| `completed` \| `cancelled` | Project lifecycle status |

### 1.2 Document Evidence (`documents` table)
| Field | Type | Description |
|-------|------|-------------|
| `documentType` | `DPR` \| `EIA` \| `ESIA` \| `EMP` \| `SIA` \| `feasibility_report` \| `public_hearing_record` | Regulatory document category |
| `verificationStatus` | `unverified` \| `verified` | Explicit human verification (NOT processing status) |
| `metadata` | `{pages?, author?, title?, description?}` | Extracted metadata |
| `processingStatus` | `pending` \| `processing` \| `completed` \| `failed` | ML processing state |

### 1.3 Citizen Feedback (`citizen_feedback` table)
| Field | Type | Description |
|-------|------|-------------|
| `content` | string | Raw text in supported languages |
| `language` | `en` \| `te` \| `te-Latn` \| `kn` \| `kn-Latn` | Language/script |
| `category` | `environmental` \| `social` \| `technical` \| `financial` \| `legal` | ML-classified category |
| `confidence` | number (0-1) | ML classification confidence |
| `entities` | `{locations[], stakeholders[], infrastructureTypes[], dates[]}` | Extracted entities |
| `verificationStatus` | `unverified` \| `verified` | Explicit human verification |

### 1.4 Historical Evidence (`historical_evidence` table)
| Field | Type | Description |
|-------|------|-------------|
| `title` | string | Case/report title |
| `source` | string | PDF URL, report name |
| `content` | string | Full text or excerpt |
| `relatedCategories` | string[] | Concern categories covered |
| `infrastructureTypes` | string[] | Infrastructure types relevant |
| `date` | string \| null | Publication date |

### 1.5 Knowledge Graph Entities (`graph_entities` table)
| Entity Type | Description |
|-------------|-------------|
| `activity` | Project activities (construction, operation) |
| `stakeholder` | People, organizations, communities |
| `location` | Geographic areas, receptors |
| `receptor` | Environmental/social receptors |
| `infrastructure_type` | Type of infrastructure |
| `impact` | Identified impacts |
| `mitigation` | Mitigation measures |

### 1.6 ML Service Contracts (from SHARED_CONTRACTS.md)
- **Language Detection** (`/detect-language`): Returns language + script + confidence
- **Classification** (`/classify`): Returns category (5 classes) + confidence + subcategory
- **Entity Extraction** (`/extract`): Returns locations, stakeholders, infrastructure types, dates
- **Combined Analyze** (`/analyze`): Batch endpoint combining all three

---

## 2. Risk Categories and Proposed Risk Factors

### 2.1 Environmental Risks
| # | Risk Factor | Description | Project Inputs Required | Evidence Sources |
|---|-------------|-------------|------------------------|------------------|
| E1 | Water pollution / contamination | Discharge of pollutants into water bodies | Project description (water-related activities), location (near water bodies), EIA/ESIA documents | DOCUMENTED (EIA, EMP), CITIZEN_VOICE (complaints), PATTERN_INFERRED (ML from feedback) |
| E2 | Air quality degradation | Dust, emissions during construction/operation | Project description, infrastructure type, location (urban/sensitive areas) | DOCUMENTED (EIA), CITIZEN_VOICE, HISTORICAL_ANALOG |
| E3 | Biodiversity / habitat loss | Impact on protected species, forests, wetlands | Location (proximity to protected areas), project description, DPR | DOCUMENTED (EIA, DPR), HISTORICAL_ANALOG |
| E4 | Soil contamination / erosion | Hazardous material handling, earthworks | Project description, infrastructure type, EMP documents | DOCUMENTED (EMP, EIA), PATTERN_INFERRED |
| E5 | Waste management failure | Improper disposal of construction/operational waste | Project description, EMP, waste-related citizen feedback | DOCUMENTED (EMP), CITIZEN_VOICE |
| E6 | Noise / vibration impacts | Construction noise, operational noise affecting communities | Location (proximity to settlements), project description | DOCUMENTED (EIA), CITIZEN_VOICE |
| E7 | Climate vulnerability | Flood, landslide, extreme heat exposure | Location (topography, flood zones), historical climate data | DOCUMENTED (EIA), HISTORICAL_ANALOG |
| E8 | Resource depletion | Groundwater extraction, sand mining, timber | Project description, location, DPR | DOCUMENTED (DPR, EIA), PATTERN_INFERRED |

### 2.2 Social Risks
| # | Risk Factor | Description | Project Inputs Required | Evidence Sources |
|---|-------------|-------------|------------------------|------------------|
| S1 | Land acquisition disputes | Inadequate compensation, forced eviction | Project description, location, SIA documents, citizen feedback | DOCUMENTED (SIA, public_hearing_record), CITIZEN_VOICE |
| S2 | Livelihood displacement | Loss of agriculture, fishing, forest-based livelihoods | Location, project description, SIA, stakeholder entities | DOCUMENTED (SIA), CITIZEN_VOICE, PATTERN_INFERRED |
| S3 | Indigenous / tribal rights violations | Impact on scheduled tribes, forest dwellers | Location (tribal areas), project description, SIA | DOCUMENTED (SIA, FRA compliance), CITIZEN_VOICE |
| S4 | Community health impacts | Disease vectors, pollution exposure, accidents | Location, project description, EIA, citizen health complaints | DOCUMENTED (EIA), CITIZEN_VOICE, HISTORICAL_ANALOG |
| S5 | Social unrest / protests | Opposition from affected communities | Citizen feedback (negative sentiment), public hearing records | CITIZEN_VOICE, DOCUMENTED (public_hearing_record) |
| S6 | Cultural heritage damage | Impact on archaeological, religious sites | Location (heritage sites), project description | DOCUMENTED (EIA, heritage assessment), HISTORICAL_ANALOG |
| S7 | Gender / vulnerable group inequity | Disproportionate impacts on women, elderly, disabled | Stakeholder entities, SIA, citizen feedback | DOCUMENTED (SIA), CITIZEN_VOICE, PATTERN_INFERRED |
| S8 | Labor rights violations | Unsafe conditions, child labor, wage theft | Project description, infrastructure type, citizen feedback | CITIZEN_VOICE, DOCUMENTED (labor audits if available) |

### 2.3 Technical Risks
| # | Risk Factor | Description | Project Inputs Required | Evidence Sources |
|---|-------------|-------------|------------------------|------------------|
| T1 | Design / engineering failure | Structural defects, inadequate design standards | DPR, feasibility_report, infrastructure type | DOCUMENTED (DPR, feasibility), HISTORICAL_ANALOG |
| T2 | Construction quality issues | Substandard materials, poor workmanship | Project status (active), citizen feedback, documents | DOCUMENTED (progress reports), CITIZEN_VOICE, PATTERN_INFERRED |
| T3 | Technology obsolescence / incompatibility | Outdated tech, integration failures | Infrastructure type, project description, DPR | DOCUMENTED (DPR, feasibility), HISTORICAL_ANALOG |
| T4 | Operational reliability failures | Breakdowns, capacity shortfalls, maintenance gaps | Project description, expectedEndDate, infrastructure type | DOCUMENTED (O&M plans), HISTORICAL_ANALOG, PATTERN_INFERRED |
| T5 | Geotechnical / foundation risks | Unstable soil, seismic zone, subsidence | Location, DPR, geotechnical reports | DOCUMENTED (DPR, geotech reports), HISTORICAL_ANALOG |
| T6 | Utility / service disruption | Power, water, telecom interruption during construction | Location, project description, project status | DOCUMENTED (construction plans), CITIZEN_VOICE |
| T7 | Cyber / digital infrastructure risks | SCADA vulnerabilities, data breaches | Infrastructure type (smart infrastructure), project description | DOCUMENTED (security assessments), HISTORICAL_ANALOG |
| T8 | Schedule / sequencing failures | Critical path delays, dependency mismanagement | startDate, expectedEndDate, status, project description | DOCUMENTED (progress reports), PATTERN_INFERRED |

### 2.4 Financial Risks
| # | Risk Factor | Description | Project Inputs Required | Evidence Sources |
|---|-------------|-------------|------------------------|------------------|
| F1 | Cost overrun | Actual cost exceeds approved budget | DPR (original_cost_crore), documents with revised costs, project status | DOCUMENTED (DPR, financial reports), PATTERN_INFERRED |
| F2 | Funding shortfall / delay | Government/private funding not released on time | Project status, startDate, expectedEndDate, financial documents | DOCUMENTED (financial reports), HISTORICAL_ANALOG |
| F3 | Revenue / tariff risk | User charges insufficient for O&M or debt service | Infrastructure type, project description, feasibility_report | DOCUMENTED (feasibility, financial model), HISTORICAL_ANALOG |
| F4 | Contractual / payment disputes | Contractor claims, arbitration, penalties | DPR, contract documents, citizen feedback (if public) | DOCUMENTED (contracts, arbitration records), PATTERN_INFERRED |
| F5 | Economic viability erosion | Demand forecast errors, macroeconomic shifts | Feasibility report, infrastructure type, location | DOCUMENTED (feasibility), HISTORICAL_ANALOG |
| F6 | Corruption / financial irregularity | Bid rigging, inflated costs, fund diversion | Citizen feedback, audit reports, public hearing records | CITIZEN_VOICE, DOCUMENTED (audit reports), PATTERN_INFERRED |
| F7 | Insurance / liability gaps | Uninsured risks, inadequate coverage | Project description, infrastructure type, DPR | DOCUMENTED (insurance docs), HISTORICAL_ANALOG |

### 2.5 Legal and Regulatory Risks
| # | Risk Factor | Description | Project Inputs Required | Evidence Sources |
|---|-------------|-------------|------------------------|------------------|
| L1 | Environmental clearance violations | Non-compliance with EC conditions, expired clearance | EIA/EC documents, project status, compliance reports | DOCUMENTED (EC, compliance reports), CITIZEN_VOICE |
| L2 | Forest / wildlife clearance violations | Diversion without approval, non-compliance | Location (forest land), forest clearance docs, project description | DOCUMENTED (FC, wildlife clearance), HISTORICAL_ANALOG |
| L3 | Land acquisition legal challenges | Litigation, title disputes, FRA non-compliance | SIA, land records, citizen feedback, location | DOCUMENTED (SIA, court orders), CITIZEN_VOICE |
| L4 | Labor law violations | Non-compliance with labor codes, safety regulations | Project description, infrastructure type, citizen feedback | DOCUMENTED (labor audits), CITIZEN_VOICE, PATTERN_INFERRED |
| L5 | Regulatory approval delays | Pending permits, NOCs, statutory clearances | Project status (planning), startDate, document types | DOCUMENTED (permit applications), PATTERN_INFERRED |
| L6 | Contractual / procurement violations | Non-competitive bidding, contract breaches | DPR, contract documents, audit reports | DOCUMENTED (audit, procurement records), PATTERN_INFERRED |
| L7 | Data privacy / RTI non-compliance | Failure to disclose, personal data mishandling | Project description, citizen feedback mechanisms | DOCUMENTED (privacy policies), CITIZEN_VOICE |
| L8 | Inter-agency coordination failures | Overlapping mandates, jurisdictional disputes | Project description, ministry/sector (from PAIMANA), stakeholder entities | DOCUMENTED (inter-agency MOUs), PATTERN_INFERRED, HISTORICAL_ANALOG |

---

## 3. Input-to-Risk Mapping Table

| Project Input | Primary Risk Categories Informed | Specific Factors Supported | Automatic Identification Possible? |
|---------------|----------------------------------|---------------------------|-----------------------------------|
| `project.name` | All (context) | Provides domain keywords for all categories | Yes — keyword matching |
| `project.description` | All | Core input for E1-E8, S1-S8, T1-T8, F1-F7, L1-L8 | Yes — NLP/ML classification + entity extraction |
| `project.location` (lat/lng/address) | Environmental, Social, Technical, Legal | E1, E3, E7, S1, S3, S4, S6, T5, L2, L3 | Yes — GIS overlay with protected areas, flood zones, tribal areas, seismic zones |
| `project.startDate` / `expectedEndDate` | Technical, Financial | T8, F2, F5 | Yes — schedule analysis |
| `project.status` | Technical, Financial, Legal | T8, F1, F2, L5 | Yes — status-based rules |
| `document.documentType` (DPR, EIA, ESIA, EMP, SIA, etc.) | All | Direct evidence for most factors in respective categories | Yes — document type maps to risk categories |
| `document.content` (extracted text) | All | All factors — primary evidence source | Yes — ML classification + extraction |
| `document.verificationStatus` | All | Determines evidenceStrength (verified/unverified) | Yes — schema-enforced |
| `citizen_feedback.content` | Environmental, Social, Legal | E1, E2, E4, E6, S1, S2, S5, S7, L1, L3, L4 | Yes — ML classify + extract |
| `citizen_feedback.category` (ML) | All | Pre-classified into 5 risk categories | Yes — direct mapping |
| `citizen_feedback.entities` | Environmental, Social, Technical | Locations → E1, E3, E7; Stakeholders → S1, S2, S7; InfraTypes → T1, T3, T4 | Yes — entity-to-risk mapping |
| `citizen_feedback.verificationStatus` | All | Determines evidenceStrength | Yes — schema-enforced |
| `historical_evidence.content` | All (analog) | All factors — PATTERN_INFERRED / HISTORICAL_ANALOG | Yes — semantic search + analog mapping |
| `historical_evidence.relatedCategories` | All | Direct category mapping | Yes — exact match |
| `historical_evidence.infrastructureTypes` | Technical, Environmental | Direct infra-type mapping | Yes — exact match |
| `graph_entities` (activities, stakeholders, locations, receptors) | All | Entity relationships → impact pathways | Yes — graph traversal for risk pathways |
| `graph_relationships` (evidence-linked) | All | Causal chains: activity → impact → receptor | Yes — path finding with evidence provenance |

---

## 4. Evidence Requirements

### 4.1 Evidence Provenance Types (from existing schema)
| Provenance | Source Tables | Verification Path | Can Establish Verified Risk? |
|------------|---------------|-------------------|------------------------------|
| `DOCUMENTED` | `documents` | `evidence_verifications` table (explicit human verification) | **Yes** — if verificationStatus = `verified` |
| `CITIZEN_VOICE` | `citizen_feedback` | `evidence_verifications` table (explicit human verification) | **Yes** — if verificationStatus = `verified` |
| `PATTERN_INFERRED` | ML analysis of documents/feedback | Implicit — derived from ML confidence + human review | **No** — always `unverified` for current-project facts |
| `HISTORICAL_ANALOG` | `historical_evidence` | Not verifiable for current project | **No** — always `unverified` for current-project facts |

### 4.2 Minimum Evidence per Risk Factor
| Risk Category | Minimum Evidence for `verified` | Minimum for `unverified` (INSUFFICIENT_DATA acceptable) |
|---------------|----------------------------------|--------------------------------------------------------|
| Environmental | Verified EIA/EMP document + verification record | Unverified EIA, citizen complaint, or historical analog |
| Social | Verified SIA/public hearing + verification record | Unverified SIA, citizen feedback, historical analog |
| Technical | Verified DPR/feasibility/geotech + verification record | Unverified technical docs, citizen reports, historical analog |
| Financial | Verified DPR/financial model/audit + verification record | Unverified financial docs, historical analog |
| Legal/Regulatory | Verified clearance/permit/court order + verification record | Unverified applications, citizen reports, historical analog |

### 4.3 Evidence Verification Rules (Enforced by Schema)
1. **Processing ≠ Verification**: `processingStatus: "completed"` does NOT imply `verificationStatus: "verified"`
2. **Explicit Verification Required**: Entry in `evidence_verifications` table is the single source of truth
3. **Historical Evidence**: Can never be `verified` for current-project facts (schema enforces this)
4. **Cross-Project Isolation**: Document and citizen feedback evidence must belong to same project

---

## 5. Automatic vs Human-Assisted Assessment

### 5.1 Fully Automatic (System-Generated)
| Assessment | Method | Output |
|------------|--------|--------|
| Project keyword → risk category mapping | NLP on `project.description` + `documentType` | Candidate risk factors with `PATTERN_INFERRED` provenance |
| GIS overlay (location → environmental/social sensitivity) | Spatial join with protected areas, flood zones, tribal areas | Risk factors with `DOCUMENTED` provenance if spatial data is verified |
| ML classification of citizen feedback | `/classify` endpoint → category + confidence | Risk factors with `CITIZEN_VOICE` provenance |
| Entity extraction → stakeholder/location mapping | `/extract` endpoint → entities | Graph entities for risk pathway construction |
| Historical analog matching | Semantic search on `historical_evidence` | Risk factors with `HISTORICAL_ANALOG` provenance |
| Schedule risk from dates | Rule: `expectedEndDate - startDate < threshold` → T8 | Risk factor with `PATTERN_INFERRED` provenance |

### 5.2 Human-Assisted (Analyst/Planner Required)
| Assessment | Why Human Required | Output |
|------------|-------------------|--------|
| Likelihood (1-5) assignment | Heuristic prioritization, not probability; requires domain judgment | `likelihood` value — **cannot be auto-assigned** |
| Impact (1-5) assignment | Heuristic prioritization, requires context of receptors | `impact` value — **cannot be auto-assigned** |
| Exposure (1-5) assignment | Heuristic prioritization, requires stakeholder analysis | `exposure` value — **cannot be auto-assigned** |
| Evidence verification | Explicit factual verification (not ML confidence) | `evidence_verifications` record → `verified` status |
| Risk status transitions | Governance decision (ACCEPTED/REJECTED/UNRESOLVED) | `updateRiskStatus` mutation |
| Mitigation approval/rejection | Cost-benefit, feasibility, stakeholder acceptance | `approveMitigation` / `rejectMitigation` |
| Mitigation implementation evidence | Physical verification of implementation | `implementMitigation` with same-project evidence |
| Residual risk assessment | Requires ASSESSED effectiveness (not yet achievable) | `assessResidualRisk` |

### 5.3 Critical Rule: Never Auto-Assign Likelihood/Impact/Exposure
- The existing schema makes all three factors **optional** (`v.optional`)
- If ANY factor is missing → `inherentRiskScore = null` → `riskLevel = "INSUFFICIENT_DATA"`
- **Auto-assignment of these scales is prohibited** — they represent heuristic prioritization judgments, not computed values
- ML confidence scores (0-1) are **not** substitutes for 1-5 heuristic scales

---

## 6. Missing-Data Handling

### 6.1 INSUFFICIENT_DATA Protocol (Existing Implementation)
| Condition | Result |
|-----------|--------|
| `likelihood` undefined OR `impact` undefined OR `exposure` undefined | `inherentRiskScore = null`, `riskLevel = "INSUFFICIENT_DATA"` |
| All three factors present | `inherentRiskScore = likelihood × impact × exposure` (1-125), `riskLevel` from thresholds |
| Evidence unverified | `evidenceStrength = "unverified"`, `verificationStatus = "unverified"` — risk still created but flagged |
| No evidence reference | `identifyRisk` **rejects** — evidenceRef is required |

### 6.2 Missing Project Input Handling
| Missing Input | Affected Risk Factors | Fallback / Handling |
|---------------|----------------------|---------------------|
| No `project.description` | All — reduces keyword/ML signal | Rely on documents, citizen feedback, historical analogs |
| No `location` (lat/lng) | E1, E3, E7, S1, S3, S4, S6, T5, L2, L3 | Cannot run GIS overlays; mark affected factors as data gaps |
| No documents uploaded | All — loses primary `DOCUMENTED` evidence | Use citizen feedback, historical analogs; mark as evidence gap |
| No citizen feedback | S1, S2, S5, S7, E1, E2, E4, E6, L1, L3, L4 | Rely on documents, historical; mark as evidence gap |
| No historical evidence loaded | All (analog pathway) | Load PAIMANA/other historical data; this is a Phase 2 deliverable |

### 6.3 Missing Evidence Handling in Risk Creation
```typescript
// From risk.ts identifyRisk handler:
if (likelihood === undefined || impact === undefined || exposure === undefined) {
  inherentRiskScore = null;
  riskLevel = "INSUFFICIENT_DATA";
}
// Risk is STILL CREATED with evidence — just unscored
// getPrioritizedRisks returns scored risks first, then INSUFFICIENT_DATA risks
```

### 6.4 Documentation of Missing Data
- Every risk with `INSUFFICIENT_DATA` must have audit trail noting which factors are missing
- `addEvidence` can later supply missing factors → re-score possible (but requires new risk identification or explicit update)
- Mitigation `missingCoverage` field explicitly flags categories without project mitigations

---

## 7. Implementation Recommendations

### 7.1 Phase 2A: Data Pipeline (ML Service → Convex)
1. **Document Processing Pipeline**
   - Upload → Convex storage → text extraction → ML `/analyze` → create `documents` + `citizen_feedback` (if public hearing) records
   - Output: Populated `documents` with `category`, `entities`, `processingStatus: "completed"`

2. **Citizen Feedback Pipeline**
   - Submit → language detection → classification → entity extraction → create `citizen_feedback` record
   - Output: Populated `citizen_feedback` with `category`, `entities`, `processingStatus: "completed"`

3. **Historical Evidence Ingestion**
   - Parse PAIMANA Karnataka extraction output (JSONL/CSV)
   - Transform `ProjectRecord` → `historical_evidence` records
   - Map `sector` → `infrastructureTypes`, `report_section` → `relatedCategories`
   - Output: Populated `historical_evidence` table

### 7.2 Phase 2B: Automatic Risk Identification Engine
1. **Candidate Risk Generator** (Convex mutation or scheduled task)
   - Input: Project ID
   - For each document in project:
     - Use `documentType` + ML `category` → propose risk factors from mapping table
     - Create `PATTERN_INFERRED` risk candidates with `likelihood/impact/exposure = undefined`
   - For each citizen feedback:
     - Use ML `category` + `entities` → propose risk factors
     - Create `CITIZEN_VOICE` risk candidates
   - For each historical analog (semantic search):
     - Match `infrastructureTypes` + `relatedCategories` → propose risk factors
     - Create `HISTORICAL_ANALOG` risk candidates

2. **Risk Clustering / Deduplication**
   - Group candidates by `(category, entityId, stakeholderId, locationId)`
   - Merge evidence items into single risk record
   - Preserve provenance diversity (multiple evidence types per risk)

3. **Human Review Queue**
   - All auto-generated risks enter as `status: "PENDING_REVIEW"`, `riskLevel: "INSUFFICIENT_DATA"`
   - Analyst assigns likelihood/impact/exposure → auto-calculates score
   - Analyst verifies evidence → creates `evidence_verifications` records

### 7.3 Phase 2C: Evidence Verification Workflow
1. **Verification UI** (Dev 3 — Phase 7+)
   - List unverified evidence items per risk
   - Analyst clicks "Verify" → creates `evidence_verifications` record
   - System auto-updates `evidence_items.verificationStatus` and `evidenceStrength`

2. **Verification Rules Engine**
   - Document: verified only if `evidence_verifications` entry exists
   - Citizen feedback: verified only if `evidence_verifications` entry exists
   - Historical: never verified for current project (schema-enforced)

### 7.4 Integration Points with Existing Contracts
- **Use existing `identifyRisk` mutation** — do not create new risk creation path
- **Use existing `addEvidence` mutation** — for additional evidence on auto-generated risks
- **Use existing `suggestMitigations`** — category-based, project-isolated
- **Use existing `getPrioritizedRisks`** — handles `INSUFFICIENT_DATA` separation
- **Do NOT modify `risk_scales` table** — it's per-project, not per-risk (legacy; risks have inline factors)

---

## 8. Questions and Blockers Requiring Coordinator Approval

### 8.1 Architectural Decisions
| # | Question | Recommendation | Decision Needed |
|---|----------|----------------|-----------------|
| Q1 | Where does automatic risk candidate generation run? | **Option A**: Convex scheduled function (cron) per project<br>**Option B**: ML service batch job → calls Convex mutations<br>**Option C**: On-demand mutation `generateRiskCandidates(projectId)` | Coordinator to choose based on ops preference |
| Q2 | Should auto-generated risks auto-create `evidence_items`? | **Yes** — same transaction as `identifyRisk`; provenance = `PATTERN_INFERRED`/`CITIZEN_VOICE`/`HISTORICAL_ANALOG` | Confirm — follows existing pattern |
| Q3 | How to handle duplicate risk candidates across evidence sources? | **Merge** by `(category, entityId, stakeholderId, locationId)` with combined evidence | Confirm merge strategy |
| Q4 | Should `risk_scales` table be deprecated? | **Yes** — risks now have inline optional factors; `risk_scales` is per-project legacy | Confirm deprecation |

### 8.2 Data Quality & Scope
| # | Question | Recommendation | Decision Needed |
|---|----------|----------------|-----------------|
| Q5 | Minimum evidence threshold for auto-risk creation? | **At least 1 evidence item** (document, feedback, or historical) — matches `identifyRisk` requirement | Confirm |
| Q6 | PAIMANA historical data: global or project-scoped? | **Global** (`historical_evidence` has no `projectId`) — matches schema | Confirm — already implemented |
| Q7 | ML confidence threshold for auto-classification? | **≥ 0.7** for category assignment; below = `unclassified` → human review | Coordinator + Dev 2 (Akshay) to set |
| Q8 | Entity extraction confidence threshold? | **≥ 0.6** for entity inclusion; attach confidence to graph_entities | Coordinator + Dev 2 to set |

### 8.3 Process & Governance
| # | Question | Recommendation | Decision Needed |
|---|----------|----------------|-----------------|
| Q9 | Who assigns likelihood/impact/exposure? | **Analyst/Planner role** (not admin-only) — per existing authorization matrix | Confirm role mapping |
| Q10 | Auto-risk generation frequency? | **On document upload completion** + **daily batch** for new feedback/historical | Confirm trigger strategy |
| Q11 | Risk candidate expiration? | **No expiration** — remain `PENDING_REVIEW` until human action; `requestAdditionalEvidence` available | Confirm |
| Q12 | Audit trail for auto-generated risks? | **Yes** — `auditTrail` action = `"identified"` with `performedBy = "system:<pipeline-name>"` | Confirm system user pattern |

### 8.4 Technical Dependencies
| # | Blocker | Owner | Status |
|---|---------|-------|--------|
| B1 | ML Service `/analyze` endpoint production-ready | Dev 2 (Akshay) | Phase 1 — verify |
| B2 | Document text extraction (PDF → text) in Route Handlers | Dev 3 (Lucky) | Phase 3+ — not yet |
| B3 | PAIMANA Karnataka historical data loaded | Dev 2 (Akshay) | This Phase — extraction script ready |
| B4 | Semantic search on `historical_evidence` (vector embeddings) | Dev 1 (Coordinator) | Phase 4 — pending |
| B5 | Frontend review queue for `PENDING_REVIEW` risks | Dev 3 (Lucky) | Phase 7+ — not yet |

---

## 9. Summary of Key Principles (Non-Negotiable)

1. **Never auto-assign likelihood/impact/exposure** — these are human heuristic judgments
2. **Never treat ML confidence as verification** — `verificationStatus` requires explicit `evidence_verifications` record
3. **Never use historical evidence as verified current-project fact** — schema enforces `unverified`
4. **Never allow cross-project evidence leakage** — schema enforces project isolation for documents/feedback
5. **Always preserve INSUFFICIENT_DATA** — missing factors = null score = explicit flag, not zero
6. **Always derive evidenceStrength/verificationStatus from source record** — not caller-supplied (schema-enforced in `addEvidence`)
7. **Always use existing Convex mutations** — `identifyRisk`, `addEvidence`, `updateRiskStatus`, etc.
8. **Mitigation effectiveness always PROVISIONAL** — no quantitative validation method exists yet

---

## 10. Next Steps (Upon Coordinator Approval)

1. **Coordinator reviews and approves** this mapping document
2. **Dev 2 (Akshay)**: Finalize ML `/analyze` endpoint, load PAIMANA historical data
3. **Dev 1 (Coordinator)**: Implement `generateRiskCandidates` mutation + scheduled trigger
4. **Dev 1 (Coordinator)**: Implement evidence verification workflow helpers
5. **Dev 3 (Lucky)**: Phase 7+ — build review queue UI for `PENDING_REVIEW` risks with INSUFFICIENT_DATA handling

---

*Document created per Phase 2 Task 1 requirements. No source code modified. No schema changes proposed. All mappings derived from existing implementation in `convex/schema.ts`, `convex/projects.ts`, `convex/risk.ts`, `convex/risk.test.ts`, and `docs/SHARED_CONTRACTS.md`.*