"""Phase 6 Dataset Preprocessing, Mapping, and Leakage-Free Split Pipeline.

Creates reproducible, deduplicated, provenance-tracked datasets under
`ml-service/data/processed/` using only verified-accessible, license-compatible
sources:
- NYC 311 Service Requests (Socrata API, Public Domain) -> real English civic complaints
- PAIMANA Indian Infrastructure Dataset (local processed JSON/CSV) -> real Indian infra issues
- Existing English classification dataset (local JSONL, synthetic_template_generated)
- AmazonScience/massive (CC BY 4.0) -> en, te, kn utterances for LID
- anithasoma/refined_en_te (Apache 2.0) -> te-Latn colloquial Romanized Telugu for LID
- ai4bharat/Aksharantar (CC BY 4.0) -> te & kn transliteration lexicons

Never marks external/mapped/synthetic records as human-verified ground truth.
"""

from __future__ import annotations

import hashlib
import json
import random
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import httpx
from datasets import load_dataset

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.taxonomy import (
    CONCERN_CATEGORIES,
    CONCERN_TO_BROAD_CATEGORY,
    URGENCY_LEVELS,
    UnifiedAnnotationRecord,
)

SEED = 42
OUT_ROOT = Path("ml-service/data/processed")

# Mapping from NYC 311 complaint_type -> (12-class concern, default urgency)
NYC311_MAPPING: dict[str, tuple[str, str]] = {
    "Street Flooding (SJ)": ("DRAINAGE_AND_FLOODING", "HIGH"),
    "Sewer": ("DRAINAGE_AND_FLOODING", "HIGH"),
    "Street Condition": ("ROADS_AND_TRANSPORTATION", "MEDIUM"),
    "Traffic Signal Condition": ("ROADS_AND_TRANSPORTATION", "HIGH"),
    "Broken Parking Meter": ("ROADS_AND_TRANSPORTATION", "LOW"),
    "Water System": ("WATER_SUPPLY", "HIGH"),
    "Water Quality": ("WATER_SUPPLY", "HIGH"),
    "Street Light Condition": ("ELECTRICITY_AND_UTILITIES", "MEDIUM"),
    "Electrical": ("ELECTRICITY_AND_UTILITIES", "HIGH"),
    "Air Quality": ("ENVIRONMENTAL_POLLUTION", "MEDIUM"),
    "Hazardous Materials": ("ENVIRONMENTAL_POLLUTION", "CRITICAL"),
    "Noise - Construction": ("NOISE_AND_DUST_POLLUTION", "MEDIUM"),
    "Noise - Street/Sidewalk": ("NOISE_AND_DUST_POLLUTION", "LOW"),
    "Asbestos": ("PUBLIC_HEALTH_AND_SAFETY", "CRITICAL"),
    "Lead": ("PUBLIC_HEALTH_AND_SAFETY", "HIGH"),
    "Safety": ("PUBLIC_HEALTH_AND_SAFETY", "HIGH"),
    "Building/Use": ("CONSTRUCTION_QUALITY", "MEDIUM"),
    "General Construction/Plumbing": ("CONSTRUCTION_QUALITY", "MEDIUM"),
    "Scaffold Safety": ("CONSTRUCTION_QUALITY", "HIGH"),
    "Encampment": ("REHABILITATION_AND_RESETTLEMENT", "MEDIUM"),
}

# Mapping from existing English dataset subcategory -> 12-class concern
SUBCATEGORY_TO_CONCERN: dict[str, str] = {
    "Flooding and Drainage": "DRAINAGE_AND_FLOODING",
    "Roads and Public Works": "ROADS_AND_TRANSPORTATION",
    "Public Transport": "ROADS_AND_TRANSPORTATION",
    "Water Supply and Irrigation": "WATER_SUPPLY",
    "Electricity and Street Lighting": "ELECTRICITY_AND_UTILITIES",
    "Air, Noise, and Waste Pollution": "NOISE_AND_DUST_POLLUTION",
    "Land Acquisition and Compensation": "LAND_ACQUISITION",
    "Resettlement and Livelihood": "REHABILITATION_AND_RESETTLEMENT",
    "Public Health and Safety": "PUBLIC_HEALTH_AND_SAFETY",
    "Project Delay and Cost Escalation": "PROJECT_DELAYS",
    "Budget and Financial Accountability": "PROJECT_DELAYS",
    "Permits, Clearances, and Compliance": "LAND_ACQUISITION",
}


def _norm_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower())


