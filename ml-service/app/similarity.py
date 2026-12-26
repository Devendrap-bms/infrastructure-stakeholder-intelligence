"""Multilingual Semantic Similarity, Duplicate Detection, and Romanized Normalization."""

from __future__ import annotations

import json
import math
import re
from collections import Counter
from pathlib import Path
from typing import Any, Optional

_LEXICON_DIR = Path(__file__).resolve().parents[1] / "data" / "processed" / "transliteration"
_TE_LEXICON: dict[str, str] = {}
_KN_LEXICON: dict[str, str] = {}
_EMBED_MODEL: Any = None
_EMBED_MODEL_NAME: Optional[str] = None


def load_transliteration_lexicons() -> tuple[int, int]:
    """Load Aksharantar Romanized->Native word lexicons if present."""
    global _TE_LEXICON, _KN_LEXICON
    te_path = _LEXICON_DIR / "aksharantar_tel_lexicon.json"
    kn_path = _LEXICON_DIR / "aksharantar_kan_lexicon.json"
    if te_path.exists() and not _TE_LEXICON:
        _TE_LEXICON = json.loads(te_path.read_text(encoding="utf-8"))
    if kn_path.exists() and not _KN_LEXICON:
        _KN_LEXICON = json.loads(kn_path.read_text(encoding="utf-8"))
    return len(_TE_LEXICON), len(_KN_LEXICON)


def normalize_text(text: str, language: Optional[str] = None) -> str:
    """Normalize text without modifying original text.

    For Romanized Telugu (te-Latn) or Kannada (kn-Latn), appends native-script
    Aksharantar lexicon matches when available to improve cross-script matching.
    """
    cleaned = re.sub(r"\s+", " ", text.strip())
    if not cleaned:
        return ""
    load_transliteration_lexicons()
    tokens = re.findall(r"[A-Za-z]+", cleaned.lower())
    if language == "te-Latn" and _TE_LEXICON:
        mapped = [_TE_LEXICON[t] for t in tokens if t in _TE_LEXICON]
        if mapped:
            return f"{cleaned} ({' '.join(mapped)})"
    elif language == "kn-Latn" and _KN_LEXICON:
        mapped = [_KN_LEXICON[t] for t in tokens if t in _KN_LEXICON]
        if mapped:
            return f"{cleaned} ({' '.join(mapped)})"
    return cleaned


def is_similarity_model_ready() -> bool:
    """Return True if the SentenceTransformer model is loaded."""
    return _EMBED_MODEL is not None


def load_similarity_model(
    model_name: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
    local_files_only: bool = True,
    device: str = "cpu",
) -> bool:
    """Optionally load multilingual SentenceTransformer for semantic similarity."""
    global _EMBED_MODEL, _EMBED_MODEL_NAME
    if _EMBED_MODEL is not None:
        return True
    try:
        from sentence_transformers import SentenceTransformer

        _EMBED_MODEL = SentenceTransformer(
            model_name,
            device=device,
            local_files_only=local_files_only,
        )
        _EMBED_MODEL_NAME = model_name
        return True
    except Exception:
        _EMBED_MODEL = None
        _EMBED_MODEL_NAME = None
        return False


def _ngram_vector(text: str) -> Counter[str]:
    norm = re.sub(r"\s+", " ", text.lower().strip())
    words = re.findall(r"\w+", norm)
    grams: list[str] = list(words)
    for w in words:
        if len(w) >= 3:
            grams.extend(w[i : i + 3] for i in range(len(w) - 2))
    return Counter(grams)


def _cosine_counter(a: Counter[str], b: Counter[str]) -> float:
    if not a or not b:
        return 0.0
    common = set(a.keys()) & set(b.keys())
    num = sum(a[k] * b[k] for k in common)
    den_a = math.sqrt(sum(v * v for v in a.values()))
    den_b = math.sqrt(sum(v * v for v in b.values()))
    if den_a == 0.0 or den_b == 0.0:
        return 0.0
    return num / (den_a * den_b)


def compute_similarity(
    query_text: str,
    candidates: list[str],
    query_language: Optional[str] = None,
    candidate_languages: Optional[list[Optional[str]]] = None,
    duplicate_threshold: float = 0.85,
) -> dict[str, Any]:
    """Compute similarity scores between query_text and candidate texts."""
    q_norm = normalize_text(query_text, query_language)
    c_langs = candidate_languages or [None] * len(candidates)
    c_norms = [normalize_text(c, lng) for c, lng in zip(candidates, c_langs)]

    if _EMBED_MODEL is not None and candidates:
        all_texts = [q_norm] + c_norms
        embs = _EMBED_MODEL.encode(all_texts, normalize_embeddings=True)
        q_emb = embs[0]
        scores = [float(max(0.0, min(1.0, float(q_emb @ embs[i + 1])))) for i in range(len(candidates))]
        method = "multilingual_embedding"
        model_name = _EMBED_MODEL_NAME
    else:
        q_vec = _ngram_vector(q_norm)
        scores = [round(_cosine_counter(q_vec, _ngram_vector(c)), 4) for c in c_norms]
        method = "lexical_ngram_fallback"
        model_name = None

    matches = [
        {
            "index": i,
            "score": round(float(s), 4),
            "isDuplicate": float(s) >= duplicate_threshold,
        }
        for i, s in enumerate(scores)
    ]
    matches.sort(key=lambda x: x["score"], reverse=True)
    return {
        "method": method,
        "modelName": model_name,
        "duplicateThreshold": duplicate_threshold,
        "hasDuplicate": any(m["isDuplicate"] for m in matches),
        "matches": matches,
    }
