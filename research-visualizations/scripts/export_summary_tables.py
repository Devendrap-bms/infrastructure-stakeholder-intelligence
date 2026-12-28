"""Export ML evaluation metrics and dataset statistics into report-ready CSVs."""

import json
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
EVAL_DIR = ROOT / "ml-service" / "evaluation" / "results"
DATA_DIR = ROOT / "ml-service" / "data" / "processed"
OUT_DATA = ROOT / "research-visualizations" / "data"
REPORTS_DIR = ROOT / "research-visualizations" / "reports"
OUT_DATA.mkdir(parents=True, exist_ok=True)
REPORTS_DIR.mkdir(parents=True, exist_ok=True)


def count_jsonl(path: Path):
    if not path.exists():
        return 0, {}
    rows = 0
    labels = {}
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            rows += 1
            obj = json.loads(line)
            lbl = obj.get("label") or obj.get("category") or obj.get("language") or "unknown"
            labels[lbl] = labels.get(lbl, 0) + 1
    return rows, labels


def main():
    comp_path = EVAL_DIR / "mbert_vs_xlmr_comparison.json"
    indep_path = EVAL_DIR / "independent_eval_report.json"
    sim_path = EVAL_DIR / "similarity_eval.json"
    snap_path = OUT_DATA / "convex_snapshot.json"

    comp = json.loads(comp_path.read_text(encoding="utf-8"))
    indep = json.loads(indep_path.read_text(encoding="utf-8"))
    sim = json.loads(sim_path.read_text(encoding="utf-8"))

    # 1. Dataset split & class distribution table
    ds_rows = []
    for task in ["concern_5class", "concern_12class", "urgency", "lid_5lang"]:
        for split in ["train", "val", "test"]:
            n, counts = count_jsonl(DATA_DIR / task / f"{split}.jsonl")
            for cls_name, cnt in sorted(counts.items()):
                ds_rows.append({
                    "task": task,
                    "split": split,
                    "split_total": n,
                    "class_label": cls_name,
                    "class_count": cnt,
                    "class_pct": round(100.0 * cnt / n, 2) if n else 0.0,
                    "source_file": f"ml-service/data/processed/{task}/{split}.jsonl",
                })
    pd.DataFrame(ds_rows).to_csv(REPORTS_DIR / "dataset_split_and_class_distribution.csv", index=False)

    # 2. Model overall comparison table
    model_rows = []
    for task, models in comp.items():
        for model_tag in ["mbert", "xlmr"]:
            if model_tag not in models:
                continue
            m = models[model_tag]
            to = m.get("test_overall", {})
            model_rows.append({
                "task": task,
                "model": model_tag,
                "hf_model_name": m.get("hf_model_name"),
                "support": to.get("support"),
                "accuracy": to.get("accuracy"),
                "precision_macro": to.get("precision_macro"),
                "recall_macro": to.get("recall_macro"),
                "macro_f1": to.get("macro_f1"),
                "weighted_f1": to.get("weighted_f1"),
                "best_val_macro_f1": m.get("best_val_macro_f1"),
                "train_seconds": m.get("train_seconds"),
                "source_file": "ml-service/evaluation/results/mbert_vs_xlmr_comparison.json",
            })
    pd.DataFrame(model_rows).to_csv(REPORTS_DIR / "model_evaluation_metrics.csv", index=False)

    # 3. Per-class evaluation metrics
    cls_rows = []
    for task, models in comp.items():
        for model_tag in ["mbert", "xlmr"]:
            to = models.get(model_tag, {}).get("test_overall", {})
            for cls_name, metrics in to.get("per_class", {}).items():
                cls_rows.append({
                    "task": task,
                    "model": model_tag,
                    "class_label": cls_name,
                    "precision": metrics.get("precision"),
                    "recall": metrics.get("recall"),
                    "f1": metrics.get("f1"),
                    "support": metrics.get("support"),
                })
    pd.DataFrame(cls_rows).to_csv(REPORTS_DIR / "per_class_evaluation_metrics.csv", index=False)

    # 4. Per-language evaluation metrics (test_by_language + independent multilingual probe)
    lang_rows = []
    for task, models in comp.items():
        for model_tag in ["mbert", "xlmr"]:
            tbl = models.get(model_tag, {}).get("test_by_language", {})
            for lang, metrics in tbl.items():
                if isinstance(metrics, dict) and "macro_f1" in metrics:
                    lang_rows.append({
                        "evaluation_suite": f"{task}_test",
                        "model": model_tag,
                        "language": lang,
                        "support": metrics.get("support"),
                        "accuracy": metrics.get("accuracy"),
                        "macro_f1": metrics.get("macro_f1"),
                    })
    evals = indep.get("evaluations", {})
    probe_lang = evals.get("concern_5class_mbert", {}).get("multilingual_probe_by_lang", {})
    for lang, metrics in probe_lang.items():
        if isinstance(metrics, dict):
            lang_rows.append({
                "evaluation_suite": "independent_multilingual_probe_25",
                "model": "mbert",
                "language": lang,
                "support": metrics.get("support"),
                "accuracy": metrics.get("accuracy"),
                "macro_f1": metrics.get("macro_f1"),
            })
    pd.DataFrame(lang_rows).to_csv(REPORTS_DIR / "per_language_evaluation_metrics.csv", index=False)

    # 5. Similarity threshold sweep table
    sim_rows = []
    for thresh, m in sim.get("threshold_sweep", {}).items():
        sim_rows.append({
            "method": sim.get("method"),
            "threshold": float(thresh),
            "precision": m.get("precision"),
            "recall": m.get("recall"),
            "f1": m.get("f1"),
            "accuracy": m.get("accuracy"),
        })
    pd.DataFrame(sim_rows).to_csv(REPORTS_DIR / "similarity_evaluation_metrics.csv", index=False)

    # 6. Risk evidence & project prioritization statistics from live Convex snapshot
    if snap_path.exists():
        snap = json.loads(snap_path.read_text(encoding="utf-8"))
        risks = snap.get("risks", [])
        ev = snap.get("evidence_items", [])
        projects = snap.get("projects", [])
        hist = snap.get("historical_evidence", [])

        ev_rows = []
        for et in ["DOCUMENTED", "CITIZEN_VOICE", "PATTERN_INFERRED", "HISTORICAL_ANALOG"]:
            sub = [e for e in ev if e.get("evidenceType") == et]
            ver = sum(1 for e in sub if e.get("verificationStatus") == "verified")
            ev_rows.append({
                "evidence_type": et,
                "total": len(sub),
                "verified": ver,
                "unverified": len(sub) - ver,
            })
        pd.DataFrame(ev_rows).to_csv(REPORTS_DIR / "risk_evidence_verification_stats.csv", index=False)

        proj_rows = []
        for p in projects:
            pid = p.get("_id")
            p_risks = [r for r in risks if r.get("projectId") == pid]
            p_risk_ids = {r.get("_id") for r in p_risks}
            p_ev = [e for e in ev if e.get("riskId") in p_risk_ids]
            proj_rows.append({
                "project_id": pid,
                "project_name": p.get("name"),
                "category": p.get("category"),
                "publication_status": p.get("publicationStatus"),
                "total_risks": len(p_risks),
                "accepted_risks": sum(1 for r in p_risks if r.get("status") == "ACCEPTED"),
                "pending_risks": sum(1 for r in p_risks if r.get("status") == "PENDING_REVIEW"),
                "verified_evidence": sum(1 for e in p_ev if e.get("verificationStatus") == "verified"),
                "unverified_evidence": sum(1 for e in p_ev if e.get("verificationStatus") != "verified"),
            })
        pd.DataFrame(proj_rows).to_csv(REPORTS_DIR / "project_risk_summary_table.csv", index=False)
        print(f"CSVs generated in {REPORTS_DIR} (projects={len(projects)}, risks={len(risks)}, evidence={len(ev)}, historical={len(hist)})")


if __name__ == "__main__":
    main()
