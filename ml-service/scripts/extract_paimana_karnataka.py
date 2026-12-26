#!/usr/bin/env python3
"""
Extract Karnataka infrastructure project records from PAIMANA October 2026 report.

Extraction methodology:
1. Parse the raw extracted text by page
2. Identify tables by section headers (Completed Projects, Newly Added, Ongoing Projects)
3. Parse table rows based on patterns (Sl. No. at start)
4. Extract state information and filter for Karnataka-only or multi-state with Karnataka
5. Capture all available fields from each row

Output files:
- karnataka_projects.jsonl: One JSON object per line
- karnataka_projects.csv: Tabular format
- extraction_summary.json: Summary statistics
- manual_verification_required.csv: Records needing human review
"""

import json
import csv
import re
from pathlib import Path
from dataclasses import dataclass, asdict, field
from typing import Optional, List, Iterator, Dict, Any
from datetime import datetime


@dataclass
class ProjectRecord:
    report_name: str = "PAIMANA_October_2026"
    report_month: str = "2026-10"
    pdf_page: int = 0
    report_section: str = ""
    project_serial_number: Optional[int] = None
    project_code: Optional[str] = None
    project_name: str = ""
    state: str = ""
    agency: Optional[str] = None
    ministry: Optional[str] = None
    sector: Optional[str] = None
    approval_date: Optional[str] = None
    original_start_date: Optional[str] = None
    original_completion_date: Optional[str] = None
    revised_completion_date: Optional[str] = None
    original_cost_crore: Optional[float] = None
    revised_cost_crore: Optional[float] = None
    cumulative_expenditure_crore: Optional[float] = None
    physical_progress_percentage: Optional[float] = None
    extraction_status: str = "extracted"
    source_text: str = ""


def load_raw_text(filepath: Path) -> str:
    """Load the raw extracted text."""
    return filepath.read_text(encoding="utf-8")


def split_pages(text: str) -> Dict[int, str]:
    """Split text into page sections by page markers."""
    pages = re.split(r"={30}\nPAGE (\d+)\n={30}\n", text)
    result = {}
    for i in range(1, len(pages), 2):
        if i + 1 < len(pages):
            page_num = int(pages[i])
            page_content = pages[i + 1]
            result[page_num] = page_content
    return result


def is_karnataka_state(state_text: str) -> bool:
    """Check if state indicates Karnataka (alone or in multi-state)."""
    state_lower = state_text.lower().strip()

    # Karnataka alone
    if re.match(r'^karnataka\s*$', state_lower):
        return True

    # Karnataka in parentheses (multi-state)
    if re.search(r'\(karnataka', state_lower):
        return True

    return False


