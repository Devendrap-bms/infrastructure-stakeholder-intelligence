"""Standalone Python Evaluation Dashboard for Infrastructure Stakeholder Intelligence.

This script opens a desktop visualization window displaying classification metrics,
retrieval metrics, citation metrics, and generates graphs using Matplotlib.

Usage:
    python ml-service/evaluation/run_evaluation.py

Requirements:
    - matplotlib
    - numpy
    - scikit-learn (for metrics calculation)

Note: This evaluation dashboard uses actual evaluation data. If no data is available,
metrics are marked as "Unavailable" rather than fabricating scores.
"""

import sys
import os
from typing import Dict, List, Optional, Tuple, Any

# Add parent directory to path for imports
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

try:
    import matplotlib
    matplotlib.use('TkAgg')  # Use TkAgg backend for desktop window
    import matplotlib.pyplot as plt
    import numpy as np
    from matplotlib.patches import Rectangle
    HAS_MATPLOTLIB = True
except ImportError:
    HAS_MATPLOTLIB = False
    print("Warning: matplotlib not installed. Install with: pip install matplotlib")

try:
    from sklearn.metrics import (
        f1_score, precision_score, recall_score, accuracy_score,
        confusion_matrix, classification_report
    )
    HAS_SKLEARN = True
except ImportError:
    HAS_SKLEARN = False
    print("Warning: scikit-learn not installed. Install with: pip install scikit-learn")


# ============================================================================
# Sample Evaluation Data Structure
# In production, this would load from actual evaluation datasets
# ============================================================================

class EvaluationData:
    """Container for evaluation metrics and data."""

    def __init__(self):
        # Classification metrics
        self.macro_f1: Optional[float] = None
        self.micro_f1: Optional[float] = None
        self.weighted_f1: Optional[float] = None
        self.precision: Optional[float] = None
        self.recall: Optional[float] = None
        self.accuracy: Optional[float] = None

        # Per-class F1 scores
        self.per_class_f1: Dict[str, float] = {}

        # Confusion matrix data
        self.confusion_matrix_data: Optional[np.ndarray] = None
        self.class_names: List[str] = []

        # Retrieval metrics
        self.recall_at_1: Optional[float] = None
        self.recall_at_3: Optional[float] = None
        self.recall_at_5: Optional[float] = None
        self.recall_at_10: Optional[float] = None
        self.mrr: Optional[float] = None  # Mean Reciprocal Rank
        self.map: Optional[float] = None  # Mean Average Precision
        self.ndcg: Optional[float] = None  # Normalized DCG

        # Citation metrics
        self.citation_accuracy: Optional[float] = None
        self.citation_precision: Optional[float] = None
        self.citation_recall: Optional[float] = None

        # Evidence coverage
        self.evidence_coverage: Optional[float] = None

        # Language-wise evaluation
        self.language_metrics: Dict[str, Dict[str, float]] = {}

        # Entity extraction metrics
        self.entity_extraction_f1: Optional[float] = None
        self.relationship_extraction_f1: Optional[float] = None

        # Risk identification metrics
        self.risk_identification_precision: Optional[float] = None
        self.risk_identification_recall: Optional[float] = None
        self.risk_identification_f1: Optional[float] = None

        # Metadata
        self.total_samples: int = 0
        self.evaluation_date: str = ""
        self.dataset_name: str = ""

    def is_available(self, metric_name: str) -> bool:
        """Check if a metric has actual data."""
        value = getattr(self, metric_name, None)
        return value is not None


