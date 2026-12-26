"""Evaluate multilingual semantic similarity and duplicate detection on held-out pairs."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.similarity import compute_similarity, load_similarity_model


def main() -> None:
    pairs_path = ROOT / "data" / "processed" / "similarity_pairs" / "test.jsonl"
    rows = [json.loads(line) for line in pairs_path.read_text(encoding="utf-8").splitlines() if line.strip()]

    embed_loaded = load_similarity_model()

    # Pairwise classification evaluation across thresholds
    y_true: list[int] = []
    scores: list[float] = []
    for row in rows:
        res = compute_similarity(row["text_a"], [row["text_b"]], duplicate_threshold=0.5)
        scores.append(res["matches"][0]["score"])
        y_true.append(int(row["label"]))

    best_thresh = 0.5
    best_f1 = -1.0
    threshold_metrics: dict[str, Any] = {}
    for thresh in [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85]:
        y_pred = [1 if s >= thresh else 0 for s in scores]
        f1 = float(f1_score(y_true, y_pred, zero_division=0))
        threshold_metrics[str(thresh)] = {
            "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
            "f1": round(f1, 4),
            "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        }
        if f1 > best_f1:
            best_f1 = f1
            best_thresh = thresh

    # Ranking evaluation: group by text_a, rank its candidates (Recall@1, MRR)
    by_query: dict[str, list[dict[str, Any]]] = {}
    for row, sc in zip(rows, scores):
        by_query.setdefault(row["text_a"], []).append({"label": int(row["label"]), "score": sc})

    recall_at_1_hits = 0
    mrr_sum = 0.0
    ranked_queries = 0
    for q_text, cands in by_query.items():
        if not any(c["label"] == 1 for c in cands):
            continue
        ranked_queries += 1
        cands_sorted = sorted(cands, key=lambda c: c["score"], reverse=True)
        if cands_sorted[0]["label"] == 1:
            recall_at_1_hits += 1
        for rank, c in enumerate(cands_sorted, start=1):
            if c["label"] == 1:
                mrr_sum += 1.0 / rank
                break

    report = {
        "dataset": str(pairs_path),
        "total_pairs": len(rows),
        "positive_pairs": sum(y_true),
        "negative_pairs": len(y_true) - sum(y_true),
        "embedding_model_loaded": embed_loaded,
        "method": "multilingual_embedding" if embed_loaded else "lexical_ngram_fallback",
        "best_threshold": best_thresh,
        "best_f1": round(best_f1, 4),
        "threshold_sweep": threshold_metrics,
        "ranking_queries": ranked_queries,
        "recall_at_1": round(recall_at_1_hits / max(1, ranked_queries), 4),
        "mrr": round(mrr_sum / max(1, ranked_queries), 4),
    }

    out_path = ROOT / "evaluation" / "results" / "similarity_eval.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
