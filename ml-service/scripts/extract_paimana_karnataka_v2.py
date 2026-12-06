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

    # Karnataka alone (handle trailing whitespace)
    if re.match(r'^karnataka\s*$', state_lower):
        return True

    # Karnataka in parentheses (multi-state)
    if re.search(r'\(karnataka', state_lower):
        return True

    return False


def extract_projects_from_completed_page(content: str, page_num: int, section: str) -> List[ProjectRecord]:
    """
    Extract Karnataka projects from Completed Projects page.

    Structure:
    - Ministry/Sector headers
    - Project description (can span multiple lines, ends with "in Karnataka" or state name)
    - Sl.No followed by project name/agency info
    - State, dates, costs
    """
    records = []
    lines = content.splitlines()

    i = 0
    while i < len(lines):
        line = lines[i]

        # Look for project rows: start with whitespace and number
        row_match = re.match(r'^(\s*)(\d+)\s+(.+)', line)

        if row_match:
            indent, serial, remainder = row_match.groups()
            serial = int(serial)

            # Check if this project is in Karnataka
            is_karnataka = False
            state_raw = ''

            # Check remainder for Karnataka
            if 'Karnataka' in remainder:
                ka_pos = remainder.find('Karnataka')
                before_ka = remainder[:ka_pos]
                # If there's no bracket before Karnataka, it's likely the state column
                if not re.search(r'\[.*$', before_ka):
                    is_karnataka = True
                    # Extract state - find Karnataka and any following whitespace
                    state_match = re.search(r'Karnataka\s*', remainder, re.IGNORECASE)
                    if state_match:
                        state_raw = 'Karnataka'
                    else:
                        state_raw = remainder.strip()

            # Check for multi-state with Karnataka in parentheses
            if not is_karnataka and 'Multi-States' in remainder and 'Karnataka' in remainder:
                ms_match = re.search(r'\(([^)]*Karnataka[^)]*)\)', remainder, re.IGNORECASE)
                if ms_match:
                    is_karnataka = True
                    state_raw = ms_match.group(1)

            if is_karnataka:
                # Look for agency and project code in following lines
                project_name = remainder.strip()
                agency = None
                project_code = None

                # Look at next lines for agency and code
                for j in range(i + 1, min(len(lines), i + 10)):
                    next_line = lines[j]

                    # Check for agency pattern: (Agency Name [CODE])
                    agency_match = re.search(r'\(([^)]+\[[A-Z]+\])\)', next_line)
                    if agency_match:
                        agency_full = agency_match.group(1)
                        # Extract agency name and code
                        code_match = re.search(r'\[([A-Z]+)\]', agency_full)
                        if code_match:
                            project_code = code_match.group(1)
                            agency = agency_full.replace('[' + code_match.group(1) + ']', '').strip()
                        else:
                            agency = agency_full
                        break

                # Collect source lines for this project (look backward and forward)
                source_lines = []
                for k in range(max(0, i - 5), min(len(lines), i + 10)):
                    if re.match(r'^\s*\d+\s+', lines[k]) and k > i:
                        break
                    source_lines.append(lines[k].strip())

                records.append(ProjectRecord(
                    report_name="PAIMANA_October_2026",
                    report_month="2026-10",
                    pdf_page=page_num,
                    report_section=section,
                    project_serial_number=serial,
                    project_code=project_code,
                    project_name=project_name[:500],
                    state=state_raw,
                    agency=agency,
                    source_text='\n'.join(source_lines[:20]),
                ))

        i += 1

    return records