def load_evaluation_data() -> EvaluationData:
    """Load actual evaluation data from datasets.

    In production, this would load from:
    - Verified dataset examples (convex/verified_dataset_examples)
    - Human review records (convex/human_review_records)
    - Risk assessment history

    For now, returns empty data structure with metadata.
    """
    data = EvaluationData()

    # Check for actual evaluation data files
    eval_data_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "evaluation_data.json"
    )

    if os.path.exists(eval_data_path):
        import json
        with open(eval_data_path, 'r', encoding='utf-8') as f:
            eval_data = json.load(f)

        # Populate metrics from actual data
        if 'classification' in eval_data:
            cls = eval_data['classification']
            data.macro_f1 = cls.get('macro_f1')
            data.micro_f1 = cls.get('micro_f1')
            data.weighted_f1 = cls.get('weighted_f1')
            data.precision = cls.get('precision')
            data.recall = cls.get('recall')
            data.accuracy = cls.get('accuracy')
            data.per_class_f1 = cls.get('per_class_f1', {})

        if 'retrieval' in eval_data:
            ret = eval_data['retrieval']
            data.recall_at_1 = ret.get('recall_at_1')
            data.recall_at_3 = ret.get('recall_at_3')
            data.recall_at_5 = ret.get('recall_at_5')
            data.recall_at_10 = ret.get('recall_at_10')
            data.mrr = ret.get('mrr')
            data.map = ret.get('map')
            data.ndcg = ret.get('ndcg')

        if 'citation' in eval_data:
            cit = eval_data['citation']
            data.citation_accuracy = cit.get('accuracy')
            data.citation_precision = cit.get('precision')
            data.citation_recall = cit.get('recall')

        if 'evidence' in eval_data:
            data.evidence_coverage = eval_data['evidence'].get('coverage')

        if 'language_metrics' in eval_data:
            data.language_metrics = eval_data['language_metrics']

        if 'entity_extraction' in eval_data:
            data.entity_extraction_f1 = eval_data['entity_extraction'].get('f1')

        if 'relationship_extraction' in eval_data:
            data.relationship_extraction_f1 = eval_data['relationship_extraction'].get('f1')

        if 'risk_identification' in eval_data:
            risk = eval_data['risk_identification']
            data.risk_identification_precision = risk.get('precision')
            data.risk_identification_recall = risk.get('recall')
            data.risk_identification_f1 = risk.get('f1')

        data.total_samples = eval_data.get('total_samples', 0)
        data.evaluation_date = eval_data.get('evaluation_date', '')
        data.dataset_name = eval_data.get('dataset_name', '')

    return data


# ============================================================================
# Visualization Functions
# ============================================================================

def create_metric_card(ax: plt.Axes, title: str, value: Optional[float],
                       subtitle: str = "", color: str = "#4CAF50"):
    """Create a metric card visualization."""
    ax.clear()
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis('off')

    if value is None:
        # Show "Unavailable" card
        ax.text(0.5, 0.5, "Unavailable", ha='center', va='center',
                fontsize=10, color='#999999', style='italic')
        ax.text(0.5, 0.7, title, ha='center', va='center',
                fontsize=9, weight='bold', color='#666666')
    else:
        # Draw colored bar
        rect = Rectangle((0.1, 0.3), 0.8, 0.4, facecolor=color, alpha=0.8)
        ax.add_patch(rect)

        # Show value
        ax.text(0.5, 0.5, f"{value:.2%}" if value <= 1 else f"{value:.1f}",
                ha='center', va='center', fontsize=14, weight='bold', color='white')

        # Show title
        ax.text(0.5, 0.8, title, ha='center', va='center',
                fontsize=9, weight='bold', color='#333333')

        if subtitle:
            ax.text(0.5, 0.2, subtitle, ha='center', va='center',
                    fontsize=8, color='#666666')


def create_classification_metrics_figure(data: EvaluationData) -> plt.Figure:
    """Create figure showing classification metrics."""
    fig = plt.figure(figsize=(12, 8))
    fig.suptitle('Classification Metrics', fontsize=14, weight='bold')

    # Create grid for metrics
    metrics = [
        ('Macro F1', data.macro_f1, '#2196F3'),
        ('Micro F1', data.micro_f1, '#2196F3'),
        ('Weighted F1', data.weighted_f1, '#2196F3'),
        ('Precision', data.precision, '#4CAF50'),
        ('Recall', data.recall, '#4CAF50'),
        ('Accuracy', data.accuracy, '#FF9800'),
    ]

    for i, (title, value, color) in enumerate(metrics):
        ax = fig.add_subplot(2, 3, i + 1)
        create_metric_card(ax, title, value, color=color)

    # Add per-class F1 if available
    if data.per_class_f1:
        ax_classes = fig.add_subplot(2, 3, 5)
        categories = list(data.per_class_f1.keys())
        f1_scores = list(data.per_class_f1.values())

        x_pos = np.arange(len(categories))
        ax_classes.bar(x_pos, f1_scores, color=['#E91E63', '#9C27B0', '#3F51B5', '#009688', '#FFC107'])
        ax_classes.set_xticks(x_pos)
        ax_classes.set_xticklabels(categories, rotation=45, ha='right')
        ax_classes.set_ylabel('F1 Score')
        ax_classes.set_title('Per-Class F1 Scores')
        ax_classes.set_ylim(0, 1)
        ax_classes.grid(axis='y', alpha=0.3)

    plt.tight_layout()
    return fig


