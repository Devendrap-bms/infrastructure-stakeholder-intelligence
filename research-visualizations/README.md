# Research Visualizations & Analytical Report Module

This directory contains reproducible Python scripts, exported analytical datasets, CSV summary tables, and publication-quality figures (300 DPI PNG, SVG, and a consolidated PDF) for the **Knowledge-Driven Stakeholder Analysis for Infrastructure** project.

## Directory Structure

- `data/` — Exported live Convex analytical snapshot (`convex_snapshot.json`, scrubbed of user identifiers).
- `scripts/` — Python scripts to export summary CSVs and generate all figures.
- `outputs/` — 300 DPI PNG figures, SVG vector figures, and `consolidated_research_report.pdf`.
- `reports/` — Report-ready CSV summary tables.

## Reproduction Commands

Run from the repository root (`D:\Projects\infrastructure-stakeholder-intelligence`):

```powershell
ml-service\.venv\Scripts\python.exe research-visualizations\scripts\export_summary_tables.py
ml-service\.venv\Scripts\python.exe research-visualizations\scripts\generate_visualizations.py
```

## Input Provenance

- `ml-service/evaluation/results/mbert_vs_xlmr_comparison.json` — Held-out test metrics, per-class metrics, confusion matrices, and training curves for `concern_5class`, `concern_12class`, `urgency`, and `lid_5lang`.
- `ml-service/evaluation/results/independent_eval_report.json` — Independent external benchmarks (`nyc311_deleaked`, `bbmp_unseen`, `multilingual_probe_25`).
- `ml-service/evaluation/results/similarity_eval.json` — Threshold sweep for semantic similarity lexical baseline.
- `ml-service/data/processed/*/{train,val,test}.jsonl` — Exact dataset split sizes and class counts.
- `research-visualizations/data/convex_snapshot.json` — Live Convex snapshot of projects, risks, evidence items, historical evidence, and knowledge graph entities/relationships.

## Pending Evaluations (Not Fabricated)

The following figures are intentionally marked **pending** until dedicated ground-truth evaluation runs are executed:
1. **NLLB-200 Sentence-Level Translation BLEU / chrF++ Evaluation**: Requires a human-verified parallel test set of `te`, `te-Latn`, `kn`, `kn-Latn` ↔ `en` infrastructure feedback sentences.
2. **Post-Translation End-to-End Multilingual Classification Gain**: Requires running the `NLLB-200 → mBERT/XLM-R` pipeline over a larger human-labeled multilingual test set beyond the 25-item probe.
3. **MiniLM Semantic Similarity Pairwise Benchmark**: `similarity_eval.json` currently records the `lexical_ngram_fallback` sweep (`F1=0.6761`); re-running `evaluate_similarity.py` with `paraphrase-multilingual-MiniLM-L12-v2` active will produce the neural embedding curve.
4. **Longitudinal Risk & Priority Score Time-Series**: Requires multiple historical assessment snapshots over time as officials verify evidence and accept/reject risks.
