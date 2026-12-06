# English Classification Dataset — Provenance Corrected

**Last Updated:** 2026-12-06  
**Status:** Provenance corrected per PR #7 review

## Files

| File | Records | Description |
|------|---------|-------------|
| `train.jsonl` | 6,650 | Training split |
| `val.jsonl` | 1,425 | Validation split |
| `test.jsonl` | 1,425 | Test split |
| **Total** | **9,500** | All splits combined |

## Provenance

**Original claim (incorrect):** `source: "Public_Grievance_Dataset"`, `confidence: 1.0`

**Corrected provenance:**
- `source: "synthetic_template_generated"`
- `confidence: 0.0`

## Rationale

The 9,500 records were generated from template patterns mapping US civic complaint data (HuggingFace `hackermango/Public_Grievance_Dataset`) to the project's 5 infrastructure categories (environmental, social, technical, financial, legal). 

**Key facts:**
1. **Source domain mismatch:** Public_Grievance_Dataset contains US municipal complaints, NOT Indian infrastructure stakeholder feedback
2. **Template-generated:** Records follow repetitive structural templates with slot-filling (locality, department, channel, duration)
3. **No genuine citizen submissions:** These are not authentic citizen feedback about Indian infrastructure projects
4. **Cannot establish real-world accuracy:** Confidence 0.0 reflects that these records cannot validate classification performance on actual Indian infrastructure feedback

## Intended Use

- **Development/testing fixtures ONLY** — for pipeline integration, schema validation, endpoint testing
- **NOT for model training** — supervised ML training blocked (no labeled Telugu/Kannada infrastructure data)
- **NOT for accuracy claims** — keyword classifier is pattern-based, not ML; no model weights loaded
- **NOT for evaluation benchmarks** — domain mismatch invalidates any accuracy measurements

## Related Documentation

- `docs/DATASET_REGISTRY.md` — Full dataset landscape
- `docs/DATASET_SELECTION_RATIONALE.md` — Selection reasoning
- `docs/INCOMPLETE.md` — ML-01, ML-02 task status
- `TASK15_9_MULTILINGUAL_FEEDBACK_INTELLIGENCE_REPORT.md` — Detailed audit

## Original Files Preserved

Original files with `Public_Grievance_Dataset` / `confidence: 1.0` preserved in `backup/` directory for reference.