def create_confusion_matrix_figure(data: EvaluationData) -> plt.Figure:
    """Create confusion matrix visualization."""
    fig = plt.figure(figsize=(10, 8))

    if data.confusion_matrix_data is not None and len(data.class_names) > 0:
        cm = data.confusion_matrix_data
        im = plt.imshow(cm, interpolation='nearest', cmap=plt.cm.Blues)
        plt.colorbar(im)

        tick_marks = np.arange(len(data.class_names))
        plt.xticks(tick_marks, data.class_names, rotation=45, ha='right')
        plt.yticks(tick_marks, data.class_names)

        # Add text annotations
        thresh = cm.max() / 2.
        for i in range(cm.shape[0]):
            for j in range(cm.shape[1]):
                plt.text(j, i, format(cm[i, j], 'd'),
                        ha="center", va="center",
                        color="white" if cm[i, j] > thresh else "black")

        plt.ylabel('True Label')
        plt.xlabel('Predicted Label')
        plt.title('Confusion Matrix')
    else:
        plt.text(0.5, 0.5, 'Confusion Matrix\n\nNo evaluation data available',
                ha='center', va='center', fontsize=12, color='#999999')
        plt.axis('off')

    plt.tight_layout()
    return fig


def create_retrieval_metrics_figure(data: EvaluationData) -> plt.Figure:
    """Create retrieval metrics visualization."""
    fig = plt.figure(figsize=(12, 6))
    fig.suptitle('Retrieval Metrics', fontsize=14, weight='bold')

    # Recall@K metrics
    recall_metrics = [
        ('Recall@1', data.recall_at_1),
        ('Recall@3', data.recall_at_3),
        ('Recall@5', data.recall_at_5),
        ('Recall@10', data.recall_at_10),
    ]

    ax1 = fig.add_subplot(1, 3, 1)
    recall_labels = [r[0] for r in recall_metrics]
    recall_values = [r[1] for r in recall_metrics]

    x_pos = np.arange(len(recall_labels))
    bars = ax1.bar(x_pos, recall_values, color='#2196F3', alpha=0.7)
    ax1.set_xticks(x_pos)
    ax1.set_xticklabels(recall_labels)
    ax1.set_ylabel('Recall')
    ax1.set_title('Recall@K')
    ax1.set_ylim(0, 1)
    ax1.grid(axis='y', alpha=0.3)

    # Add value labels on bars
    for i, v in enumerate(recall_values):
        if v is not None:
            ax1.text(i, v + 0.02, f'{v:.2%}', ha='center', fontsize=9)
        else:
            ax1.text(i, 0.5, 'N/A', ha='center', fontsize=9, color='#999999')

    # Ranking metrics
    ranking_metrics = [
        ('MRR', data.mrr),
        ('MAP', data.map),
        ('NDCG', data.ndcg),
    ]

    ax2 = fig.add_subplot(1, 3, 2)
    rank_labels = [r[0] for r in ranking_metrics]
    rank_values = [r[1] for r in ranking_metrics]

    x_pos = np.arange(len(rank_labels))
    bars = ax2.bar(x_pos, rank_values, color='#4CAF50', alpha=0.7)
    ax2.set_xticks(x_pos)
    ax2.set_xticklabels(rank_labels)
    ax2.set_ylabel('Score')
    ax2.set_title('Ranking Metrics')
    ax2.set_ylim(0, 1)
    ax2.grid(axis='y', alpha=0.3)

    for i, v in enumerate(rank_values):
        if v is not None:
            ax2.text(i, v + 0.02, f'{v:.2%}', ha='center', fontsize=9)
        else:
            ax2.text(i, 0.5, 'N/A', ha='center', fontsize=9, color='#999999')

    # Citation metrics
    ax3 = fig.add_subplot(1, 3, 3)
    citation_metrics = [
        ('Citation\nAccuracy', data.citation_accuracy),
        ('Citation\nPrecision', data.citation_precision),
        ('Citation\nRecall', data.citation_recall),
    ]

    cit_labels = [r[0] for r in citation_metrics]
    cit_values = [r[1] for r in citation_metrics]

    x_pos = np.arange(len(cit_labels))
    bars = ax3.bar(x_pos, cit_values, color='#FF9800', alpha=0.7)
    ax3.set_xticks(x_pos)
    ax3.set_xticklabels(cit_labels, fontsize=8)
    ax3.set_ylabel('Score')
    ax3.set_title('Citation Metrics')
    ax3.set_ylim(0, 1)
    ax3.grid(axis='y', alpha=0.3)

    for i, v in enumerate(cit_values):
        if v is not None:
            ax3.text(i, v + 0.02, f'{v:.2%}', ha='center', fontsize=9)
        else:
            ax3.text(i, 0.5, 'N/A', ha='center', fontsize=9, color='#999999')

    plt.tight_layout()
    return fig


