"""Generate publication-quality ML, multilingual, KG, historical, and risk visualizations (300 DPI PNG + SVG + consolidated PDF)."""

import json
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
EVAL_DIR = ROOT / "ml-service" / "evaluation" / "results"
DATA_DIR = ROOT / "ml-service" / "data" / "processed"
SNAP_PATH = ROOT / "research-visualizations" / "data" / "convex_snapshot.json"
REPORTS_DIR = ROOT / "research-visualizations" / "reports"
OUT_DIR = ROOT / "research-visualizations" / "outputs"
OUT_DIR.mkdir(parents=True, exist_ok=True)

plt.rcParams.update({
    "figure.dpi": 150,
    "savefig.dpi": 300,
    "font.size": 10,
    "axes.titlesize": 12,
    "axes.titleweight": "bold",
    "axes.labelsize": 10,
    "axes.grid": True,
    "grid.alpha": 0.25,
    "axes.spines.top": False,
    "axes.spines.right": False,
})

SAVED_FIGURES = []


def save_fig(fig, name: str, caption: str):
    png_path = OUT_DIR / f"{name}.png"
    svg_path = OUT_DIR / f"{name}.svg"
    fig.savefig(png_path, dpi=300, bbox_inches="tight")
    fig.savefig(svg_path, bbox_inches="tight")
    SAVED_FIGURES.append((fig, name, caption))
    print(f"Saved {name}.png and {name}.svg")


def plot_model_comparison(comp: dict):
    tasks = ["concern_5class", "concern_12class", "urgency", "lid_5lang"]
    metrics = ["accuracy", "precision_macro", "recall_macro", "macro_f1"]
    fig, axes = plt.subplots(2, 2, figsize=(12, 8), sharey=True)
    for ax, task in zip(axes.flat, tasks):
        m_vals = [comp[task]["mbert"]["test_overall"].get(k, 0) for k in metrics]
        x_vals = [comp[task]["xlmr"]["test_overall"].get(k, 0) for k in metrics]
        x = np.arange(len(metrics))
        w = 0.35
        b1 = ax.bar(x - w / 2, m_vals, w, label="mBERT", color="#2563eb")
        b2 = ax.bar(x + w / 2, x_vals, w, label="XLM-RoBERTa", color="#0d9488")
        ax.set_title(task.replace("_", " ").upper())
        ax.set_xticks(x)
        ax.set_xticklabels(["Accuracy", "Precision", "Recall", "Macro-F1"])
        ax.set_ylim(0, 1.12)
        for b in list(b1) + list(b2):
            h = b.get_height()
            ax.annotate(f"{h:.3f}", (b.get_x() + b.get_width() / 2, h),
                        ha="center", va="bottom", fontsize=7.5)
        ax.legend(loc="lower right", fontsize=8)
    fig.suptitle("mBERT vs XLM-RoBERTa Test Performance Across All 4 Tasks\n(Source: ml-service/evaluation/results/mbert_vs_xlmr_comparison.json)", fontsize=13, fontweight="bold")
    fig.tight_layout(rect=[0, 0, 1, 0.94])
    save_fig(fig, "01_mbert_vs_xlmr_comparison", "Comparison of Accuracy, Macro Precision, Macro Recall, and Macro-F1 between mBERT and XLM-RoBERTa across all four classification tasks.")