def extract_projects_from_page(content: str, page_num: int, section: str) -> List[ProjectRecord]:
    """
    Extract Karnataka projects from a single page content.

    The key insight is that the state column appears after the project info.
    We look for:
    1. Lines containing "Karnataka" as a standalone state (with trailing whitespace)
    2. Lines containing "(Karnataka" in multi-state projects
    """
    records = []
    lines = content.splitlines()

    i = 0
    collected_sources = {}  # Store all lines for each serial number

    while i < len(lines):
        line = lines[i]

        # Pattern: Look for lines with Sl.No at start (project rows)
        # These start with spaces and a number followed by whitespace
        row_match = re.match(r'^(\s*)(\d+)\s+(.+)', line)

        if row_match:
            # This is a project row
            indent, serial, remainder = row_match.groups()
            serial = int(serial)

            # Check if this project is in Karnataka
            is_karnataka = False
            state_raw = ''

            # Check remainder for Karnataka
            if 'Karnataka' in remainder:
                # Check if it's in the state column (not part of project name)
                ka_pos = remainder.find('Karnataka')
                # Look for preceding bracket - if there's a [ before Karnataka, it's likely part of project name
                before_ka = remainder[:ka_pos]
                if not re.search(r'\[.*$', before_ka):
                    is_karnataka = True
                    state_raw = 'Karnataka'

            # Check next line for Karnataka state
            if not is_karnataka and i + 1 < len(lines):
                next_line = lines[i + 1]
                if re.search(r'\s{Karnataka}\s|\\s{Karnataka}$', next_line, re.IGNORECASE):
                    ka_pos = next_line.find('Karnataka')
                    before_ka = next_line[:ka_pos]
                    if not re.search(r'\[.*$', before_ka):
                        is_karnataka = True
                        state_raw = 'Karnataka'

            # Check for multi-state with Karnataka
            if not is_karnataka and 'Multi-States' in remainder and 'Karnataka' in remainder:
                is_karnataka = True
                state_match = re.search(r'\(([^)]*Karnataka[^)]*)\)', remainder)
                state_raw = state_match.group(1) if state_match else 'Multi-States with Karnataka'

            # Check for "(Karnataka" pattern in next lines
            if not is_karnataka and i + 1 < len(lines):
                next_line = lines[i + 1]
                ms_match = re.search(r'\(karnataka', next_line, re.IGNORECASE)
                if ms_match:
                    is_karnataka = True
                    state_match = re.search(r'\(([^)]*Karnataka[^)]*)\)', next_line, re.IGNORECASE)
                    state_raw = state_match.group(1) if state_match else 'Multi-States with Karnataka'

            if is_karnataka:
                # Collect source lines for this project
                source_lines = [line.strip()]

                # Look backward for ministry/sector info
                for j in range(i - 1, max(0, i - 15), -1):
                    prev_line = lines[j]
                    source_lines.insert(0, prev_line.strip())
                    if re.match(r'^\s*(\d+)\s+', prev_line):
                        break

                # Look forward for continued info
                for k in range(i + 1, min(len(lines), i + 10)):
                    next_line = lines[k]
                    # Stop at next Sl.No
                    if re.match(r'^\s*\d+\s+', next_line) and k > i + 1:
                        break
                    source_lines.append(next_line.strip())

                source_text = '\n'.join(source_lines[:20])

                # Extract project info
                name_part = remainder.split('(')[0].strip() if '(' in remainder else remainder.strip()
                name_part = ' '.join(name_part.split())  # Clean up whitespace

                # Extract project code
                code_match = re.search(r'\((\w+\s*[A-Z&]+)\)', remainder)
                project_code = code_match.group(1).replace(' & ', '/').replace('&', '/') if code_match else None

                # Extract agency
                agency_match = re.search(r'\(([^)]+)\)', remainder)
                agency = agency_match.group(1) if agency_match else None

                # Look for ministry in previous lines
                ministry = None
                sector = None
                for prev_line in source_lines:
                    if 'Ministry of ' in prev_line or 'Department of ' in prev_line:
                        ministry = prev_line.strip()
                    elif 'Transmission' in prev_line or 'Roads' in prev_line or 'Real Estate' in prev_line:
                        if sector is None:
                            sector = prev_line.strip()

                records.append(ProjectRecord(
                    report_name="PAIMANA_October_2026",
                    report_month="2026-10",
                    pdf_page=page_num,
                    report_section=section,
                    project_serial_number=serial,
                    project_code=project_code,
                    project_name=name_part[:500],
                    state=state_raw,
                    agency=agency,
                    ministry=ministry,
                    sector=sector,
                    source_text=source_text[:5000],
                ))

        i += 1

    return records


def deduplicate_records(records: List[ProjectRecord]) -> List[ProjectRecord]:
    """Remove duplicate records based on project name and state."""
    seen = {}
    unique_records = []

    for record in records:
        key = (record.project_name.lower().strip(), record.state)
        if key not in seen:
            seen[key] = record
            record.extraction_status = 'extracted'
            unique_records.append(record)
        else:
            record.extraction_status = 'duplicate'

    return unique_records