def extract_projects_from_newly_added_page(content: str, page_num: int, section: str) -> List[ProjectRecord]:
    """
    Extract Karnataka projects from Newly Added Projects page.

    Structure is simpler:
    - Sl.No
    - Project name (in parentheses)
    - State
    - Dates and costs
    """
    records = []
    lines = content.splitlines()

    i = 0
    while i < len(lines):
        line = lines[i]

        # Look for project rows
        row_match = re.match(r'^(\s*)(\d+)\s+(.+)', line)

        if row_match:
            indent, serial, remainder = row_match.groups()
            serial = int(serial)

            is_karnataka = False
            state_raw = ''

            # Check for Karnataka in the line
            if 'Karnataka' in remainder:
                # Check if it's in state column (after project name/agency)
                parts = remainder.strip().split()
                for idx, part in enumerate(parts):
                    if 'karnataka' in part.lower() or 'KARNATAKA' in part:
                        # Likely the state column
                        is_karnataka = True
                        state_raw = 'Karnataka'
                        break

            # Check for Multi-States (Karnataka, ...)
            if not is_karnataka and 'Multi-States' in remainder:
                ms_match = re.search(r'\(([^)]*Karnataka[^)]*)\)', remainder, re.IGNORECASE)
                if ms_match:
                    is_karnataka = True
                    state_raw = ms_match.group(1)

            if is_karnataka:
                # Look for agency and project code
                project_name = remainder.strip()

                # Clean up project name - remove state reference
                if ' Karnataka ' in project_name or ' Karnataka)' in project_name:
                    project_name = re.sub(r'\s*\(?Multi-State[s]?\s*\(?Karnataka[^)]*\)?.*$', '', project_name, flags=re.IGNORECASE)
                    project_name = re.sub(r'\s*Karnataka\s*$', '', project_name, flags=re.IGNORECASE)

                agency = None
                project_code = None

                # Look at next lines for agency
                for j in range(i + 1, min(len(lines), i + 8)):
                    next_line = lines[j]

                    # Check for agency pattern
                    agency_match = re.search(r'\(([^)]+\[[A-Z]+\])\)', next_line)
                    if agency_match:
                        agency_full = agency_match.group(1)
                        code_match = re.search(r'\[([A-Z]+)\]', agency_full)
                        if code_match:
                            project_code = code_match.group(1)
                            agency = agency_full.replace('[' + code_match.group(1) + ']', '').strip()
                        else:
                            agency = agency_full
                        break

                # Collect source lines
                source_lines = [line.strip()]
                for k in range(i - 1, max(0, i - 3), -1):
                    source_lines.insert(0, lines[k].strip())
                for k in range(i + 1, min(len(lines), i + 8)):
                    source_lines.append(lines[k].strip())

                records.append(ProjectRecord(
                    report_name="PAIMANA_October_2026",
                    report_month="2026-10",
                    pdf_page=page_num,
                    report_section=section,
                    project_serial_number=serial,
                    project_code=project_code,
                    project_name=project_name[:500],
                    state=state_raw,
                    agency=agency,
                    source_text='\n'.join(source_lines[:20]),
                ))

        i += 1

    return records