def plot_per_class_f1(comp: dict):
    for task, model in [("concern_5class", "mbert"), ("concern_12class", "xlmr"), ("urgency", "xlmr")]:
        per_cls = comp[task][model]["test_overall"]["per_class"]
        labels = list(per_cls.keys())
        f1s = [per_cls[k]["f1"] for k in labels]
        precs = [per_cls[k]["precision"] for k in labels]
        recs = [per_cls[k]["recall"] for k in labels]
        supports = [per_cls[k]["support"] for k in labels]

        fig, ax = plt.subplots(figsize=(10, max(4.5, len(labels) * 0.42)))
        y = np.arange(len(labels))
        h = 0.26
        ax.barh(y - h, precs, h, label="Precision", color="#3b82f6")
        ax.barh(y, recs, h, label="Recall", color="#10b981")
        ax.barh(y + h, f1s, h, label="F1-score", color="#f59e0b")
        ax.set_yticks(y)
        ax.set_yticklabels([f"{lbl} (n={sup})" for lbl, sup in zip(labels, supports)])
        ax.set_xlim(0, 1.12)
        ax.set_xlabel("Score (0.0 – 1.0)")
        ax.set_title(f"Per-Class Precision, Recall & F1 — {task} ({model.upper()})\n(Source: mbert_vs_xlmr_comparison.json)")
        ax.legend(loc="lower right")
        fig.tight_layout()
        save_fig(fig, f"02_per_class_{task}_{model}", f"Per-class Precision, Recall, F1, and test support for {task} using {model.upper()}.")


def plot_confusion_matrices(comp: dict, indep: dict):
    # Main test confusion matrices for concern_12class (xlmr) and urgency (xlmr)
    for task, model in [("concern_5class", "mbert"), ("concern_12class", "xlmr"), ("urgency", "xlmr")]:
        to = comp[task][model]["test_overall"]
        cm = np.array(to["confusion_matrix"])
        labels = to["labels"]
        fig, ax = plt.subplots(figsize=(max(6, len(labels) * 0.72), max(5, len(labels) * 0.62)))
        im = ax.imshow(cm, cmap="Blues")
        fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04, label="Sample Count")
        ax.set_xticks(np.arange(len(labels)))
        ax.set_yticks(np.arange(len(labels)))
        ax.set_xticklabels(labels, rotation=40, ha="right", fontsize=8)
        ax.set_yticklabels(labels, fontsize=8)
        ax.set_xlabel("Predicted Label")
        ax.set_ylabel("True Label")
        ax.set_title(f"Confusion Matrix — {task} ({model.upper()}, n={to['support']})\n(Source: mbert_vs_xlmr_comparison.json)")
        thresh = cm.max() / 2.0 if cm.max() > 0 else 0
        for i in range(cm.shape[0]):
            for j in range(cm.shape[1]):
                ax.text(j, i, str(cm[i, j]), ha="center", va="center",
                        color="white" if cm[i, j] > thresh else "black", fontsize=7.5)
        fig.tight_layout()
        save_fig(fig, f"03_confusion_matrix_{task}_{model}", f"Confusion matrix on held-out test set for {task} ({model.upper()}).")

    # Independent unseen BBMP confusion matrix
    bbmp = indep["evaluations"]["concern_5class_mbert"]["bbmp_unseen"]
    cm = np.array(bbmp["confusion_matrix"])
    labels = bbmp["labels"]
    fig, ax = plt.subplots(figsize=(6, 5))
    im = ax.imshow(cm, cmap="Greens")
    fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04, label="Sample Count")
    ax.set_xticks(np.arange(len(labels)))
    ax.set_yticks(np.arange(len(labels)))
    ax.set_xticklabels(labels, rotation=30, ha="right")
    ax.set_yticklabels(labels)
    ax.set_xlabel("Predicted Label")
    ax.set_ylabel("True Label")
    ax.set_title(f"Unseen External Benchmark (BBMP, n={bbmp['support']}) — mBERT 5-Class\nAccuracy={bbmp['accuracy']:.4f}, Macro-F1={bbmp['macro_f1']:.4f} (Source: independent_eval_report.json)")
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(j, i, str(cm[i, j]), ha="center", va="center",
                    color="white" if cm[i, j] > cm.max() / 2 else "black")
    fig.tight_layout()
    save_fig(fig, "04_independent_bbmp_confusion_matrix", "Zero-shot external evaluation on 400 unseen BBMP citizen grievance records.")