def create_language_metrics_figure(data: EvaluationData) -> plt.Figure:
    """Create language-wise metrics visualization."""
    fig = plt.figure(figsize=(10, 6))
    fig.suptitle('Language-Wise Evaluation', fontsize=14, weight='bold')

    if data.language_metrics:
        languages = list(data.language_metrics.keys())
        f1_scores = [data.language_metrics[lang].get('f1', 0) for lang in languages]

        x_pos = np.arange(len(languages))
        ax = fig.add_subplot(111)
        bars = ax.bar(x_pos, f1_scores, color=['#E91E63', '#9C27B0', '#3F51B5', '#009688', '#FFC107'])
        ax.set_xticks(x_pos)
        ax.set_xticklabels(languages)
        ax.set_ylabel('F1 Score')
        ax.set_title('F1 Score by Language')
        ax.set_ylim(0, 1)
        ax.grid(axis='y', alpha=0.3)

        for i, v in enumerate(f1_scores):
            if v > 0:
                ax.text(i, v + 0.02, f'{v:.2%}', ha='center', fontsize=9)
    else:
        plt.text(0.5, 0.5, 'Language-Wise Metrics\n\nNo evaluation data available',
                ha='center', va='center', fontsize=12, color='#999999')
        plt.axis('off')

    plt.tight_layout()
    return fig


def create_summary_figure(data: EvaluationData) -> plt.Figure:
    """Create summary dashboard figure."""
    fig = plt.figure(figsize=(14, 10))
    fig.suptitle('Evaluation Dashboard - Infrastructure Stakeholder Intelligence',
                 fontsize=16, weight='bold')

    # Add metadata
    info_text = f"Dataset: {data.dataset_name or 'Not specified'}\n"
    info_text += f"Samples: {data.total_samples}\n"
    info_text += f"Date: {data.evaluation_date or 'Not specified'}"

    fig.text(0.02, 0.98, info_text, ha='left', va='top', fontsize=9,
             bbox=dict(boxstyle='round', facecolor='#f0f0f0', alpha=0.8))

    # Create subplots
    gs = fig.add_gridspec(3, 4, hspace=0.3, wspace=0.3)

    # Classification metrics (top row)
    ax1 = fig.add_subplot(gs[0, 0])
    create_metric_card(ax1, 'Macro F1', data.macro_f1, color='#2196F3')

    ax2 = fig.add_subplot(gs[0, 1])
    create_metric_card(ax2, 'Micro F1', data.micro_f1, color='#2196F3')

    ax3 = fig.add_subplot(gs[0, 2])
    create_metric_card(ax3, 'Weighted F1', data.weighted_f1, color='#2196F3')

    ax4 = fig.add_subplot(gs[0, 3])
    create_metric_card(ax4, 'Accuracy', data.accuracy, color='#FF9800')

    # Retrieval metrics (middle row)
    ax5 = fig.add_subplot(gs[1, 0])
    create_metric_card(ax5, 'Recall@1', data.recall_at_1, color='#4CAF50')

    ax6 = fig.add_subplot(gs[1, 1])
    create_metric_card(ax6, 'Recall@5', data.recall_at_5, color='#4CAF50')

    ax7 = fig.add_subplot(gs[1, 2])
    create_metric_card(ax7, 'MRR', data.mrr, color='#4CAF50')

    ax8 = fig.add_subplot(gs[1, 3])
    create_metric_card(ax8, 'NDCG', data.ndcg, color='#4CAF50')

    # Citation and Evidence (bottom row)
    ax9 = fig.add_subplot(gs[2, 0])
    create_metric_card(ax9, 'Citation\nAccuracy', data.citation_accuracy, color='#FF5722')

    ax10 = fig.add_subplot(gs[2, 1])
    create_metric_card(ax10, 'Evidence\nCoverage', data.evidence_coverage, color='#FF5722')

    ax11 = fig.add_subplot(gs[2, 2])
    create_metric_card(ax11, 'Entity\nExtraction', data.entity_extraction_f1, color='#795548')

    ax12 = fig.add_subplot(gs[2, 3])
    create_metric_card(ax12, 'Risk\nIdentification', data.risk_identification_f1, color='#607D8B')

    return fig


