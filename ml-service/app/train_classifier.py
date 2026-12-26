"""Training script for multilingual infrastructure feedback classification.

Uses mBERT and XLM-R for 5-category classification.
Designed for 4GB VRAM with gradient accumulation.

Categories: environmental, social, technical, financial, legal

Usage:
    python -m app.train_classifier --config config/train_config.yaml
"""

import argparse
import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Dataset
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    DataCollatorWithPadding,
    get_scheduler,
)
from datasets import load_dataset, Dataset as HFDataset


@dataclass
class TrainingConfig:
    """Training configuration."""
    model_name: str = "google-bert/bert-base-multilingual-cased"
    train_file: str = "data/classification/english/train.jsonl"
    val_file: str = "data/classification/english/val.jsonl"
    test_file: str = "data/classification/english/test.jsonl"
    output_dir: str = "models/classification"
    max_length: int = 256
    batch_size: int = 8
    gradient_accumulation_steps: int = 4
    learning_rate: float = 2e-5
    num_epochs: int = 3
    warmup_steps: int = 500
    seed: int = 42
    device: str = "cuda" if torch.cuda.is_available() else "cpu"


class ClassificationDataset(Dataset):
    """Dataset for classification."""

    def __init__(self, data: list, tokenizer, max_length: int = 256):
        self.data = data
        self.tokenizer = tokenizer
        self.max_length = max_length
        self.label2id = {cat: i for i, cat in enumerate(
            ["environmental", "financial", "legal", "social", "technical"]
        )}

    def __len__(self):
        return len(self.data)

    def __getitem__(self, idx):
        item = self.data[idx]
        text = item["text"]
        label = self.label2id[item["category"]]

        encoding = self.tokenizer(
            text,
            truncation=True,
            max_length=self.max_length,
            return_tensors="pt",
        )

        return {
            "input_ids": encoding["input_ids"].squeeze(0),
            "attention_mask": encoding["attention_mask"].squeeze(0),
            "labels": torch.tensor(label, dtype=torch.long),
        }


def load_jsonl(path: str) -> list:
    """Load JSONL file."""
    data = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                data.append(json.loads(line))
    return data


def compute_metrics(eval_pred):
    """Compute accuracy and F1 metrics."""
    import numpy as np
    from sklearn.metrics import accuracy_score, f1_score, precision_recall_fscore_support

    predictions, labels = eval_pred
    predictions = np.argmax(predictions, axis=1)

    accuracy = accuracy_score(labels, predictions)
    f1 = f1_score(labels, predictions, average="weighted")

    precision, recall, f1_per_class, _ = precision_recall_fscore_support(
        labels, predictions, average=None, zero_division=0
    )

    return {
        "accuracy": accuracy,
        "f1_weighted": f1,
        "precision_weighted": float(np.mean(precision)),
        "recall_weighted": float(np.mean(recall)),
    }


def train(config: TrainingConfig):
    """Train the classification model."""
    print(f"Training with config: {config}")
    print(f"Device: {config.device}")

    # Set seed
    torch.manual_seed(config.seed)

    # Load tokenizer
    tokenizer = AutoTokenizer.from_pretrained(config.model_name)

    # Load datasets
    train_data = load_jsonl(config.train_file)
    val_data = load_jsonl(config.val_file)

    print(f"Loaded {len(train_data)} training, {len(val_data)} validation records")

    train_dataset = ClassificationDataset(train_data, tokenizer, config.max_length)
    val_dataset = ClassificationDataset(val_data, tokenizer, config.max_length)

    # Create dataloaders
    train_loader = DataLoader(
        train_dataset,
        batch_size=config.batch_size,
        shuffle=True,
        collate_fn=DataCollatorWithPadding(tokenizer),
    )
    val_loader = DataLoader(
        val_dataset,
        batch_size=config.batch_size,
        collate_fn=DataCollatorWithPadding(tokenizer),
    )

    # Load model
    model = AutoModelForSequenceClassification.from_pretrained(
        config.model_name,
        num_labels=5,
        id2label={i: cat for i, cat in enumerate(
            ["environmental", "financial", "legal", "social", "technical"]
        )},
        label2id={cat: i for i, cat in enumerate(
            ["environmental", "financial", "legal", "social", "technical"]
        )},
    )

    model.to(config.device)

    # Optimizer and scheduler
    optimizer = torch.optim.AdamW(model.parameters(), lr=config.learning_rate)
    num_training_steps = len(train_loader) * config.num_epochs
    scheduler = get_scheduler(
        "linear",
        optimizer=optimizer,
        num_warmup_steps=config.warmup_steps,
        num_training_steps=num_training_steps,
    )

    # Training loop with gradient accumulation
    model.train()
    total_loss = 0
    global_step = 0

    for epoch in range(config.num_epochs):
        print(f"\nEpoch {epoch + 1}/{config.num_epochs}")
        epoch_loss = 0

        for step, batch in enumerate(train_loader):
            batch = {k: v.to(config.device) for k, v in batch.items()}

            outputs = model(**batch)
            loss = outputs.loss / config.gradient_accumulation_steps
            loss.backward()

            epoch_loss += loss.item()
            total_loss += loss.item()

            if (step + 1) % config.gradient_accumulation_steps == 0:
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                optimizer.step()
                scheduler.step()
                optimizer.zero_grad()
                global_step += 1

            if global_step % 100 == 0:
                print(f"  Step {global_step}, Loss: {loss.item() * config.gradient_accumulation_steps:.4f}")

        print(f"  Epoch {epoch + 1} avg loss: {epoch_loss / len(train_loader):.4f}")

    # Save model
    os.makedirs(config.output_dir, exist_ok=True)
    model.save_pretrained(config.output_dir)
    tokenizer.save_pretrained(config.output_dir)

    print(f"\nModel saved to {config.output_dir}")

    # Evaluate
    model.eval()
    all_preds = []
    all_labels = []

    with torch.no_grad():
        for batch in val_loader:
            batch = {k: v.to(config.device) for k, v in batch.items()}
            outputs = model(**batch)
            predictions = torch.argmax(outputs.logits, dim=-1)
            all_preds.extend(predictions.cpu().numpy())
            all_labels.extend(batch["labels"].cpu().numpy())

    metrics = compute_metrics((all_preds, all_labels))
    print(f"\nValidation metrics: {metrics}")

    return metrics


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="google-bert/bert-base-multilingual-cased")
    parser.add_argument("--train-file", default="data/classification/english/train.jsonl")
    parser.add_argument("--val-file", default="data/classification/english/val.jsonl")
    parser.add_argument("--test-file", default="data/classification/english/test.jsonl")
    parser.add_argument("--output-dir", default="models/classification")
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--lr", type=float, default=2e-5)
    args = parser.parse_args()

    config = TrainingConfig(
        model_name=args.model,
        train_file=args.train_file,
        val_file=args.val_file,
        test_file=args.test_file,
        output_dir=args.output_dir,
        num_epochs=args.epochs,
        batch_size=args.batch_size,
        learning_rate=args.lr,
    )

    train(config)


if __name__ == "__main__":
    main()