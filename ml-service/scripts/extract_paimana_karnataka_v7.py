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


def is_summary_row(line: str) -> bool:
    """Check if line is a Total summary row."""
    return re.match(r'^\s*Total\s*\(\d+\)', line.strip()) is not None


def is_ministry_header(line: str) -> bool:
    """Check if line is a ministry or sector header."""
    stripped = line.strip()
    patterns = [
        r'^Ministry of ',
        r'^Department of ',
        r'^(Transmission|Roads|Real Estate|Water Resources|Telecommunication|Steel|Energy Storage|Housing)\s*$',
        r'^Urban Public Transport$',
        r'^Waste & Water$',
    ]
    return any(re.match(p, stripped) for p in patterns)


def extract_projects_from_completed_page(content: str, page_num: int, section: str) -> List[ProjectRecord]:
    """
    Extract Karnataka projects from Completed Projects page.

    Structure:
    - Ministry/Sector headers (separate from project)
    - Project description (can span multiple lines)
    - ROW with serial number
    - State, agency (in parentheses), project code, dates, costs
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

            is_karnataka = False
            state_raw = ''

            # Check for Karnataka in the line (state column)
            ka_match = re.search(r'Karnataka\s*', remainder, re.IGNORECASE)
            if ka_match:
                before_ka = remainder[:ka_match.start()]
                if not re.search(r'\[.*$', before_ka):
                    is_karnataka = True
                    state_raw = 'Karnataka'

            # Check for Multi-States (Karnataka, ...)
            if not is_karnataka and 'Multi-States' in remainder and 'Karnataka' in remainder:
                ms_match = re.search(r'\(([^)]*Karnataka[^)]*)\)', remainder, re.IGNORECASE)
                if ms_match:
                    is_karnataka = True
                    state_raw = ms_match.group(1)

            if is_karnataka:
                # Check if this is a summary row - skip it
                if is_summary_row(line):
                    i += 1
                    continue

                # Collect source lines going backwards for context
                source_lines = []
                project_name_lines = []

                # Look backward for project description (stop at ministry headers or other rows)
                for k in range(i - 1, max(0, i - 20), -1):
                    prev_line = lines[k].strip()
                    source_lines.insert(0, prev_line)

                    # Skip summary rows
                    if is_summary_row(prev_line):
                        continue

                    # Skip ministry/sector headers - they are NOT part of project name
                    if is_ministry_header(prev_line):
                        continue

                    # Collect lines that look like project description
                    if prev_line and not re.match(r'^\d+\s+', prev_line):
                        if not re.match(r'^\s*\d+\s+', prev_line):
                            project_name_lines.insert(0, prev_line)

                    # Stop at another numbered row
                    if re.match(r'^\s*\d+\s+', prev_line) and k < i - 1:
                        break

                # Combine project name lines
                project_name = ' '.join(project_name_lines[:10])
                # Clean up excessive whitespace
                project_name = ' '.join(project_name.split())

                # Look for agency and project code in following lines
                agency = None
                project_code = None

                # Look at next lines for agency
                for j in range(i + 1, min(len(lines), i + 15)):
                    next_line = lines[j]

                    # Check for agency pattern: (Agency Name [CODE])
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

                # Extract ministry and sector from source lines
                ministry = None
                sector = None
                for prev_line in source_lines:
                    if 'Ministry of ' in prev_line or 'Department of ' in prev_line:
                        if ministry is None:
                            ministry = prev_line.strip()
                    elif re.match(r'^\s*(Transmission|Roads|Real Estate|Water Resources|Telecommunication|Steel|Energy Storage|Housing)\s*$', prev_line.strip()):
                        if sector is None:
                            sector = prev_line.strip()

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
                    ministry=ministry,
                    sector=sector,
                    source_text='\n'.join(source_lines[:20]),
                ))

        i += 1

    return records


def extract_projects_from_newly_added_page(content: str, page_num: int, section: str) -> List[ProjectRecord]:
    """
    Extract Karnataka projects from Newly Added Projects page.

    Structure:
    - Sector/Ministry headers
    - Project description (can span multiple lines BEFORE serial number)
    - ROW with serial number
    - State, agency (in parentheses), project code, dates, costs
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
                ka_pos = remainder.find('Karnataka')
                before_ka = remainder[:ka_pos]
                if not re.search(r'\[.*$', before_ka):
                    is_karnataka = True
                    state_raw = 'Karnataka'

            # Check for Multi-States (Karnataka, ...)
            if not is_karnataka and 'Multi-States' in remainder:
                ms_match = re.search(r'\(([^)]*Karnataka[^)]*)\)', remainder, re.IGNORECASE)
                if ms_match:
                    is_karnataka = True
                    state_raw = ms_match.group(1)

            if is_karnataka:
                # Check if this is a summary row - skip it
                if is_summary_row(line):
                    i += 1
                    continue

                # For Newly Added, project description is BEFORE the serial number row
                project_name_lines = []

                # Look backward for project description
                for k in range(i - 1, max(0, i - 20), -1):
                    prev_line = lines[k].strip()

                    # Skip summary rows
                    if is_summary_row(prev_line):
                        continue

                    # Skip ministry/sector headers - they are NOT part of project name
                    if is_ministry_header(prev_line):
                        continue

                    # Skip lines that look like serial number rows
                    if re.match(r'^\d+\s+', prev_line):
                        continue

                    # This could be part of project name
                    project_name_lines.insert(0, prev_line)

                # Combine project name lines
                project_name = ' '.join(project_name_lines[:10])
                project_name = ' '.join(project_name.split())

                agency = None
                project_code = None

                # Look at previous lines for ministry context
                ministry = None
                sector = None
                for k in range(i - 1, max(0, i - 5), -1):
                    prev_line = lines[k].strip()
                    if 'Ministry of ' in prev_line:
                        ministry = prev_line.strip()
                    elif re.match(r'^\s*(Transmission|Roads|Real Estate|Water|Energy|Telecommunication|Housing)\s*$', prev_line.strip()):
                        sector = prev_line.strip()

                # Look at next lines for agency
                for j in range(i + 1, min(len(lines), i + 10)):
                    next_line = lines[j]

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

                source_lines = [line.strip()]
                for k in range(i - 1, max(0, i - 3), -1):
                    source_lines.insert(0, lines[k].strip())
                for k in range(i + 1, min(len(lines), i + 10)):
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
                    ministry=ministry,
                    sector=sector,
                    source_text='\n'.join(source_lines[:20]),
                ))

        i += 1

    return records


