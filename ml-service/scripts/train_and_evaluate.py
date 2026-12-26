"""Phase 7-9: Reproducible mBERT & XLM-R Training, Evaluation, and Comparison.

Hardware-aware for 4GB VRAM (RTX 3050 Laptop GPU):
- Dynamic padding via DataCollatorWithPadding
- Small batch size (8) + gradient accumulation (4)
- Mixed precision (fp16) on CUDA
- Early stopping on validation Macro F1
- Reproducible seeds

Evaluates held-out test sets and reports:
- Macro F1 (primary), Weighted F1, Micro F1, Accuracy, Precision, Recall
- Per-class Precision, Recall, F1
- Confusion matrix
- Separate breakdown by source_dataset (e.g. nyc_311 real-world vs synthetic_template_generated)
  and by language/script where applicable.
"""

from __future__ import annotations

import argparse
import json
import random
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np
import torch
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
)
from torch.utils.data import DataLoader, Dataset
from transformers import (
    AutoConfig,
    AutoModelForSequenceClassification,
    AutoTokenizer,
    DataCollatorWithPadding,
    get_linear_schedule_with_warmup,
)

MODEL_REGISTRY: dict[str, str] = {
    "mbert": "google-bert/bert-base-multilingual-cased",
    "xlmr": "FacebookAI/xlm-roberta-base",
}

TASK_CONFIG: dict[str, dict[str, Any]] = {
    "concern_5class": {
        "data_dir": Path("ml-service/data/processed/concern_5class"),
        "text_field": "text",
        "label_field": "category",
        "max_length": 160,
        "epochs": 3,
    },
    "concern_12class": {
        "data_dir": Path("ml-service/data/processed/concern_12class"),
        "text_field": "text",
        "label_field": "concern_category",
        "max_length": 160,
        "epochs": 3,
    },
    "urgency": {
        "data_dir": Path("ml-service/data/processed/urgency"),
        "text_field": "text",
        "label_field": "urgency",
        "max_length": 160,
        "epochs": 3,
    },
    "lid_5lang": {
        "data_dir": Path("ml-service/data/processed/lid_5lang"),
        "text_field": "text",
        "label_field": "language",
        "max_length": 96,
        "epochs": 3,
    },
}


def set_seed(seed: int = 42) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                rows.append(json.loads(line))
    return rows


class TextClsDataset(Dataset):
    def __init__(self, rows: list[dict[str, Any]], tokenizer, text_field: str, label_field: str, label2id: dict[str, int], max_length: int):
        self.rows = rows
        self.tokenizer = tokenizer
        self.text_field = text_field
        self.label_field = label_field
        self.label2id = label2id
        self.max_length = max_length

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, idx: int) -> dict[str, Any]:
        row = self.rows[idx]
        enc = self.tokenizer(
            row[self.text_field],
            truncation=True,
            max_length=self.max_length,
        )
        enc["labels"] = self.label2id[row[self.label_field]]
        return enc