def plot_training_curves(comp: dict):
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.5))
    for task, color in [("concern_5class", "#2563eb"), ("concern_12class", "#0d9488"), ("urgency", "#d97706"), ("lid_5lang", "#7c3aed")]:
        hist = comp[task]["mbert"].get("history", [])
        if not hist:
            continue
        epochs = [h["epoch"] for h in hist]
        losses = [h["train_loss"] for h in hist]
        f1s = [h["val_macro_f1"] for h in hist]
        axes[0].plot(epochs, losses, marker="o", label=f"{task} (mBERT)", color=color)
        axes[1].plot(epochs, f1s, marker="s", label=f"{task} (mBERT)", color=color)
    axes[0].set_title("Training Loss by Epoch (mBERT)")
    axes[0].set_xlabel("Epoch")
    axes[0].set_ylabel("Cross-Entropy Loss")
    axes[0].legend(fontsize=8)
    axes[1].set_title("Validation Macro-F1 by Epoch (mBERT)")
    axes[1].set_xlabel("Epoch")
    axes[1].set_ylabel("Validation Macro-F1")
    axes[1].set_ylim(0.5, 1.05)
    axes[1].legend(fontsize=8)
    fig.suptitle("Training Loss & Validation Macro-F1 Curves\n(Source: ml-service/evaluation/results/mbert_vs_xlmr_comparison.json)", fontsize=12, fontweight="bold")
    fig.tight_layout(rect=[0, 0, 1, 0.92])
    save_fig(fig, "05_training_validation_curves", "Training loss and validation Macro-F1 progression across epochs for mBERT models.")


def plot_multilingual_performance(comp: dict, indep: dict):
    # 1. LID 5-language per-language performance (mBERT vs XLM-R)
    lid_m = comp["lid_5lang"]["mbert"]["test_by_language"]
    lid_x = comp["lid_5lang"]["xlmr"]["test_by_language"]
    langs = ["en", "te", "te-Latn", "kn", "kn-Latn"]
    m_f1 = [lid_m[l]["macro_f1"] for l in langs]
    x_f1 = [lid_x[l]["macro_f1"] for l in langs]

    # 2. Independent 25-sample multilingual probe for concern_5class_mbert
    probe = indep["evaluations"]["concern_5class_mbert"]["multilingual_probe_by_lang"]
    p_acc = [float(probe[l]["accuracy"] if isinstance(probe[l], dict) else probe[l]) for l in langs]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.5, 4.8))
    x = np.arange(len(langs))
    w = 0.35
    b1 = ax1.bar(x - w / 2, m_f1, w, label="mBERT LID", color="#2563eb")
    b2 = ax1.bar(x + w / 2, x_f1, w, label="XLM-R LID", color="#0d9488")
    ax1.set_title("Language & Script Detection (5-Language LID Test)")
    ax1.set_xticks(x)
    ax1.set_xticklabels(langs)
    ax1.set_ylim(0, 1.15)
    ax1.set_ylabel("Macro-F1")
    for b in list(b1) + list(b2):
        ax1.annotate(f"{b.get_height():.3f}", (b.get_x() + b.get_width() / 2, b.get_height()), ha="center", va="bottom", fontsize=7.5)
    ax1.legend(loc="lower right", fontsize=8)

    b3 = ax2.bar(x, p_acc, 0.5, label="Accuracy (n=5/lang)", color="#f59e0b")
    ax2.set_title("Zero-Shot Multilingual Concern Probe (n=25, 5/lang)")
    ax2.set_xticks(x)
    ax2.set_xticklabels(langs)
    ax2.set_ylim(0, 1.15)
    ax2.set_ylabel("Accuracy")
    for b in b3:
        ax2.annotate(f"{b.get_height():.2f}", (b.get_x() + b.get_width() / 2, b.get_height()), ha="center", va="bottom", fontsize=8)
    ax2.legend(loc="upper right", fontsize=8)

    fig.suptitle("Multilingual & Script Performance (Native vs Romanized Telugu & Kannada)\n(Sources: mbert_vs_xlmr_comparison.json & independent_eval_report.json)", fontsize=12, fontweight="bold")
    fig.tight_layout(rect=[0, 0, 1, 0.91])
    save_fig(fig, "06_multilingual_and_script_performance", "Comparison of LID accuracy across 5 language/script modes and zero-shot mBERT concern classification drop on non-English scripts prior to translation.")