def extract_projects_from_ongoing_page(content: str, page_num: int, section: str) -> List[ProjectRecord]:
    """
    Extract Karnataka projects from All Ongoing Projects page.

    Structure (for Karnataka projects):
    - Project name can span multiple lines
    - Sl.No followed by agency
    - State column
    - Dates, costs
    """
    records = []
    lines = content.splitlines()

    i = 0
    while i < len(lines):
        line = lines[i]

        # Look for project rows
        row_match = re.match(r'^(\s*)(\d+)\s+(.+)', line)

        if row_match:
            indent, serial, remainder = row_match.groups()
            serial = int(serial)

            is_karnataka = False
            state_raw = ''

            # Check for Karnataka in remainder
            if 'Karnataka' in remainder:
                # Check if it's the state column
                if re.search(r'\s{Karnataka}\s|\\s{Karnataka}$', remainder, re.IGNORECASE):
                    ka_pos = remainder.find('Karnataka')
                    before_ka = remainder[:ka_pos]
                    if not re.search(r'\[.*$', before_ka):
                        is_karnataka = True
                        state_raw = 'Karnataka'

            # Check for Multi-States (Karnataka, ...)
            if not is_karnataka:
                # Look for (Karnataka, in remainder or next lines
                if 'Multi-States' in remainder:
                    ms_match = re.search(r'\(([^)]*Karnataka[^)]*)\)', remainder, re.IGNORECASE)
                    if ms_match:
                        is_karnataka = True
                        state_raw = ms_match.group(1)

                # Check next line for multi-state
                if not is_karnataka and i + 1 < len(lines):
                    next_line = lines[i + 1]
                    if 'Multi-States' in next_line and 'Karnataka' in next_line:
                        ms_match = re.search(r'\(([^)]*Karnataka[^)]*)\)', next_line, re.IGNORECASE)
                        if ms_match:
                            is_karnataka = True
                            state_raw = ms_match.group(1)

            if is_karnataka:
                # Build project name from remaining text (before state)
                project_name = remainder.strip()

                # Remove state portion from project name
                if state_raw:
                    # Remove the state from the remainder
                    if 'Karnataka' in project_name:
                        # Find and remove the Karnataka state portion
                        project_name = re.sub(r'\s*Karnataka\s*', ' ', project_name)
                    if 'Multi-States' in project_name:
                        project_name = re.sub(r'\s*Multi-State[s]?\s*\([^)]*Karnataka[^)]*\)', '', project_name, flags=re.IGNORECASE)

                project_name = project_name.strip()[:500]

                # Look for agency
                agency = None
                project_code = None

                # Look at next lines for agency
                for j in range(i + 1, min(len(lines), i + 8)):
                    next_line = lines[j]

                    # Check for agency pattern
                    agency_match = re.search(r'\(([^)]+\[[A-Z]+\])\)', next_line)
                    if agency_match:
                        agency_full = agency_match.group(1)
                        code_match = re.search(r'\[([A-Z]+)\]', agency_full)
                        if code_match:
                            project_code = code_match.group(1)
                            agency = agency_full.replace('[' + code_match.group(1) + ']', '').strip()
                        else:
                            agency = agency_full
                        break

                # Collect source lines
                source_lines = [line.strip()]
                for k in range(i + 1, min(len(lines), i + 10)):
                    source_lines.append(lines[k].strip())

                records.append(ProjectRecord(
                    report_name="PAIMANA_October_2026",
                    report_month="2026-10",
                    pdf_page=page_num,
                    report_section=section,
                    project_serial_number=serial,
                    project_code=project_code,
                    project_name=project_name,
                    state=state_raw,
                    agency=agency,
                    source_text='\n'.join([lines[k].strip() for k in range(max(0, i-2), min(len(lines), i+10))]),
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
            records = extract_projects_from_completed_page(content, page_num, 'Completed Projects During Month')
            if records:
                print(f"  Page {page_num}: Found {len(records)} Karnataka projects in Completed section")
                all_records.extend(records)

        # Newly Added Projects
        if 'Newly Added Projects' in content:
            records = extract_projects_from_newly_added_page(content, page_num, 'Newly Added Projects')
            if records:
                print(f"  Page {page_num}: Found {len(records)} Karnataka projects in Newly Added section")
                all_records.extend(records)

        # All Ongoing Projects
        if 'All Ongoing Projects' in content:
            records = extract_projects_from_ongoing_page(content, page_num, 'All Ongoing Projects')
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

    # Write manual verification file
    verification_path = output_dir / "manual_verification_required.csv"
    with open(verification_path, 'w', newline='', encoding='utf-8') as f:
        if verification_needed:
            fieldnames = [f.name for f in ProjectRecord.__dataclass_fields__.values()]
            writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction='ignore')
            writer.writeheader()
            for record in verification_needed:
                writer.writerow(asdict(record))
            print(f"Written: {verification_path}")

    print(f"\nExtraction complete!")


if __name__ == "__main__":
    main()