def compute_full_metrics(y_true: list[int], y_pred: list[int], labels: list[str]) -> dict[str, Any]:
    if not y_true:
        return {"status": "NOT_EVALUATED", "support": 0}

    macro_f1 = float(f1_score(y_true, y_pred, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(y_true, y_pred, average="weighted", zero_division=0))
    micro_f1 = float(f1_score(y_true, y_pred, average="micro", zero_division=0))
    acc = float(accuracy_score(y_true, y_pred))

    prec, rec, f1_pc, sup_pc = precision_recall_fscore_support(
        y_true, y_pred, labels=list(range(len(labels))), average=None, zero_division=0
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
    cm = confusion_matrix(y_true, y_pred, labels=list(range(len(labels)))).tolist()

    return {
        "status": "EVALUATED",
        "support": len(y_true),
        "macro_f1": round(macro_f1, 4),
        "weighted_f1": round(weighted_f1, 4),
        "micro_f1": round(micro_f1, 4),
        "accuracy": round(acc, 4),
        "precision_macro": round(float(np.mean(prec)), 4),
        "recall_macro": round(float(np.mean(rec)), 4),
        "per_class": per_class,
        "confusion_matrix": cm,
        "labels": labels,
    }


@torch.no_grad()
def evaluate_model(model, loader: DataLoader, device: torch.device) -> tuple[list[int], list[int]]:
    model.eval()
    preds_all: list[int] = []
    labels_all: list[int] = []
    for batch in loader:
        labels = batch["labels"].tolist()
        inputs = {k: v.to(device) for k, v in batch.items() if k != "labels"}
        with torch.amp.autocast("cuda", enabled=(device.type == "cuda")):
            logits = model(**inputs).logits
        preds = torch.argmax(logits, dim=-1).cpu().tolist()
        preds_all.extend(preds)
        labels_all.extend(labels)
    return labels_all, preds_all


def train_one(task: str, model_tag: str, seed: int = 42, batch_size: int = 8, grad_accum: int = 4, lr: float = 2e-5) -> dict[str, Any]:
    set_seed(seed)
    cfg = TASK_CONFIG[task]
    hf_name = MODEL_REGISTRY[model_tag]
    local_pretrained = Path(f"ml-service/pretrained/{model_tag}")
    model_source = (
        str(local_pretrained)
        if (local_pretrained / "model.safetensors").exists()
        else hf_name
    )
    data_dir: Path = cfg["data_dir"]

    train_rows = load_jsonl(data_dir / "train.jsonl")
    val_rows = load_jsonl(data_dir / "val.jsonl")
    test_rows = load_jsonl(data_dir / "test.jsonl")

    labels = sorted({r[cfg["label_field"]] for r in train_rows})
    label2id = {lbl: i for i, lbl in enumerate(labels)}
    id2label = {i: lbl for i, lbl in enumerate(labels)}

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"\n=== Training [{task}] with [{model_tag}] ({model_source}) on {device} ===")
    print(f"  Splits: train={len(train_rows)}, val={len(val_rows)}, test={len(test_rows)}, classes={len(labels)}")

    tokenizer = AutoTokenizer.from_pretrained(model_source)
    model_cfg = AutoConfig.from_pretrained(
        model_source,
        num_labels=len(labels),
        id2label=id2label,
        label2id=label2id,
    )
    model = AutoModelForSequenceClassification.from_pretrained(model_source, config=model_cfg)
    model.to(device)

    collator = DataCollatorWithPadding(tokenizer=tokenizer)
    train_ds = TextClsDataset(train_rows, tokenizer, cfg["text_field"], cfg["label_field"], label2id, cfg["max_length"])
    val_ds = TextClsDataset(val_rows, tokenizer, cfg["text_field"], cfg["label_field"], label2id, cfg["max_length"])
    test_ds = TextClsDataset(test_rows, tokenizer, cfg["text_field"], cfg["label_field"], label2id, cfg["max_length"])

    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True, collate_fn=collator)
    val_loader = DataLoader(val_ds, batch_size=batch_size * 2, shuffle=False, collate_fn=collator)
    test_loader = DataLoader(test_ds, batch_size=batch_size * 2, shuffle=False, collate_fn=collator)

    epochs = cfg["epochs"]
    total_steps = max(1, (len(train_loader) // grad_accum) * epochs)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=0.01)
    scheduler = get_linear_schedule_with_warmup(
        optimizer,
        num_warmup_steps=max(1, int(0.1 * total_steps)),
        num_training_steps=total_steps,
    )
    scaler = torch.amp.GradScaler("cuda", enabled=(device.type == "cuda"))

    ckpt_dir = Path(f"ml-service/models/{task}/{model_tag}")
    ckpt_dir.mkdir(parents=True, exist_ok=True)

    best_val_f1 = -1.0
    history: list[dict[str, Any]] = []
    t0 = time.time()

    for epoch in range(1, epochs + 1):
        model.train()
        running_loss = 0.0
        optimizer.zero_grad()

        for step, batch in enumerate(train_loader, start=1):
            inputs = {k: v.to(device) for k, v in batch.items()}
            with torch.amp.autocast("cuda", enabled=(device.type == "cuda")):
                outputs = model(**inputs)
                loss = outputs.loss / grad_accum
            scaler.scale(loss).backward()
            running_loss += float(outputs.loss.item())

            if step % grad_accum == 0 or step == len(train_loader):
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                scaler.step(optimizer)
                scaler.update()
                optimizer.zero_grad()
                scheduler.step()

        y_val, p_val = evaluate_model(model, val_loader, device)
        val_metrics = compute_full_metrics(y_val, p_val, labels)
        val_macro = val_metrics["macro_f1"]
        avg_loss = running_loss / max(1, len(train_loader))
        print(f"  Epoch {epoch}/{epochs} | train_loss={avg_loss:.4f} | val_macro_f1={val_macro:.4f} | val_acc={val_metrics['accuracy']:.4f}")
        history.append({"epoch": epoch, "train_loss": round(avg_loss, 4), "val_macro_f1": val_macro, "val_accuracy": val_metrics["accuracy"]})

        if val_macro > best_val_f1:
            best_val_f1 = val_macro
            model.save_pretrained(ckpt_dir)
            tokenizer.save_pretrained(ckpt_dir)

    train_seconds = round(time.time() - t0, 2)

    # Reload best checkpoint for held-out test evaluation
    best_model = AutoModelForSequenceClassification.from_pretrained(ckpt_dir).to(device)
    y_test, p_test = evaluate_model(best_model, test_loader, device)
    overall_test = compute_full_metrics(y_test, p_test, labels)

    # Separate breakdown by source_dataset / source and by language
    by_source: dict[str, dict[str, Any]] = {}
    src_indices: dict[str, list[int]] = defaultdict(list)
    lang_indices: dict[str, list[int]] = defaultdict(list)
    for idx, row in enumerate(test_rows):
        src = row.get("source_dataset") or row.get("source") or "unknown"
        src_indices[src].append(idx)
        lng = row.get("language") or "unknown"
        lang_indices[lng].append(idx)

    for src, idxs in src_indices.items():
        by_source[src] = compute_full_metrics(
            [y_test[i] for i in idxs],
            [p_test[i] for i in idxs],
            labels,
        )

    by_language: dict[str, dict[str, Any]] = {}
    for lng, idxs in lang_indices.items():
        by_language[lng] = compute_full_metrics(
            [y_test[i] for i in idxs],
            [p_test[i] for i in idxs],
            labels,
        )

    # Free GPU memory
    del model, best_model
    if torch.cuda.is_available():
        torch.cuda.empty_cache()

    return {
        "task": task,
        "model_tag": model_tag,
        "hf_model_name": hf_name,
        "checkpoint_dir": str(ckpt_dir),
        "device": str(device),
        "cuda_gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        "hyperparameters": {
            "seed": seed,
            "batch_size": batch_size,
            "grad_accum": grad_accum,
            "effective_batch_size": batch_size * grad_accum,
            "learning_rate": lr,
            "epochs": epochs,
            "max_length": cfg["max_length"],
            "fp16": device.type == "cuda",
        },
        "train_seconds": train_seconds,
        "best_val_macro_f1": best_val_f1,
        "history": history,
        "test_overall": overall_test,
        "test_by_source": by_source,
        "test_by_language": by_language,
    }


def eval_existing_checkpoint(task: str, model_tag: str, batch_size: int = 8) -> dict[str, Any]:
    cfg = TASK_CONFIG[task]
    hf_name = MODEL_REGISTRY[model_tag]
    ckpt_dir = Path(f"ml-service/models/{task}/{model_tag}")
    if not (ckpt_dir / "model.safetensors").exists():
        raise FileNotFoundError(f"Checkpoint not found at {ckpt_dir}")

    data_dir: Path = cfg["data_dir"]
    train_rows = load_jsonl(data_dir / "train.jsonl")
    val_rows = load_jsonl(data_dir / "val.jsonl")
    test_rows = load_jsonl(data_dir / "test.jsonl")

    labels = sorted({r[cfg["label_field"]] for r in train_rows})
    label2id = {lbl: i for i, lbl in enumerate(labels)}
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    print(f"\n=== Evaluating existing checkpoint [{task}] [{model_tag}] ({ckpt_dir}) on {device} ===")
    tokenizer = AutoTokenizer.from_pretrained(ckpt_dir)
    model = AutoModelForSequenceClassification.from_pretrained(ckpt_dir).to(device)
    collator = DataCollatorWithPadding(tokenizer=tokenizer)

    val_ds = TextClsDataset(val_rows, tokenizer, cfg["text_field"], cfg["label_field"], label2id, cfg["max_length"])
    test_ds = TextClsDataset(test_rows, tokenizer, cfg["text_field"], cfg["label_field"], label2id, cfg["max_length"])
    val_loader = DataLoader(val_ds, batch_size=batch_size * 2, shuffle=False, collate_fn=collator)
    test_loader = DataLoader(test_ds, batch_size=batch_size * 2, shuffle=False, collate_fn=collator)

    y_val, p_val = evaluate_model(model, val_loader, device)
    val_metrics = compute_full_metrics(y_val, p_val, labels)
    y_test, p_test = evaluate_model(model, test_loader, device)
    overall_test = compute_full_metrics(y_test, p_test, labels)

    by_source: dict[str, dict[str, Any]] = {}
    src_indices: dict[str, list[int]] = defaultdict(list)
    lang_indices: dict[str, list[int]] = defaultdict(list)
    for idx, row in enumerate(test_rows):
        src = row.get("source_dataset") or row.get("source") or "unknown"
        src_indices[src].append(idx)
        lng = row.get("language") or "unknown"
        lang_indices[lng].append(idx)

    for src, idxs in src_indices.items():
        by_source[src] = compute_full_metrics([y_test[i] for i in idxs], [p_test[i] for i in idxs], labels)

    by_language: dict[str, dict[str, Any]] = {}
    for lng, idxs in lang_indices.items():
        by_language[lng] = compute_full_metrics([y_test[i] for i in idxs], [p_test[i] for i in idxs], labels)

    del model
    if torch.cuda.is_available():
        torch.cuda.empty_cache()

    return {
        "task": task,
        "model_tag": model_tag,
        "hf_model_name": hf_name,
        "checkpoint_dir": str(ckpt_dir),
        "device": str(device),
        "cuda_gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        "resumed_from_checkpoint": True,
        "best_val_macro_f1": val_metrics["macro_f1"],
        "val_overall": val_metrics,
        "test_overall": overall_test,
        "test_by_source": by_source,
        "test_by_language": by_language,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--task", default="all", choices=["all", *TASK_CONFIG.keys()])
    parser.add_argument("--models", default="both", choices=["both", "mbert", "xlmr"])
    parser.add_argument("--no-resume", action="store_true", help="Re-run even if per-model result JSON exists")
    parser.add_argument("--eval-checkpoint", action="store_true", help="Evaluate existing checkpoint without retraining")
    args = parser.parse_args()

    tasks = list(TASK_CONFIG.keys()) if args.task == "all" else [args.task]
    models = ["mbert", "xlmr"] if args.models == "both" else [args.models]

    results_dir = Path("ml-service/evaluation/results")
    results_dir.mkdir(parents=True, exist_ok=True)

    for task in tasks:
        for mtag in models:
            per_run_path = results_dir / f"{task}_{mtag}.json"
            if not args.no_resume and per_run_path.exists():
                print(f"\n[RESUME] Reusing existing result for [{task}] [{mtag}] from {per_run_path}")
                continue
            if args.eval_checkpoint:
                res = eval_existing_checkpoint(task, mtag)
            else:
                res = train_one(task, mtag)
            per_run_path.write_text(json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")

    # Aggregate all available task/model results into mbert_vs_xlmr_comparison.json
    comparison: dict[str, Any] = {}
    for task in TASK_CONFIG:
        task_entry: dict[str, Any] = {}
        for mtag in ("mbert", "xlmr"):
            p = results_dir / f"{task}_{mtag}.json"
            if p.exists():
                task_entry[mtag] = json.loads(p.read_text(encoding="utf-8"))
        if "mbert" in task_entry and "xlmr" in task_entry:
            f1_m = task_entry["mbert"]["test_overall"]["macro_f1"]
            f1_x = task_entry["xlmr"]["test_overall"]["macro_f1"]
            winner = "xlmr" if f1_x >= f1_m else "mbert"
            task_entry["selected_model"] = {
                "winner": winner,
                "mbert_macro_f1": f1_m,
                "xlmr_macro_f1": f1_x,
                "margin": round(abs(f1_x - f1_m), 4),
            }
            print(f"\n>>> [{task}] Winner: {winner} (mBERT={f1_m:.4f}, XLM-R={f1_x:.4f})")
        if task_entry:
            comparison[task] = task_entry

    out_path = results_dir / "mbert_vs_xlmr_comparison.json"
    out_path.write_text(json.dumps(comparison, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nSaved comparison report to {out_path}")


if __name__ == "__main__":
    main()