def plot_dataset_imbalance():
    df = pd.read_csv(REPORTS_DIR / "dataset_split_and_class_distribution.csv")
    fig, axes = plt.subplots(1, 2, figsize=(13, 5))

    sub5 = df[(df["task"] == "concern_5class") & (df["split"] == "train")].sort_values("class_count", ascending=True)
    axes[0].barh(sub5["class_label"], sub5["class_count"], color="#3b82f6")
    axes[0].set_title(f"concern_5class Train Distribution (n={sub5['split_total'].iloc[0]})")
    axes[0].set_xlabel("Sample Count")
    for i, v in enumerate(sub5["class_count"]):
        axes[0].text(v + 30, i, str(v), va="center", fontsize=8)

    sub12 = df[(df["task"] == "concern_12class") & (df["split"] == "train")].sort_values("class_count", ascending=True)
    axes[1].barh(sub12["class_label"], sub12["class_count"], color="#0d9488")
    axes[1].set_title(f"concern_12class Train Distribution (n={sub12['split_total'].iloc[0]})")
    axes[1].set_xlabel("Sample Count")
    for i, v in enumerate(sub12["class_count"]):
        axes[1].text(v + 20, i, str(v), va="center", fontsize=8)

    fig.suptitle("Training Dataset Class Distribution & Imbalance\n(Source: ml-service/data/processed/{concern_5class,concern_12class}/train.jsonl)", fontsize=12, fontweight="bold")
    fig.tight_layout(rect=[0, 0, 1, 0.92])
    save_fig(fig, "07_dataset_class_distribution", "Class counts across 5-class and 12-class training splits showing class imbalance and missing LAND_ACQUISITION/PROJECT_DELAYS classes.")


def plot_similarity_sweep(sim: dict):
    sweep = sim["threshold_sweep"]
    thresholds = sorted(float(k) for k in sweep.keys())
    prec = [sweep[str(t) if str(t) in sweep else f"{t:.2f}".rstrip("0").rstrip(".")]["precision"] for t in thresholds]
    rec = [sweep[str(t) if str(t) in sweep else f"{t:.2f}".rstrip("0").rstrip(".")]["recall"] for t in thresholds]
    f1 = [sweep[str(t) if str(t) in sweep else f"{t:.2f}".rstrip("0").rstrip(".")]["f1"] for t in thresholds]

    fig, ax = plt.subplots(figsize=(8.5, 4.5))
    ax.plot(thresholds, prec, marker="o", label="Precision", color="#2563eb")
    ax.plot(thresholds, rec, marker="s", label="Recall", color="#10b981")
    ax.plot(thresholds, f1, marker="^", label="F1-score", color="#f59e0b", linewidth=2)
    ax.axvline(sim["best_threshold"], color="#ef4444", linestyle="--", label=f"Best threshold ({sim['best_threshold']}, F1={sim['best_f1']})")
    ax.set_xlabel("Similarity Threshold")
    ax.set_ylabel("Score")
    ax.set_ylim(0, 1.08)
    ax.set_title(f"Semantic Similarity Lexical Baseline Threshold Sweep (n={sim['total_pairs']} pairs)\nRecall@1={sim['ranking_queries'] and sim['recall_at_1']}, MRR={sim['mrr']} (Source: similarity_eval.json)")
    ax.legend(loc="lower left", fontsize=8)
    fig.tight_layout()
    save_fig(fig, "08_similarity_threshold_sweep", "Precision, Recall, and F1 across similarity thresholds for the lexical fallback baseline prior to MiniLM embedding enablement.")