def run_evaluation_dashboard():
    """Main function to run the evaluation dashboard."""
    print("=" * 60)
    print("Evaluation Dashboard - Infrastructure Stakeholder Intelligence")
    print("=" * 60)

    if not HAS_MATPLOTLIB:
        print("\nERROR: matplotlib is required for the visualization dashboard.")
        print("Install with: pip install matplotlib")
        return

    # Load evaluation data
    print("\nLoading evaluation data...")
    data = load_evaluation_data()

    if data.total_samples == 0:
        print("\n" + "!" * 60)
        print("WARNING: No evaluation data found.")
        print("This dashboard displays actual evaluation results.")
        print("To add data, create evaluation_data.json in the ml-service directory.")
        print("!" * 60)

    print(f"\nDataset: {data.dataset_name or 'Not specified'}")
    print(f"Total samples: {data.total_samples}")
    print(f"Evaluation date: {data.evaluation_date or 'Not specified'}")

    # Print available metrics
    print("\n" + "-" * 40)
    print("Available Metrics:")
    print("-" * 40)

    metrics_status = {
        'Classification': [
            ('Macro F1', data.macro_f1),
            ('Micro F1', data.micro_f1),
            ('Weighted F1', data.weighted_f1),
            ('Precision', data.precision),
            ('Recall', data.recall),
        ],
        'Retrieval': [
            ('Recall@1', data.recall_at_1),
            ('Recall@3', data.recall_at_3),
            ('Recall@5', data.recall_at_5),
            ('Recall@10', data.recall_at_10),
            ('MRR', data.mrr),
            ('MAP', data.map),
            ('NDCG', data.ndcg),
        ],
        'Citation': [
            ('Accuracy', data.citation_accuracy),
            ('Precision', data.citation_precision),
            ('Recall', data.citation_recall),
        ],
        'Other': [
            ('Evidence Coverage', data.evidence_coverage),
            ('Entity Extraction F1', data.entity_extraction_f1),
            ('Relationship Extraction F1', data.relationship_extraction_f1),
            ('Risk Identification F1', data.risk_identification_f1),
        ]
    }

    for category, metrics in metrics_status.items():
        print(f"\n{category}:")
        for name, value in metrics:
            status = f"{value:.4f}" if value is not None else "Unavailable"
            print(f"  {name}: {status}")

    # Create and show figures
    print("\n" + "=" * 60)
    print("Opening visualization windows...")
    print("=" * 60)

    # Summary dashboard
    fig_summary = create_summary_figure(data)

    # Classification metrics
    fig_class = create_classification_metrics_figure(data)

    # Retrieval metrics
    fig_retrieval = create_retrieval_metrics_figure(data)

    # Language metrics (if available)
    if data.language_metrics:
        fig_lang = create_language_metrics_figure(data)

    print("\nDashboard windows opened.")
    print("Close windows to exit, or press Ctrl+C.")

    plt.show()

    print("\nEvaluation dashboard closed.")


if __name__ == "__main__":
    run_evaluation_dashboard()