def _text_hash(text: str) -> str:
    return hashlib.sha256(_norm_text(text).encode("utf-8")).hexdigest()[:16]


def _write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")


def _write_annotation_guidelines() -> None:
    guidelines = {
        "version": "1.0.0",
        "concern_categories": {
            "DRAINAGE_AND_FLOODING": "Stormwater drainage blockages, waterlogging, sewage overflow, urban/rural flooding.",
            "ROADS_AND_TRANSPORTATION": "Potholes, damaged pavements, bridges, traffic signals, bus/rail/metro access.",
            "WATER_SUPPLY": "Drinking water shortage, irregular supply, pipe leaks, contaminated supply water, irrigation canals.",
            "ELECTRICITY_AND_UTILITIES": "Power outages, damaged poles/transformers, street lighting, utility line hazards.",
            "ENVIRONMENTAL_POLLUTION": "Industrial/construction effluent, soil/water contamination, tree felling, ecological damage.",
            "LAND_ACQUISITION": "Land acquisition notices, boundary disputes, compensation delays, right-of-way clearances.",
            "REHABILITATION_AND_RESETTLEMENT": "Displacement, housing/resettlement colonies, livelihood loss, R&R entitlements.",
            "PUBLIC_HEALTH_AND_SAFETY": "Open trenches, structural hazards, vector-borne disease risk, hospital/school safety.",
            "CONSTRUCTION_QUALITY": "Substandard materials, cracks, incomplete restoration, engineering defects.",
            "PROJECT_DELAYS": "Schedule slippages, stalled works, missed deadlines, contractor inactivity.",
            "NOISE_AND_DUST_POLLUTION": "Construction noise, night-time drilling, dust emissions, air particulate nuisance.",
            "OTHER_UNCLASSIFIED": "Submissions that do not clearly match any specific infrastructure category.",
        },
        "urgency_levels": {
            "CRITICAL": "Immediate life/safety hazard, active flooding entering homes, collapsed structure, live electrical hazard.",
            "HIGH": "Severe ongoing disruption to essential services (water/power/hospital access) or recurring accident risk.",
            "MEDIUM": "Moderate infrastructure defect or delay causing routine inconvenience without immediate danger.",
            "LOW": "Minor maintenance request, cosmetic issue, or informational inquiry.",
            "UNKNOWN": "Insufficient context to determine urgency; do NOT infer from negative sentiment alone.",
        },
        "verification_policy": "Only human-reviewed records with verification_status='verified' are ground truth. External mapped or synthetic records must remain 'unverified'.",
    }
    p = Path("ml-service/data/annotation_guidelines.json")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(guidelines, indent=2, ensure_ascii=False), encoding="utf-8")


def fetch_nyc311_records(limit_per_type: int = 120) -> list[UnifiedAnnotationRecord]:
    """Fetch real English civic complaints from NYC 311 Socrata API (Public Domain)."""
    records: list[UnifiedAnnotationRecord] = []
    seen: set[str] = set()
    url = "https://data.cityofnewyork.us/resource/erm2-nwe9.json"

    with httpx.Client(timeout=25.0) as client:
        for complaint_type, (concern, urgency) in NYC311_MAPPING.items():
            try:
                r = client.get(
                    url,
                    params={
                        "$where": f"complaint_type='{complaint_type}' AND descriptor IS NOT NULL",
                        "$limit": str(limit_per_type),
                        "$select": "unique_key,complaint_type,descriptor,incident_address,borough,status,created_date",
                    },
                )
                if r.status_code != 200:
                    print(f"  [NYC311] {complaint_type}: HTTP {r.status_code}")
                    continue
                rows = r.json()
                for row in rows:
                    desc = str(row.get("descriptor") or "").strip()
                    ctype = str(row.get("complaint_type") or "").strip()
                    borough = str(row.get("borough") or "").strip()
                    addr = str(row.get("incident_address") or "").strip()
                    loc = ", ".join([x for x in (addr, borough) if x])
                    text = f"{ctype}: {desc}" + (f" at {loc}" if loc else "")
                    h = _text_hash(text)
                    if h in seen or len(text) < 12:
                        continue
                    seen.add(h)
                    records.append(
                        UnifiedAnnotationRecord(
                            id=f"nyc311_{row.get('unique_key', h)}",
                            original_text=text,
                            normalized_text=_norm_text(text),
                            language="en",
                            script="Latin",
                            infrastructure_category=[concern],
                            broad_category=CONCERN_TO_BROAD_CATEGORY[concern],
                            concern_description=desc,
                            urgency=urgency,
                            location=loc or None,
                            mentioned_impact=None,
                            evidence_spans=[desc] if desc else [],
                            annotator_id=None,
                            annotation_status="mapped_external",
                            verification_status="unverified",
                            source_dataset="nyc_311",
                            source_record_id=str(row.get("unique_key", h)),
                            original_public_label=f"{ctype} | {desc}",
                        )
                    )
            except Exception as exc:
                print(f"  [NYC311] {complaint_type} error: {exc}")
    print(f"Fetched {len(records)} unique NYC 311 records.")
    return records


