# PAIMANA Historical Evidence Dataset — Redistribution Corrected

**Last Updated:** 2026-12-06  
**Status:** PDF and raw extracted text removed from public PR scope per PR #7 review

## Files in Repository (Public Scope)

| File | Records | Description |
|------|---------|-------------|
| `processed/karnataka_projects.jsonl` | 30 | Structured factual records with provenance |
| `processed/karnataka_projects.csv` | 30 | Same data in CSV format |
| `processed/extraction_summary.json` | 1 | Extraction metadata |
| `processed/manual_verification_required.csv` | — | Items needing human review |

## Files REMOVED from Public Scope (Preserved Locally)

| File | Reason |
|------|--------|
| `raw/PAIMANA_October_2026.pdf` | Official PAIMANA terms do not clearly authorize redistribution of complete PDF and all embedded material |
| `processed/PAIMANA_October_2026_raw.txt` | Full raw extracted report text — same redistribution concern |

**Local copies preserved** at `ml-service/data/external/paimana/raw/PAIMANA_October_2026.pdf` and `ml-service/data/external/paimana/processed/PAIMANA_October_2026_raw.txt` — not deleted, only removed from git tracking.

## Structured Records Provenance

Each JSONL record contains:
- `report_name`: "PAIMANA_October_2026"
- `report_month`: "2026-10"
- `pdf_page`: Source page number
- `report_section`: Section within report (e.g., "Completed Projects During Month", "Newly Added Projects")
- `project_serial_number`: Sequential within section
- `project_code`: Agency code when available
- `project_name`: Full project name
- `state`: "Karnataka" (all extracted records)
- `agency`: Implementing agency
- `ministry`: Ministry when listed
- `source_text`: Exact PDF text span the record was extracted from
- `extraction_status`: "extracted"

**Accuracy:** Structured records extracted via automated PDF text extraction with layout mode. Each record preserves source text for verification. Field values may be `null` where PDF did not contain the data (e.g., approval dates, cost revisions).

## Retention Policy

- Structured factual records retained with full source attribution (report month, page references, provenance)
- No claim of redistribution rights for original PDF or full raw text
- Original source files preserved locally for reference and re-extraction if needed

## Related Documentation

- `docs/DATASET_REGISTRY.md` — Dataset landscape
- `docs/INCOMPLETE.md` — PAIMANA portal accessibility status
- `TASK15_6A_DATASET_AUDIT_REPORT.md` — Dataset audit details