def extract_projects_from_ongoing_page(content: str, page_num: int, section: str) -> List[ProjectRecord]:
    """
    Extract Karnataka projects from All Ongoing Projects page.

    Structure:
    - Project description (can span multiple lines) - preceded by whitespace and a description
    - Row with serial number and agency
    - State column (with possible trailing whitespace)
    - Dates, costs
    """
    records = []
    lines = content.splitlines()

    i = 0
    while i < len(lines):
        line = lines[i]

        # Look for project rows - lines starting with whitespace and a number
        row_match = re.match(r'^(\s*)(\d{2,3})\s+(.+)', line)

        if row_match:
            indent, serial, remainder = row_match.groups()
            serial = int(serial)

            is_karnataka = False
            state_raw = ''

            # Check for Karnataka as state column
            ka_date_match = re.search(
                r'Karnataka\s+(?:MM/YYYY|0[1-9]|1[0-2]/\d{4})',
                remainder,
                re.IGNORECASE
            )
            if ka_date_match:
                is_karnataka = True
                state_raw = 'Karnataka'
            else:
                # Check for Multi-States (Karnataka, ...)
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
                # Check if this is a summary row - skip it
                if is_summary_row(line):
                    i += 1
                    continue

                # Build project name from previous lines
                project_name_lines = []

                # Look backward for project description
                for k in range(i - 1, max(0, i - 15), -1):
                    prev_line = lines[k].strip()

                    # Skip summary rows
                    if is_summary_row(prev_line):
                        continue

                    # Skip ministry/sector headers
                    if is_ministry_header(prev_line):
                        continue

                    # Skip lines that look like serial number rows
                    if re.match(r'^\d{2,3}\s+', lines[k]) and k < i - 1:
                        break

                    if prev_line:
                        project_name_lines.insert(0, prev_line)

                # Combine project name lines
                project_name = ' '.join(project_name_lines[:10])
                project_name = ' '.join(project_name.split())

                # Remove state portion from project name if present
                if 'Karnataka' in project_name:
                    project_name = re.sub(r'\s*Karnataka\s*', ' ', project_name)
                if 'Multi-State' in project_name and state_raw:
                    project_name = re.sub(r'\s*Multi-State\s*\([^)]*\)$', '', project_name, flags=re.IGNORECASE)

                # Look for agency
                agency = None
                project_code = None

                # Look at next lines for agency
                for j in range(i + 1, min(len(lines), i + 10)):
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
                source_lines = []
                for k in range(max(0, i - 5), min(len(lines), i + 10)):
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
    print("PAIMANA Karnataka Infrastructure Extraction (v7)")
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