def load_local_english_splits() -> dict[str, list[UnifiedAnnotationRecord]]:
    """Load existing local English dataset, preserving its train/val/test split."""
    base = Path("ml-service/data/classification/english")
    out: dict[str, list[UnifiedAnnotationRecord]] = {"train": [], "val": [], "test": []}
    for split in ("train", "val", "test"):
        p = base / f"{split}.jsonl"
        if not p.exists():
            continue
        with p.open("r", encoding="utf-8") as f:
            for idx, line in enumerate(f):
                if not line.strip():
                    continue
                row = json.loads(line)
                text = row["text"]
                subcat = row.get("subcategory", "")
                concern = SUBCATEGORY_TO_CONCERN.get(subcat, "OTHER_UNCLASSIFIED")
                broad = row.get("category") or CONCERN_TO_BROAD_CATEGORY[concern]
                # Simple deterministic urgency heuristic for template text (never from sentiment)
                t_low = text.lower()
                if "unsafe" in t_low or "accident" in t_low or "collapse" in t_low:
                    urgency = "HIGH"
                elif "six weeks" in t_low or "three weeks" in t_low or "two weeks" in t_low:
                    urgency = "MEDIUM"
                else:
                    urgency = "LOW"
                out[split].append(
                    UnifiedAnnotationRecord(
                        id=f"local_en_{split}_{idx}",
                        original_text=text,
                        normalized_text=_norm_text(text),
                        language="en",
                        script="Latin",
                        infrastructure_category=[concern],
                        broad_category=broad,
                        concern_description=subcat or None,
                        urgency=urgency,
                        location=None,
                        mentioned_impact=None,
                        evidence_spans=[],
                        annotator_id=None,
                        annotation_status="mapped_external",
                        verification_status="unverified",
                        source_dataset=row.get("source", "synthetic_template_generated"),
                        source_record_id=f"{split}_{idx}",
                        original_public_label=f"{broad} | {subcat}",
                    )
                )
    print(f"Loaded local English dataset: train={len(out['train'])}, val={len(out['val'])}, test={len(out['test'])}")
    return out