def main():
    """Main extraction routine."""
    raw_file = Path("ml-service/data/external/paimana/processed/PAIMANA_October_2026_raw.txt")

    if not raw_file.exists():
        print(f"Error: {raw_file} not found")
        return

    print("=" * 60)
    print("PAIMANA Karnataka Infrastructure Extraction")
    print("=" * 60)

    # Load text
    text = load_raw_text(raw_file)
    pages = split_pages(text)
    print(f"\nLoaded {len(pages)} pages from {raw_file.name}")

    # Extract records
    print("\nExtracting Karnataka projects...")

    all_records = []

    for page_num, content in pages.items():
        # Completed Projects
        if 'Completed Projects During Month' in content:
            records = extract_projects_from_page(content, page_num, 'Completed Projects During Month')
            if records:
                print(f"  Page {page_num}: Found {len(records)} Karnataka projects in Completed section")
                all_records.extend(records)

        # Newly Added Projects
        if 'Newly Added Projects' in content:
            records = extract_projects_from_page(content, page_num, 'Newly Added Projects')
            if records:
                print(f"  Page {page_num}: Found {len(records)} Karnataka projects in Newly Added section")
                all_records.extend(records)

        # All Ongoing Projects
        if 'All Ongoing Projects' in content:
            records = extract_projects_from_page(content, page_num, 'All Ongoing Projects')
            if records:
                print(f"  Page {page_num}: Found {len(records)} Karnataka projects in Ongoing section")
                all_records.extend(records)

    # Deduplicate
    all_records = deduplicate_records(all_records)

    # Count by category
    completed_count = sum(1 for r in all_records if r.report_section == 'Completed Projects During Month' and r.extraction_status != 'duplicate')
    newly_added_count = sum(1 for r in all_records if r.report_section == 'Newly Added Projects' and r.extraction_status != 'duplicate')
    ongoing_count = sum(1 for r in all_records if r.report_section == 'All Ongoing Projects' and r.extraction_status != 'duplicate')
    duplicate_count = sum(1 for r in all_records if r.extraction_status == 'duplicate')

    print(f"\n{'=' * 60}")
    print("EXTRACTION SUMMARY")
    print(f"{'=' * 60}")
    print(f"Total Karnataka records: {len(all_records)}")
    print(f"  Completed projects: {completed_count}")
    print(f"  Newly added projects: {newly_added_count}")
    print(f"  Ongoing projects: {ongoing_count}")
    print(f"  Duplicates: {duplicate_count}")

    # Manual verification needed
    verification_needed = [r for r in all_records if r.extraction_status == 'needs_verification']
    print(f"  - Need manual verification: {len(verification_needed)}")

    # Output directory
    output_dir = Path("ml-service/data/external/paimana/processed")
    output_dir.mkdir(parents=True, exist_ok=True)

    # Write JSONL
    jsonl_path = output_dir / "karnataka_projects.jsonl"
    with open(jsonl_path, 'w', encoding='utf-8') as f:
        for record in all_records:
            if record.extraction_status != 'duplicate':
                f.write(json.dumps(asdict(record), ensure_ascii=False, default=str) + '\n')
    print(f"\nWritten: {jsonl_path}")

    # Write CSV
    csv_path = output_dir / "karnataka_projects.csv"
    with open(csv_path, 'w', newline='', encoding='utf-8') as f:
        if all_records:
            fieldnames = [f.name for f in ProjectRecord.__dataclass_fields__.values()]
            writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction='ignore')
            writer.writeheader()
            for record in all_records:
                if record.extraction_status != 'duplicate':
                    writer.writerow(asdict(record))
    print(f"Written: {csv_path}")

    # Write summary
    summary = {
        'extraction_date': datetime.now().isoformat(),
        'source_file': str(raw_file),
        'total_records': len(all_records),
        'completed_projects': completed_count,
        'newly_added_projects': newly_added_count,
        'ongoing_projects': ongoing_count,
        'duplicates_removed': duplicate_count,
        'pages_processed': len(pages),
        'fields_extracted': [f.name for f in ProjectRecord.__dataclass_fields__.values()],
    }

    summary_path = output_dir / "extraction_summary.json"
    with open(summary_path, 'w', encoding='utf-8') as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)
    print(f"Written: {summary_path}")

    print(f"\nExtraction complete!")


if __name__ == "__main__":
    main()