def plot_kg_and_historical(snap: dict):
    entities = snap.get("graph_entities", [])
    rels = snap.get("graph_relationships", [])
    hist = snap.get("historical_evidence", [])

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 5))
    ent_counts = pd.Series([e.get("entityType", "unknown") for e in entities]).value_counts().sort_values()
    ax1.barh(ent_counts.index, ent_counts.values, color="#6366f1")
    ax1.set_title(f"Knowledge Graph Entities (n={len(entities)})")
    ax1.set_xlabel("Entity Count")
    for i, v in enumerate(ent_counts.values):
        ax1.text(v + 0.3, i, str(v), va="center", fontsize=8)

    rel_counts = pd.Series([r.get("relationshipType", "unknown") for r in rels]).value_counts().sort_values()
    ax2.barh(rel_counts.index, rel_counts.values, color="#0ea5e9")
    ax2.set_title(f"Knowledge Graph Relationships (n={len(rels)})")
    ax2.set_xlabel("Relationship Count")
    for i, v in enumerate(rel_counts.values):
        ax2.text(v + 0.5, i, str(v), va="center", fontsize=8)

    fig.suptitle("Knowledge Graph Entity & Relationship Distribution (Live Convex Deployment)\n(Source: research-visualizations/data/convex_snapshot.json)", fontsize=12, fontweight="bold")
    fig.tight_layout(rect=[0, 0, 1, 0.92])
    save_fig(fig, "09_knowledge_graph_distribution", "Observed distribution of entity types and provenance-backed relationships in the Knowledge Graph.")

    # Historical infrastructure analysis (PAIMANA + BBMP)
    fig2, (hx1, hx2) = plt.subplots(1, 2, figsize=(13, 5))
    src_counts = pd.Series([h.get("source", "unknown") for h in hist]).value_counts()
    hx1.bar(src_counts.index, src_counts.values, color=["#2563eb", "#0d9488", "#f59e0b"][:len(src_counts)])
    hx1.set_title(f"Historical Evidence Records by Source (Sample n={len(hist)})")
    hx1.set_ylabel("Record Count")
    for i, v in enumerate(src_counts.values):
        hx1.text(i, v + 1, str(v), ha="center", fontsize=8)

    cat_counts = {}
    for h in hist:
        for c in h.get("relatedCategories", []):
            cat_counts[c] = cat_counts.get(c, 0) + 1
    if cat_counts:
        s_cat = pd.Series(cat_counts).sort_values()
        hx2.barh(s_cat.index, s_cat.values, color="#ec4899")
        hx2.set_title("Historical Risk Category Coverage")
        hx2.set_xlabel("Records Tagged")
        for i, v in enumerate(s_cat.values):
            hx2.text(v + 0.5, i, str(v), va="center", fontsize=8)
    fig2.suptitle("Historical Infrastructure Evidence Distribution\n(Source: research-visualizations/data/convex_snapshot.json)", fontsize=12, fontweight="bold")
    fig2.tight_layout(rect=[0, 0, 1, 0.92])
    save_fig(fig2, "10_historical_evidence_distribution", "Distribution of historical infrastructure cases by source and recurring risk category.")