def prepare_lid_and_transliteration() -> None:
    """Prepare 5-language LID dataset (en, te, te-Latn, kn, kn-Latn) and Aksharantar lexicons."""
    rng = random.Random(SEED)
    lid_rows: list[dict[str, Any]] = []
    seen: set[str] = set()

    def _add_lid(text: str, lang: str, script: str, source: str) -> None:
        t = text.strip()
        if not t or len(t) < 4:
            return
        h = _text_hash(t)
        if h in seen:
            return
        seen.add(h)
        lid_rows.append({"text": t[:1000], "language": lang, "script": script, "source": source})

    # 1. English (en) from NYC 311 sample + IndicSentiment/fallback
    try:
        r_en = httpx.get(
            "https://data.cityofnewyork.us/resource/erm2-nwe9.json",
            params={"$limit": "600", "$select": "complaint_type,descriptor"},
            timeout=25.0,
        )
        if r_en.status_code == 200:
            en_count = 0
            for row in r_en.json():
                txt = f"{row.get('complaint_type', '')} {row.get('descriptor', '')}".strip()
                if txt:
                    _add_lid(txt, "en", "Latin", "nyc_311")
                    en_count += 1
            print(f"  [LID] nyc_311 (en): {en_count} rows")
    except Exception as exc:
        print(f"  [LID] nyc_311 en failed: {exc}")

    # 2. Native Telugu (te) from mteb/TeluguAndhraJyotiNewsClassification (MIT)
    try:
        ds_te = load_dataset("mteb/TeluguAndhraJyotiNewsClassification", split="train", streaming=True)
        te_count = 0
        for row in ds_te:
            txt = str(row.get("text") or "").strip()
            if txt and re.search(r"[\u0c00-\u0c7f]", txt):
                _add_lid(txt[:400], "te", "Telugu", "mteb/TeluguAndhraJyotiNewsClassification")
                te_count += 1
                if te_count >= 600:
                    break
        print(f"  [LID] TeluguAndhraJyoti (te): {te_count} rows")
    except Exception as exc:
        print(f"  [LID] TeluguAndhraJyoti failed: {exc}")

    # 3. Native Kannada (kn) from gaurvar/kannada_news (CC BY-SA 4.0)
    try:
        ds_kn = load_dataset("gaurvar/kannada_news", split="train", streaming=True)
        kn_count = 0
        for row in ds_kn:
            txt = str(row.get("headline") or row.get("text") or "").strip()
            if txt and re.search(r"[\u0c80-\u0cff]", txt):
                _add_lid(txt[:400], "kn", "Kannada", "gaurvar/kannada_news")
                kn_count += 1
                if kn_count >= 600:
                    break
        print(f"  [LID] kannada_news (kn): {kn_count} rows")
    except Exception as exc:
        print(f"  [LID] kannada_news failed: {exc}")

    # 4. anithasoma/refined_en_te (te-Latn, Apache 2.0)
    try:
        ds = load_dataset("anithasoma/refined_en_te", split="train", streaming=True)
        count = 0
        for row in ds:
            colloquial = row.get("Colloquial Text") or row.get("colloquial_text") or row.get("Telugu_colloquial")
            if colloquial and re.search(r"[a-zA-Z]", str(colloquial)) and not re.search(r"[\u0c00-\u0c7f]", str(colloquial)):
                _add_lid(str(colloquial), "te-Latn", "Latin", "anithasoma/refined_en_te")
                count += 1
                if count >= 600:
                    break
        print(f"  [LID] refined_en_te (te-Latn): {count} rows")
    except Exception as exc:
        print(f"  [LID] refined_en_te failed: {exc}")

    # 5. Aksharantar (tel.zip & kan.zip via hf_hub_download) -> transliteration lexicons + kn-Latn phrases
    from huggingface_hub import hf_hub_download
    import zipfile

    translit_dir = OUT_ROOT / "transliteration"
    translit_dir.mkdir(parents=True, exist_ok=True)
    for cfg, zip_name, lang in [("tel", "tel.zip", "te-Latn"), ("kan", "kan.zip", "kn-Latn")]:
        lexicon: dict[str, str] = {}
        roman_words: list[str] = []
        try:
            zpath = hf_hub_download(repo_id="ai4bharat/Aksharantar", filename=zip_name, repo_type="dataset")
            with zipfile.ZipFile(zpath, "r") as zf:
                json_names = [n for n in zf.namelist() if n.endswith(".json")]
                target_name = next((n for n in json_names if "valid" in n or "test" in n), json_names[0])
                with zf.open(target_name) as jf:
                    for idx, raw_line in enumerate(jf):
                        row = json.loads(raw_line.decode("utf-8"))
                        nat = str(row.get("native word") or "").strip()
                        eng = str(row.get("english word") or "").strip().lower()
                        if nat and eng and re.match(r"^[a-z]+$", eng):
                            if eng not in lexicon:
                                lexicon[eng] = nat
                            if len(roman_words) < 4000:
                                roman_words.append(eng)
                        if idx >= 20000:
                            break
            (translit_dir / f"aksharantar_{cfg}_lexicon.json").write_text(
                json.dumps(dict(list(lexicon.items())[:5000]), ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            print(f"  [Translit] Aksharantar {cfg}: {len(lexicon)} unique pairs")
        except Exception as exc:
            print(f"  [Translit] Aksharantar {cfg} failed: {exc}")

        if lang == "kn-Latn" and roman_words:
            for _ in range(600):
                phrase = " ".join(rng.sample(roman_words, k=min(6, len(roman_words))))
                _add_lid(phrase, "kn-Latn", "Latin", "ai4bharat/Aksharantar_phrases")

    # Stratified split 80/10/10 for LID
    by_lang: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in lid_rows:
        by_lang[r["language"]].append(r)

    train_lid, val_lid, test_lid = [], [], []
    for lang, items in by_lang.items():
        rng.shuffle(items)
        n = len(items)
        n_train = int(0.8 * n)
        n_val = int(0.1 * n)
        train_lid.extend(items[:n_train])
        val_lid.extend(items[n_train : n_train + n_val])
        test_lid.extend(items[n_train + n_val :])

    _write_jsonl(OUT_ROOT / "lid_5lang/train.jsonl", train_lid)
    _write_jsonl(OUT_ROOT / "lid_5lang/val.jsonl", val_lid)
    _write_jsonl(OUT_ROOT / "lid_5lang/test.jsonl", test_lid)
    print(f"Wrote LID 5-lang splits: train={len(train_lid)}, val={len(val_lid)}, test={len(test_lid)}")


def prepare_classification_and_urgency() -> None:
    """Build leakage-free 5-class, 12-class, urgency, and similarity datasets."""
    rng = random.Random(SEED)
    nyc_records = fetch_nyc311_records(limit_per_type=120)
    local_splits = load_local_english_splits()

    # Split NYC 311 80/10/10 stratified by 12-class concern
    nyc_by_cat: dict[str, list[UnifiedAnnotationRecord]] = defaultdict(list)
    for rec in nyc_records:
        nyc_by_cat[rec.infrastructure_category[0]].append(rec)

    nyc_splits: dict[str, list[UnifiedAnnotationRecord]] = {"train": [], "val": [], "test": []}
    for cat, items in nyc_by_cat.items():
        rng.shuffle(items)
        n = len(items)
        n_tr = int(0.8 * n)
        n_va = int(0.1 * n)
        nyc_splits["train"].extend(items[:n_tr])
        nyc_splits["val"].extend(items[n_tr : n_tr + n_va])
        nyc_splits["test"].extend(items[n_tr + n_va :])

    # Combine while deduplicating across splits (prevent leakage!)
    seen_hashes: set[str] = set()
    for split_name in ("test", "val", "train"):
        combined: list[UnifiedAnnotationRecord] = []
        for rec in nyc_splits[split_name] + local_splits[split_name]:
            h = _text_hash(rec.original_text)
            if h in seen_hashes:
                continue
            seen_hashes.add(h)
            combined.append(rec)

        # Write unified records
        _write_jsonl(
            OUT_ROOT / f"unified/{split_name}.jsonl",
            [r.model_dump() for r in combined],
        )

        # Write 5-class broad category records (skip unclassified for supervised 5-class)
        rows_5 = [
            {
                "text": r.original_text,
                "category": r.broad_category,
                "language": r.language,
                "script": r.script,
                "source_dataset": r.source_dataset,
                "verification_status": r.verification_status,
            }
            for r in combined
            if r.broad_category in ("environmental", "social", "technical", "financial", "legal")
        ]
        _write_jsonl(OUT_ROOT / f"concern_5class/{split_name}.jsonl", rows_5)

        # Write 12-class concern records
        rows_12 = [
            {
                "text": r.original_text,
                "concern_category": r.infrastructure_category[0],
                "broad_category": r.broad_category,
                "language": r.language,
                "script": r.script,
                "source_dataset": r.source_dataset,
                "verification_status": r.verification_status,
            }
            for r in combined
            if r.infrastructure_category
        ]
        _write_jsonl(OUT_ROOT / f"concern_12class/{split_name}.jsonl", rows_12)

        # Write urgency records
        rows_urg = [
            {
                "text": r.original_text,
                "urgency": r.urgency,
                "source_dataset": r.source_dataset,
            }
            for r in combined
            if r.urgency in URGENCY_LEVELS
        ]
        _write_jsonl(OUT_ROOT / f"urgency/{split_name}.jsonl", rows_urg)

    # Build semantic similarity evaluation pairs from NYC 311 test set (same concern vs different concern)
    test_nyc = nyc_splits["test"]
    pairs: list[dict[str, Any]] = []
    if len(test_nyc) >= 40:
        by_c = defaultdict(list)
        for r in test_nyc:
            by_c[r.infrastructure_category[0]].append(r)
        cats = [c for c, v in by_c.items() if len(v) >= 2]
        for c in cats:
            items = by_c[c]
            for i in range(min(5, len(items) - 1)):
                pairs.append({
                    "text_a": items[i].original_text,
                    "text_b": items[i + 1].original_text,
                    "label": 1,
                    "category_a": c,
                    "category_b": c,
                })
                other_c = rng.choice([oc for oc in cats if oc != c])
                other_item = rng.choice(by_c[other_c])
                pairs.append({
                    "text_a": items[i].original_text,
                    "text_b": other_item.original_text,
                    "label": 0,
                    "category_a": c,
                    "category_b": other_c,
                })
    _write_jsonl(OUT_ROOT / "similarity_pairs/test.jsonl", pairs)
    print(f"Wrote similarity test pairs: {len(pairs)}")


def main() -> None:
    _write_annotation_guidelines()
    prepare_lid_and_transliteration()
    prepare_classification_and_urgency()
    print("Dataset preparation complete.")


if __name__ == "__main__":
    main()
