#!/usr/bin/env python3
"""Aggregate real BBMP Citizen Grievances (ODbL) into factual historical infrastructure summaries.

Source: ml-service/data/raw/gov/bbmp-citizen-grievances/data/citizen-grievances.parquet
License: ODbL (Open Data Commons Open Database License)

Produces factual ward/category issue summaries (never fabricated incidents)
for urban municipal infrastructure risk analogues (roads, stormwater drains,
lakes, water supply, electricity/streetlights, solid waste).
"""

from __future__ import annotations

import json
from pathlib import Path
import pandas as pd

PARQUET_PATH = Path("ml-service/data/raw/gov/bbmp-citizen-grievances/data/citizen-grievances.parquet")
OUT_PATH = Path("ml-service/data/external/bbmp/processed/bbmp_historical_summaries.jsonl")

INFRA_CATEGORY_MAP = {
    "Road Maintenance(Engg)": ("road_highway", ["technical", "social"]),
    "Road Infrastructure": ("road_highway", ["technical", "social"]),
    "Traffic Engineer Cell (TEC)": ("road_highway", ["technical", "social"]),
    "Storm  Water Drain(SWD)": ("water_supply", ["environmental", "technical"]),
    "Lakes": ("water_supply", ["environmental", "social"]),
    "Water Crisis": ("water_supply", ["social", "environmental"]),
    "Electrical": ("power_transmission", ["technical", "social"]),
    "Solid Waste (Garbage) Related": ("urban_sanitation", ["environmental", "social"]),
    "Health Dept": ("healthcare", ["social", "environmental"]),
    "Town Planning": ("urban_development", ["legal", "social"]),
}


def main() -> None:
    if not PARQUET_PATH.exists():
        raise FileNotFoundError(f"Missing BBMP parquet: {PARQUET_PATH}")

    df = pd.read_parquet(
        PARQUET_PATH,
        columns=["Category", "Sub Category", "Zone Name", "Ward Name", "Grievance Status", "Grievance Date"],
    )
    total_rows = len(df)
    df_filtered = df[df["Category"].isin(INFRA_CATEGORY_MAP.keys())].copy()
    df_filtered["Grievance Date"] = pd.to_datetime(df_filtered["Grievance Date"], errors="coerce")

    grouped = (
        df_filtered.groupby(["Zone Name", "Category", "Sub Category"], dropna=True)
        .agg(
            total_complaints=("Category", "count"),
            unresolved_count=("Grievance Status", lambda s: int((~s.isin(["Closed", "Resolved"])).sum())),
            top_ward=("Ward Name", lambda s: s.mode().iloc[0] if not s.mode().empty else "Unknown"),
            min_date=("Grievance Date", "min"),
            max_date=("Grievance Date", "max"),
        )
        .reset_index()
        .sort_values("total_complaints", ascending=False)
    )

    # Keep top 120 high-volume factual zone/category/subcategory patterns (>= 100 complaints)
    top_patterns = grouped[grouped["total_complaints"] >= 100].head(120)

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    records = []
    for idx, row in top_patterns.iterrows():
        cat = str(row["Category"])
        subcat = str(row["Sub Category"])
        zone = str(row["Zone Name"])
        ward = str(row["top_ward"])
        count = int(row["total_complaints"])
        unres = int(row["unresolved_count"])
        unres_pct = round((unres / count) * 100.0, 1) if count > 0 else 0.0
        infra_type, risk_cats = INFRA_CATEGORY_MAP[cat]
        date_range = f"{row['min_date'].strftime('%Y-%m') if pd.notna(row['min_date']) else 'Unknown'} to {row['max_date'].strftime('%Y-%m') if pd.notna(row['max_date']) else 'Unknown'}"

        records.append({
            "title": f"BBMP {zone} Zone — {cat}: {subcat} ({count:,} recorded grievances)",
            "source": "BBMP Citizen Grievances Open Dataset (ODbL, Bengaluru)",
            "content": (
                f"State: Karnataka\n"
                f"City: Bengaluru\n"
                f"Zone: {zone}\n"
                f"Most Affected Ward: {ward}\n"
                f"Category: {cat}\n"
                f"Sub Category: {subcat}\n"
                f"Recorded Complaints: {count:,} (out of {total_rows:,} total BBMP records)\n"
                f"Unresolved/Open Count: {unres:,} ({unres_pct}%)\n"
                f"Observation Period: {date_range}"
            ),
            "relatedCategories": risk_cats,
            "infrastructureTypes": [infra_type],
            "date": row["max_date"].strftime("%Y-%m") if pd.notna(row["max_date"]) else None,
            "totalComplaints": count,
            "unresolvedPercent": unres_pct,
            "zone": zone,
            "state": "Karnataka",
            "city": "Bengaluru",
        })

    with OUT_PATH.open("w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    print(f"Total BBMP rows: {total_rows:,}")
    print(f"Infrastructure-relevant rows: {len(df_filtered):,}")
    print(f"Exported {len(records)} factual zone/subcategory summaries to {OUT_PATH}")


if __name__ == "__main__":
    main()
