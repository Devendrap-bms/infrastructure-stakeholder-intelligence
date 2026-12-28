#!/usr/bin/env python3
"""Clean pan-India PAIMANA October 2026 parser.

Parses ml-service/data/external/paimana/processed/PAIMANA_October_2026_raw.txt
without the row-shift contamination present in extract_paimana_karnataka_v8.py.

Outputs:
- ml-service/data/external/paimana/processed/paimana_all_projects.jsonl
- ml-service/data/external/paimana/processed/karnataka_projects.jsonl (clean overwrite)
- ml-service/data/external/paimana/processed/extraction_summary.json
"""

from __future__ import annotations

import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

RAW_PATH = Path("ml-service/data/external/paimana/processed/PAIMANA_October_2026_raw.txt")
OUT_ALL = Path("ml-service/data/external/paimana/processed/paimana_all_projects.jsonl")
OUT_KA = Path("ml-service/data/external/paimana/processed/karnataka_projects.jsonl")
OUT_SUMMARY = Path("ml-service/data/external/paimana/processed/extraction_summary.json")

MINISTRY_PREFIXES = ("Ministry of ", "Department of ")
KNOWN_SECTORS = {
    "Aviation & Aviation Infrastructure",
    "Roads & Highways",
    "Railways",
    "Power",
    "Transmission & Distribution",
    "Coal",
    "Petroleum",
    "Petroleum & Natural Gas",
    "Shipping & Ports",
    "Steel",
    "Urban Development",
    "Urban Public Transport",
    "Water Resources",
    "Telecommunication",
    "Health & Family Welfare",
    "Real Estate",
    "Waste & Water",
    "Energy Storage",
    "Mines",
    "Fertilizers",
    "Heavy Industry",
}

ANCHOR_RE = re.compile(
    r"^\s{3,10}(\d{1,4})\s+\(([^)]+)\)\s+([A-Za-z][A-Za-z\s(),.&/-]{2,45}?)\s{2,}(\(?\d{2}/\d{4}\)?|\(-\))(.*)$"
)
DATE_TOKEN_RE = re.compile(r"\(?(\d{2}/\d{4})\)?")
NUM_TOKEN_RE = re.compile(r"\(?(\d[\d,]*\.\d{2}|\d[\d,]*)\)?")
CODE_RE = re.compile(r"^\((\d{5,7})\)$")


def _parse_float(val: str | None) -> float | None:
    if not val:
        return None
    cleaned = val.replace(",", "").strip("() ")
    if cleaned in ("-", ""):
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _months_between(d1: str | None, d2: str | None) -> int | None:
    if not d1 or not d2:
        return None
    m1 = re.match(r"^(\d{2})/(\d{4})$", d1)
    m2 = re.match(r"^(\d{2})/(\d{4})$", d2)
    if not m1 or not m2:
        return None
    mon1, yr1 = int(m1.group(1)), int(m1.group(2))
    mon2, yr2 = int(m2.group(1)), int(m2.group(2))
    return (yr2 - yr1) * 12 + (mon2 - mon1)


def _clean_name_line(line: str) -> str:
    # Strip right-aligned date/cost columns if they appear on the same line as project name
    s = re.sub(r"\s{3,}(?:\(?\d{2}/\d{4}\)?|\(-\)|[\d,]+\.\d{2}).*$", "", line.rstrip())
    return re.sub(r"\s+", " ", s).strip()


def _is_noise_line(stripped: str) -> bool:
    if not stripped:
        return True
    noise_prefixes = (
        "Project Assessment, Infrastructure Monitoring",
        "(PAIMANA)",
        "====",
        "PAGE ",
        "Table ",
        "All Ongoing Projects",
        "Completed Projects During Month",
        "Newly Added Projects",
        "Project Name",
        "Sl.No",
        "(Project Code)",
        "MM/YYYY",
        "Total (",
        "(-) (-)",
    )
    return any(stripped.startswith(p) for p in noise_prefixes)