def plot_risk_and_evidence(snap: dict):
    risks = snap.get("risks", [])
    ev = snap.get("evidence_items", [])
    proj_df = pd.read_csv(REPORTS_DIR / "project_risk_summary_table.csv")

    fig, axes = plt.subplots(1, 3, figsize=(14.5, 4.6))

    # 1. Risk category distribution
    rc = pd.Series([r.get("category", "unknown") for r in risks]).value_counts()
    axes[0].bar(rc.index, rc.values, color="#3b82f6")
    axes[0].set_title(f"Risks by Category (n={len(risks)})")
    axes[0].tick_params(axis="x", rotation=25)
    for i, v in enumerate(rc.values):
        axes[0].text(i, v + 0.3, str(v), ha="center", fontsize=8)

    # 2. Risk status (Pending vs Accepted vs Rejected/Unresolved)
    rs = pd.Series([r.get("status", "UNKNOWN") for r in risks]).value_counts()
    axes[1].bar(rs.index, rs.values, color="#f59e0b")
    axes[1].set_title("Risk Review Status")
    axes[1].tick_params(axis="x", rotation=20)
    for i, v in enumerate(rs.values):
        axes[1].text(i, v + 0.3, str(v), ha="center", fontsize=8)

    # 3. Evidence verification by type
    ev_df = pd.read_csv(REPORTS_DIR / "risk_evidence_verification_stats.csv")
    x = np.arange(len(ev_df))
    axes[2].bar(x, ev_df["verified"], label="Verified", color="#10b981")
    axes[2].bar(x, ev_df["unverified"], bottom=ev_df["verified"], label="Unverified", color="#94a3b8")
    axes[2].set_xticks(x)
    axes[2].set_xticklabels(ev_df["evidence_type"], rotation=25, ha="right", fontsize=8)
    axes[2].set_title(f"Evidence Verification (n={len(ev)})")
    axes[2].legend(fontsize=8)

    fig.suptitle("Risk Intelligence & Evidence Verification Audit (Live Convex Snapshot)\n(Source: research-visualizations/data/convex_snapshot.json)", fontsize=12, fontweight="bold")
    fig.tight_layout(rect=[0, 0, 1, 0.91])
    save_fig(fig, "11_risk_and_evidence_audit", "Distribution of identified risks by category, official review status, and verified vs unverified evidence items.")

    # Project comparison chart
    if not proj_df.empty:
        fig2, ax = plt.subplots(figsize=(10, max(4, len(proj_df) * 0.75)))
        y = np.arange(len(proj_df))
        ax.barh(y - 0.18, proj_df["total_risks"], 0.35, label="Total Risks", color="#6366f1")
        ax.barh(y + 0.18, proj_df["unverified_evidence"], 0.35, label="Unverified Evidence", color="#f59e0b")
        ax.set_yticks(y)
        ax.set_yticklabels(proj_df["project_name"])
        ax.set_xlabel("Count")
        ax.set_title("Per-Project Identified Risks & Evidence Counts\n(Source: research-visualizations/reports/project_risk_summary_table.csv)")
        ax.legend()
        fig2.tight_layout()
        save_fig(fig2, "12_project_risk_evidence_comparison", "Comparison of identified risks and evidence items across live projects.")


def write_consolidated_pdf():
    pdf_path = OUT_DIR / "consolidated_research_report.pdf"
    with PdfPages(pdf_path) as pdf:
        # Title page
        title_fig = plt.figure(figsize=(11, 8.5))
        title_fig.text(0.5, 0.65, "Knowledge-Driven Stakeholder Analysis for Infrastructure", ha="center", fontsize=20, fontweight="bold")
        title_fig.text(0.5, 0.58, "Experimental ML Evaluation, Multilingual Performance, Knowledge Graph, Historical & Risk Intelligence Report", ha="center", fontsize=12)
        title_fig.text(0.5, 0.45, "Generated reproducibly from actual evaluation outputs and live Convex records.\nZero fabricated metrics. Pending evaluations are explicitly documented in README.md.", ha="center", fontsize=10, color="#475569")
        pdf.savefig(title_fig)
        plt.close(title_fig)

        for fig, name, caption in SAVED_FIGURES:
            fig.text(0.5, 0.01, f"Figure ({name}): {caption}", ha="center", fontsize=8, color="#334155")
            pdf.savefig(fig, bbox_inches="tight")
            plt.close(fig)
    print(f"Consolidated PDF saved to {pdf_path}")


def main():
    comp = json.loads((EVAL_DIR / "mbert_vs_xlmr_comparison.json").read_text(encoding="utf-8"))
    indep = json.loads((EVAL_DIR / "independent_eval_report.json").read_text(encoding="utf-8"))
    sim = json.loads((EVAL_DIR / "similarity_eval.json").read_text(encoding="utf-8"))
    snap = json.loads(SNAP_PATH.read_text(encoding="utf-8"))

    plot_model_comparison(comp)
    plot_per_class_f1(comp)
    plot_confusion_matrices(comp, indep)
    plot_training_curves(comp)
    plot_multilingual_performance(comp, indep)
    plot_dataset_imbalance()
    plot_similarity_sweep(sim)
    plot_kg_and_historical(snap)
    plot_risk_and_evidence(snap)
    write_consolidated_pdf()


if __name__ == "__main__":
    main()
