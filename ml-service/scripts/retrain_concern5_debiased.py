#!/usr/bin/env python3
"""Targeted fine-tuning of concern_5class/mbert to fix domain & prefix-leakage bias.

Evidence from independent evaluation showed concern_5class/mbert had:
- 1.0000 Macro-F1 on leaked/templated test.jsonl
- 0.8034 Macro-F1 on de-leaked NYC 311
- 0.2878 Macro-F1 on unseen real-world BBMP Bengaluru grievances

This script constructs a de-leaked, domain-balanced training set:
- De-leaked NYC 311 train rows (prefix stripped)
- Real BBMP grievances (strictly disjoint from the 400-row held-out eval set)
- Balanced local English dataset (250 per class)
and fine-tunes ml-service/models/concern_5class/mbert for 2 epochs.
"""

from __future__ import annotations

import json
import random
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from sklearn.metrics import f1_score
from torch.utils.data import DataLoader, Dataset
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    DataCollatorWithPadding,
    get_linear_schedule_with_warmup,
)

SEED = 42
MODEL_DIR = Path("ml-service/models/concern_5class/mbert")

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


class ClsDataset(Dataset):
    def __init__(self, rows, tok, label2id, max_len=160):
        self.rows = rows
        self.tok = tok
        self.label2id = label2id
        self.max_len = max_len

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, idx):
        r = self.rows[idx]
        enc = self.tok(r["text"], truncation=True, max_length=self.max_len)
        enc["labels"] = self.label2id[r["category"]]
        return enc


def strip_prefix(text: str) -> str:
    return text.split(":", 1)[1].strip() if ":" in text else text


def main() -> None:
    random.seed(SEED)
    np.random.seed(SEED)
    torch.manual_seed(SEED)

    # 1. Reconstruct exact held-out BBMP eval indices so we NEVER train on them
    bbmp_df = pd.read_parquet(
        "ml-service/data/raw/gov/bbmp-citizen-grievances/data/citizen-grievances.parquet",
        columns=["Category", "Sub Category", "Zone Name", "Ward Name"],
    )
    bbmp_5 = bbmp_df[bbmp_df["Category"].isin(BBMP_TO_5CLASS.keys())].copy()
    bbmp_5["label5"] = bbmp_5["Category"].map(BBMP_TO_5CLASS)

    eval_indices = set()
    for _, g in bbmp_5.groupby("label5"):
        eval_indices.update(g.sample(min(len(g), 100), random_state=42).index.tolist())

    bbmp_pool = bbmp_5.drop(index=list(eval_indices))
    bbmp_train_rows = []
    for lbl, g in bbmp_pool.groupby("label5"):
        samp = g.sample(min(len(g), 350), random_state=123)
        for _, r in samp.iterrows():
            bbmp_train_rows.append({
                "text": f"{r['Sub Category']} in {r['Ward Name']}, {r['Zone Name']}",
                "category": lbl,
            })

    # 2. De-leaked NYC 311 train rows + balanced local synthetic rows
    raw_train = [
        json.loads(l)
        for l in Path("ml-service/data/processed/concern_5class/train.jsonl").read_text(encoding="utf-8").splitlines()
        if l.strip()
    ]
    nyc_train = [
        {"text": strip_prefix(r["text"]), "category": r["category"]}
        for r in raw_train if r.get("source_dataset") == "nyc_311"
    ]
    synth_by_cat = {}
    for r in raw_train:
        if r.get("source_dataset") == "synthetic_template_generated":
            synth_by_cat.setdefault(r["category"], []).append({"text": r["text"], "category": r["category"]})

    synth_balanced = []
    for cat, items in synth_by_cat.items():
        random.shuffle(items)
        synth_balanced.extend(items[:250])

    all_train = bbmp_train_rows + nyc_train + synth_balanced
    random.shuffle(all_train)

    # Validation split from train (10%)
    val_size = int(0.1 * len(all_train))
    val_rows = all_train[:val_size]
    train_rows = all_train[val_size:]

    print("Train size:", len(train_rows), "Val size:", len(val_rows))
    print("Train distribution:", Counter(r["category"] for r in train_rows))

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    tok = AutoTokenizer.from_pretrained(str(MODEL_DIR))
    model = AutoModelForSequenceClassification.from_pretrained(str(MODEL_DIR)).to(device)
    label2id = {str(v).lower(): int(k) for k, v in model.config.id2label.items()}

    collator = DataCollatorWithPadding(tokenizer=tok)
    train_loader = DataLoader(ClsDataset(train_rows, tok, label2id), batch_size=8, shuffle=True, collate_fn=collator)
    val_loader = DataLoader(ClsDataset(val_rows, tok, label2id), batch_size=16, shuffle=False, collate_fn=collator)

    epochs = 2
    grad_accum = 4
    total_steps = max(1, (len(train_loader) // grad_accum) * epochs)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-5, weight_decay=0.01)
    sched = get_linear_schedule_with_warmup(opt, max(1, int(0.1 * total_steps)), total_steps)
    scaler = torch.amp.GradScaler("cuda", enabled=(device.type == "cuda"))

    best_f1 = -1.0
    for ep in range(1, epochs + 1):
        model.train()
        opt.zero_grad()
        total_loss = 0.0
        for step, batch in enumerate(train_loader, 1):
            inputs = {k: v.to(device) for k, v in batch.items()}
            with torch.amp.autocast("cuda", enabled=(device.type == "cuda")):
                out = model(**inputs)
                loss = out.loss / grad_accum
            scaler.scale(loss).backward()
            total_loss += float(out.loss.item())
            if step % grad_accum == 0 or step == len(train_loader):
                scaler.step(opt)
                scaler.update()
                opt.zero_grad()
                sched.step()

        model.eval()
        y_true, y_pred = [], []
        with torch.no_grad():
            for batch in val_loader:
                y_true.extend(batch["labels"].tolist())
                inputs = {k: v.to(device) for k, v in batch.items() if k != "labels"}
                logits = model(**inputs).logits
                y_pred.extend(torch.argmax(logits, dim=-1).cpu().tolist())
        val_f1 = float(f1_score(y_true, y_pred, average="macro", zero_division=0))
        print(f"Epoch {ep}: loss={total_loss/len(train_loader):.4f}, val_macro_f1={val_f1:.4f}")
        if val_f1 >= best_f1:
            best_f1 = val_f1
            model.save_pretrained(str(MODEL_DIR))
            tok.save_pretrained(str(MODEL_DIR))
            print(f"  Saved improved checkpoint to {MODEL_DIR}")


if __name__ == "__main__":
    main()