def parse_paimana(raw_text: str) -> list[dict[str, Any]]:
    lines = raw_text.splitlines()
    records: list[dict[str, Any]] = []
    current_page = 0
    current_section = "All Ongoing Projects"
    current_ministry: str | None = None
    current_sector: str | None = None
    seen_keys: set[tuple[int, str, str]] = set()

    for idx, line in enumerate(lines):
        stripped = line.strip()
        if stripped.startswith("PAGE "):
            try:
                current_page = int(stripped.split()[1])
            except Exception:
                pass
            continue
        if "Completed Projects During Month" in stripped:
            current_section = "Completed Projects During Month"
            continue
        if "Newly Added Projects" in stripped:
            current_section = "Newly Added Projects"
            continue
        if "All Ongoing Projects" in stripped:
            current_section = "All Ongoing Projects"
            continue
        if any(stripped.startswith(p) for p in MINISTRY_PREFIXES):
            current_ministry = stripped
            continue
        if stripped in KNOWN_SECTORS:
            current_sector = stripped
            continue

        m = ANCHOR_RE.match(line)
        if not m:
            continue

        sl_no = int(m.group(1))
        agency = m.group(2).strip()
        state = re.sub(r"\s+", " ", m.group(3).strip().rstrip(","))
        first_date_tok = m.group(4).strip("() ")
        rest_of_line = m.group(5)

        # Look backwards up to 4 lines for the project name (stopping at previous record's code/noise)
        name_parts: list[str] = []
        dates_above: list[str] = []
        nums_above: list[str] = []
        for back in range(idx - 1, max(-1, idx - 6), -1):
            prev_raw = lines[back]
            prev = prev_raw.strip()
            if _is_noise_line(prev) or CODE_RE.match(prev) or ANCHOR_RE.match(prev_raw):
                break
            if any(prev.startswith(p) for p in MINISTRY_PREFIXES) or prev in KNOWN_SECTORS:
                break
            # Extract trailing dates/costs if present on name lines
            for dt in DATE_TOKEN_RE.findall(prev):
                dates_above.append(dt)
            cleaned = _clean_name_line(prev_raw)
            if cleaned:
                name_parts.insert(0, cleaned)

        project_name = " ".join(name_parts).strip()
        if not project_name or len(project_name) < 4:
            continue

        # Look ahead up to 2 lines for project_code (e.g. (612786)) and revised dates/costs
        project_code: str | None = None
        dates_below: list[str] = []
        nums_below: list[str] = []
        block_lines = [lines[i] for i in range(max(0, idx - 2), min(len(lines), idx + 3))]
        for fwd in range(idx + 1, min(len(lines), idx + 4)):
            nxt = lines[fwd].strip()
            if not nxt or ANCHOR_RE.match(lines[fwd]):
                break
            cm = CODE_RE.match(nxt)
            if cm:
                project_code = cm.group(1)
                continue
            if nxt.startswith("(") and "/" in nxt:
                dates_below.extend(DATE_TOKEN_RE.findall(nxt))
                nums_below.extend(NUM_TOKEN_RE.findall(nxt))

        # Parse numeric values on the anchor line + below
        anchor_dates = DATE_TOKEN_RE.findall(f"{first_date_tok} {rest_of_line}")
        anchor_nums = NUM_TOKEN_RE.findall(rest_of_line)

        approval_date = anchor_dates[0] if len(anchor_dates) >= 1 else (dates_above[0] if dates_above else None)
        orig_doc = anchor_dates[1] if len(anchor_dates) >= 2 else None
        rev_doc = dates_below[1] if len(dates_below) >= 2 else (dates_below[0] if len(dates_below) == 1 and orig_doc else None)

        orig_cost = _parse_float(anchor_nums[0]) if len(anchor_nums) >= 1 else None
        cum_exp = _parse_float(anchor_nums[1]) if len(anchor_nums) >= 2 else None
        phys_prog = _parse_float(anchor_nums[2]) if len(anchor_nums) >= 3 else None
        rev_cost = _parse_float(nums_below[-1]) if nums_below else None

        cost_overrun_pct: float | None = None
        if orig_cost and rev_cost and orig_cost > 0:
            cost_overrun_pct = round(((rev_cost - orig_cost) / orig_cost) * 100.0, 2)

        delay_months = _months_between(orig_doc, rev_doc)

        dedup_key = (sl_no, project_name[:80].lower(), state.lower())
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)

        records.append({
            "report_name": "PAIMANA_October_2026",
            "report_month": "2026-10",
            "pdf_page": current_page,
            "report_section": current_section,
            "project_serial_number": sl_no,
            "project_code": project_code,
            "project_name": project_name,
            "state": state,
            "agency": agency,
            "ministry": current_ministry,
            "sector": current_sector,
            "approval_date": approval_date,
            "original_start_date": dates_below[0] if dates_below else None,
            "original_completion_date": orig_doc,
            "revised_completion_date": rev_doc,
            "original_cost_crore": orig_cost,
            "revised_cost_crore": rev_cost,
            "cumulative_expenditure_crore": cum_exp,
            "physical_progress_percentage": phys_prog,
            "cost_overrun_pct": cost_overrun_pct,
            "delay_months": delay_months,
            "source_attribution": "MoSPI PAIMANA October 2026 Official Report (https://paimana-proj.mospi.gov.in)",
            "extraction_status": "extracted",
            "source_text": "\n".join(block_lines).strip(),
        })

    return records


def main() -> None:
    if not RAW_PATH.exists():
        raise FileNotFoundError(f"Missing raw PAIMANA text: {RAW_PATH}")
    raw_text = RAW_PATH.read_text(encoding="utf-8")
    records = parse_paimana(raw_text)
    ka_records = [r for r in records if "karnataka" in r["state"].lower()]

    OUT_ALL.parent.mkdir(parents=True, exist_ok=True)
    with OUT_ALL.open("w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    with OUT_KA.open("w", encoding="utf-8") as f:
        for r in ka_records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    sectors = Counter(r["sector"] or "Unspecified" for r in records)
    states = Counter(r["state"] for r in records)
    with_overrun = sum(1 for r in records if (r["cost_overrun_pct"] or 0) > 0)
    with_delay = sum(1 for r in records if (r["delay_months"] or 0) > 0)

    summary = {
        "extraction_date": datetime.now(timezone.utc).isoformat(),
        "source_file": str(RAW_PATH),
        "total_records": len(records),
        "karnataka_records": len(ka_records),
        "records_with_cost_overrun": with_overrun,
        "records_with_schedule_delay": with_delay,
        "top_states": dict(states.most_common(15)),
        "sectors": dict(sectors),
    }
    OUT_SUMMARY.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
