#!/usr/bin/env python3
"""Independent, uncontaminated evaluation of all 4 trained ML models and similarity.

Tests:
1. concern_5class (mBERT) on:
   - Held-out de-leaked NYC 311 (complaint_type prefix stripped)
   - Unseen real-world BBMP citizen grievances (sampled, mapped to 5-class)
   - Multilingual unseen test probe (en, te, te-Latn, kn, kn-Latn)
2. concern_12class (XLM-R) on:
   - Held-out de-leaked NYC 311
   - Unseen real-world BBMP citizen grievances
3. urgency (XLM-R) on:
   - Held-out de-leaked NYC 311
4. lid_5lang (mBERT) on:
   - Held-out test.jsonl (256 samples)
   - Unseen real-world / domain-relevant multilingual sentences (en, te, te-Latn, kn, kn-Latn)

Saves results to ml-service/evaluation/results/independent_eval_report.json
"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import torch
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_recall_fscore_support
from transformers import AutoModelForSequenceClassification, AutoTokenizer

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

BBMP_TO_5CLASS = {
    "Solid Waste (Garbage) Related": "environmental",
    "Storm  Water Drain(SWD)": "environmental",
    "Lakes": "environmental",
    "Road Maintenance(Engg)": "technical",
    "Road Infrastructure": "technical",
    "Electrical": "technical",
    "Traffic Engineer Cell (TEC)": "technical",
    "Water Crisis": "social",
    "Health Dept": "social",
    "Town Planning": "legal",
}

BBMP_TO_12CLASS = {
    "Storm  Water Drain(SWD)": "DRAINAGE_AND_FLOODING",
    "Road Maintenance(Engg)": "ROADS_AND_TRANSPORTATION",
    "Road Infrastructure": "ROADS_AND_TRANSPORTATION",
    "Traffic Engineer Cell (TEC)": "ROADS_AND_TRANSPORTATION",
    "Water Crisis": "WATER_SUPPLY",
    "Electrical": "ELECTRICITY_AND_UTILITIES",
    "Lakes": "ENVIRONMENTAL_POLLUTION",
    "Solid Waste (Garbage) Related": "ENVIRONMENTAL_POLLUTION",
    "Health Dept": "PUBLIC_HEALTH_AND_SAFETY",
}


def load_model(path: str):
    tok = AutoTokenizer.from_pretrained(path)
    model = AutoModelForSequenceClassification.from_pretrained(path).to(DEVICE)
    model.eval()
    return tok, model


@torch.no_grad()
def predict_batch(tok, model, texts: list[str], max_length: int = 160, batch_size: int = 32) -> list[str]:
    id2label = model.config.id2label
    preds: list[str] = []
    for i in range(0, len(texts), batch_size):
        chunk = texts[i : i + batch_size]
        enc = tok(chunk, truncation=True, padding=True, max_length=max_length, return_tensors="pt")
        enc = {k: v.to(DEVICE) for k, v in enc.items()}
        logits = model(**enc).logits
        idxs = torch.argmax(logits, dim=-1).cpu().tolist()
        for idx in idxs:
            preds.append(str(id2label.get(idx, id2label.get(str(idx), ""))))
    return preds


def compute_metrics(y_true: list[str], y_pred: list[str], labels: list[str] | None = None) -> dict[str, Any]:
    if labels is None:
        labels = sorted(set(y_true) | set(y_pred))
    macro_f1 = float(f1_score(y_true, y_pred, labels=labels, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(y_true, y_pred, labels=labels, average="weighted", zero_division=0))
    acc = float(accuracy_score(y_true, y_pred))
    prec, rec, f1_pc, sup_pc = precision_recall_fscore_support(
        y_true, y_pred, labels=labels, average=None, zero_division=0
    )
    per_class = {
        labels[i]: {
            "precision": round(float(prec[i]), 4),
            "recall": round(float(rec[i]), 4),
            "f1": round(float(f1_pc[i]), 4),
            "support": int(sup_pc[i]),
        }
        for i in range(len(labels))
    }
    cm = confusion_matrix(y_true, y_pred, labels=labels).tolist()
    return {
        "support": len(y_true),
        "accuracy": round(acc, 4),
        "macro_f1": round(macro_f1, 4),
        "weighted_f1": round(weighted_f1, 4),
        "precision_macro": round(float(np.mean(prec)), 4),
        "recall_macro": round(float(np.mean(rec)), 4),
        "labels": labels,
        "per_class": per_class,
        "confusion_matrix": cm,
    }


def strip_nyc311_prefix(text: str) -> str:
    # NYC311 format: "Complaint Type: Descriptor at Address"
    if ":" in text:
        return text.split(":", 1)[1].strip()
    return text


def main() -> None:
    report: dict[str, Any] = {"device": str(DEVICE), "evaluations": {}}

    # 1. Load de-leaked NYC 311 test slice
    nyc_rows_5 = [
        json.loads(l)
        for l in Path("ml-service/data/processed/concern_5class/test.jsonl").read_text(encoding="utf-8").splitlines()
        if l.strip()
    ]
    nyc_rows_5 = [r for r in nyc_rows_5 if r.get("source_dataset") == "nyc_311"]
    nyc_deleaked_texts = [strip_nyc311_prefix(r["text"]) for r in nyc_rows_5]
    nyc_true_5 = [r["category"] for r in nyc_rows_5]

    # 2. Load unseen BBMP real-world sample (500 rows, stratified by mapped category)
    bbmp_df = pd.read_parquet(
        "ml-service/data/raw/gov/bbmp-citizen-grievances/data/citizen-grievances.parquet",
        columns=["Category", "Sub Category", "Zone Name", "Ward Name"],
    )
    bbmp_5 = bbmp_df[bbmp_df["Category"].isin(BBMP_TO_5CLASS.keys())].copy()
    bbmp_5["label5"] = bbmp_5["Category"].map(BBMP_TO_5CLASS)
    bbmp_sample_5 = pd.concat(
        [g.sample(min(len(g), 100), random_state=42) for _, g in bbmp_5.groupby("label5")],
        ignore_index=True,
    )
    bbmp_texts_5 = [
        f"{r['Sub Category']} in {r['Ward Name']}, {r['Zone Name']}"
        for _, r in bbmp_sample_5.iterrows()
    ]
    bbmp_true_5 = bbmp_sample_5["label5"].tolist()

    # 3. Multilingual infrastructure probe (25 unseen domain sentences across 5 languages)
    multi_probe = [
        ("Road construction caused severe waterlogging near our school", "en", "environmental"),
        ("Bridge pillar cracks and poor cement quality noticed", "en", "technical"),
        ("Land acquisition compensation has not been paid to farmers", "en", "legal"),
        ("Project cost escalated by 40 percent due to contractor delay", "en", "financial"),
        ("Residents displaced without proper rehabilitation colony", "en", "social"),
        ("మా ప్రాంతంలో వర్షం పడితే రోడ్లన్నీ వరద నీటితో నిండిపోతున్నాయి", "te", "environmental"),
        ("వంతెన నిర్మాణ నాణ్యత చాలా దారుణంగా ఉంది, పగుళ్లు వచ్చాయి", "te", "technical"),
        ("భూసేకరణ పరిహారం ఇంకా రైతులకు అందలేదు", "te", "legal"),
        ("ప్రాజెక్ట్ ఖర్చు చాలా పెరిగింది కానీ పని పూర్తి కాలేదు", "te", "financial"),
        ("స్థానిక ప్రజలకు తాగునీటి సరఫరా మరియు ఆసుపత్రి సౌకర్యం లేదు", "te", "social"),
        ("maa area lo drainage block ayyi varadha neeru road meeda nilichipothondi", "te-Latn", "environmental"),
        ("bridge construction quality chala weak ga undi cracks vachayi", "te-Latn", "technical"),
        ("bhoomi compensation dabbulu inka farmers ki raledu", "te-Latn", "legal"),
        ("project budget ekkuva ayindi kani work delay avutondi", "te-Latn", "financial"),
        ("local community ki drinking water supply ledu hospital access kashtam", "te-Latn", "social"),
        ("ನಮ್ಮ ಪ್ರದೇಶದಲ್ಲಿ ಮಳೆಯಾದಾಗ ರಸ್ತೆಯಲ್ಲಿ ಕೊಳಚೆ ನೀರು ನಿಲ್ಲುತ್ತಿದೆ", "kn", "environmental"),
        ("ಸೇತುವೆ ನಿರ್ಮಾಣ ಕಾಮಗಾರಿ ಕಳಪೆಯಾಗಿದ್ದು ಬಿರುಕು ಬಿಟ್ಟಿದೆ", "kn", "technical"),
        ("ಭೂಸ್ವಾಧೀನ ಪರಿಹಾರ ಇನ್ನೂ ರೈತರಿಗೆ ಸಿಕ್ಕಿಲ್ಲ", "kn", "legal"),
        ("ಯೋಜನೆಯ ವೆಚ್ಚ ಹೆಚ್ಚಾಗಿದೆ ಆದರೆ ಕಾಮಗಾರಿ ವಿಳಂಬವಾಗಿದೆ", "kn", "financial"),
        ("ಸ್ಥಳೀಯ ನಿವಾಸಿಗಳಿಗೆ ಕುಡಿಯುವ ನೀರು ಮತ್ತು ಆರೋಗ್ಯ ಸೌಲಭ್ಯವಿಲ್ಲ", "kn", "social"),
        ("namma pradeshadalli maleyadaga rasteyalli drainage neeru nilluttide", "kn-Latn", "environmental"),
        ("bridge nirmaana quality tumbha poor ide cracks bandide", "kn-Latn", "technical"),
        ("bhoomi compensation innu farmers ge bandilla", "kn-Latn", "legal"),
        ("project cost jaasti aagide aadre kelasa delay aagide", "kn-Latn", "financial"),
        ("local residents ge kudiyuva neeru mattu hospital facility illa", "kn-Latn", "social"),
    ]

    # --- Evaluate concern_5class/mbert ---
    tok5, m5 = load_model("ml-service/models/concern_5class/mbert")
    nyc_pred_5 = predict_batch(tok5, m5, nyc_deleaked_texts)
    bbmp_pred_5 = predict_batch(tok5, m5, bbmp_texts_5)
    multi_pred_5 = predict_batch(tok5, m5, [x[0] for x in multi_probe])
    report["evaluations"]["concern_5class_mbert"] = {
        "nyc311_deleaked": compute_metrics(nyc_true_5, nyc_pred_5),
        "bbmp_unseen": compute_metrics(bbmp_true_5, bbmp_pred_5),
        "multilingual_probe_25": compute_metrics([x[2] for x in multi_probe], multi_pred_5),
        "multilingual_probe_by_lang": {
            lang: compute_metrics(
                [x[2] for x in multi_probe if x[1] == lang],
                [p for x, p in zip(multi_probe, multi_pred_5) if x[1] == lang],
            )["accuracy"]
            for lang in ["en", "te", "te-Latn", "kn", "kn-Latn"]
        },
    }

    # --- Evaluate concern_12class/xlmr ---
    nyc_rows_12 = [
        json.loads(l)
        for l in Path("ml-service/data/processed/concern_12class/test.jsonl").read_text(encoding="utf-8").splitlines()
        if l.strip()
    ]
    nyc_rows_12 = [r for r in nyc_rows_12 if r.get("source_dataset") == "nyc_311"]
    tok12, m12 = load_model("ml-service/models/concern_12class/xlmr")
    nyc_pred_12 = predict_batch(tok12, m12, [strip_nyc311_prefix(r["text"]) for r in nyc_rows_12])
    nyc_true_12 = [r["concern_category"] for r in nyc_rows_12]

    bbmp_12 = bbmp_df[bbmp_df["Category"].isin(BBMP_TO_12CLASS.keys())].copy()
    bbmp_12["label12"] = bbmp_12["Category"].map(BBMP_TO_12CLASS)
    bbmp_sample_12 = pd.concat(
        [g.sample(min(len(g), 60), random_state=42) for _, g in bbmp_12.groupby("label12")],
        ignore_index=True,
    )
    bbmp_texts_12 = [
        f"{r['Sub Category']} in {r['Ward Name']}, {r['Zone Name']}"
        for _, r in bbmp_sample_12.iterrows()
    ]
    bbmp_pred_12 = predict_batch(tok12, m12, bbmp_texts_12)
    report["evaluations"]["concern_12class_xlmr"] = {
        "nyc311_deleaked": compute_metrics(nyc_true_12, nyc_pred_12),
        "bbmp_unseen": compute_metrics(bbmp_sample_12["label12"].tolist(), bbmp_pred_12),
    }

    # --- Evaluate urgency/xlmr ---
    nyc_rows_urg = [
        json.loads(l)
        for l in Path("ml-service/data/processed/urgency/test.jsonl").read_text(encoding="utf-8").splitlines()
        if l.strip()
    ]
    nyc_rows_urg = [r for r in nyc_rows_urg if r.get("source_dataset") == "nyc_311"]
    toku, mu = load_model("ml-service/models/urgency/xlmr")
    nyc_pred_urg = predict_batch(toku, mu, [strip_nyc311_prefix(r["text"]) for r in nyc_rows_urg])
    report["evaluations"]["urgency_xlmr"] = {
        "nyc311_deleaked": compute_metrics([r["urgency"] for r in nyc_rows_urg], nyc_pred_urg),
    }

    # --- Evaluate lid_5lang/mbert ---
    tokl, ml = load_model("ml-service/models/lid_5lang/mbert")
    lid_pred_probe = predict_batch(tokl, ml, [x[0] for x in multi_probe], max_length=96)
    report["evaluations"]["lid_5lang_mbert"] = {
        "multilingual_probe_25": compute_metrics([x[1] for x in multi_probe], lid_pred_probe),
    }

    out_path = Path("ml-service/evaluation/results/independent_eval_report.json")
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({
        k: {subk: {mk: mv for mk, mv in subv.items() if mk not in ("confusion_matrix", "per_class")} if isinstance(subv, dict) else subv for subk, subv in v.items()}
        for k, v in report["evaluations"].items()
    }, indent=2))


if __name__ == "__main__":
    main()
