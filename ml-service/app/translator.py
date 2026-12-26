"""Multilingual Translation and Romanized Transliteration Service.

Supports translation between English (en) and:
- Telugu native script (te)
- Romanized Telugu (te-Latn)
- Kannada native script (kn)
- Romanized Kannada (kn-Latn)

Uses Meta's free, open-source `facebook/nllb-200-distilled-600M` model with
Aksharantar lexicon + phonetic transliteration preprocessing for Romanized
inputs and deterministic Unicode-to-Latin transliteration for Romanized outputs.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Optional

import torch

from app.similarity import (
    _KN_LEXICON,
    _TE_LEXICON,
    load_transliteration_lexicons,
)

logger = logging.getLogger(__name__)

TRANSLATION_MODEL_NAME = "facebook/nllb-200-distilled-600M"

NLLB_LANG_MAP = {
    "en": "eng_Latn",
    "te": "tel_Telu",
    "te-Latn": "tel_Telu",
    "kn": "kan_Knda",
    "kn-Latn": "kan_Knda",
}

# Common English infrastructure / domain words that frequently appear in
# code-mixed Romanized Telugu/Kannada feedback and should not be mangled by
# phonetic transliteration into native script.
_PRESERVE_ENGLISH_WORDS = {
    "road", "roads", "water", "drainage", "sewage", "construction", "highway",
    "metro", "bridge", "flyover", "project", "projects", "school", "schools",
    "hospital", "hospitals", "budget", "cost", "delay", "delayed", "delays",
    "power", "electricity", "electric", "traffic", "noise", "dust", "pollution",
    "flood", "flooding", "pipeline", "pipe", "pipes", "station", "bus", "train",
    "railway", "substation", "transformer", "park", "lake", "river", "area",
    "ward", "zone", "city", "village", "town", "district", "state", "street",
    "light", "lights", "streetlight", "garbage", "waste", "air", "soil",
    "land", "acquisition", "compensation", "safety", "health", "problem",
    "problems", "issue", "issues", "work", "works", "repair", "broken",
    "damaged", "pothole", "potholes", "signal", "signals", "crossing",
    "footpath", "sidewalk", "tunnel", "canal", "dam", "tank", "borewell",
    "km", "rs", "inr", "crore", "lakh", "lakhs", "meter", "meters",
    "eia", "esia", "dpr", "bbmp", "nhai", "bwssb", "bescom", "hmws",
}

_TRANSLATOR_MODEL: Any = None
_TRANSLATOR_TOKENIZER: Any = None
_TRANSLATOR_DEVICE: str = "cpu"
_TRANSLATOR_READY: bool = False


def is_translator_ready() -> bool:
    """Return True if the NLLB translation model is loaded."""
    return _TRANSLATOR_READY and _TRANSLATOR_MODEL is not None and _TRANSLATOR_TOKENIZER is not None


def load_translation_model(
    model_name: str = TRANSLATION_MODEL_NAME,
    device: Optional[str] = None,
    local_files_only: bool = False,
) -> bool:
    """Load the NLLB-200 translation model."""
    global _TRANSLATOR_MODEL, _TRANSLATOR_TOKENIZER, _TRANSLATOR_DEVICE, _TRANSLATOR_READY
    if is_translator_ready():
        return True
    try:
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

        target_device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        tokenizer = AutoTokenizer.from_pretrained(model_name, local_files_only=local_files_only)
        dtype = torch.float16 if target_device == "cuda" else torch.float32
        model = AutoModelForSeq2SeqLM.from_pretrained(
            model_name,
            dtype=dtype,
            local_files_only=local_files_only,
        )
        model.to(target_device)
        model.eval()

        _TRANSLATOR_TOKENIZER = tokenizer
        _TRANSLATOR_MODEL = model
        _TRANSLATOR_DEVICE = target_device
        _TRANSLATOR_READY = True
        logger.info("Loaded translation model %s on %s (%s)", model_name, target_device, dtype)
        return True
    except Exception as exc:
        logger.warning("Could not load translation model %s: %s", model_name, exc)
        _TRANSLATOR_READY = False
        return False


# ---------------------------------------------------------------------------
# Phonetic Romanized -> Native Script (Telugu / Kannada) for OOV words
# ---------------------------------------------------------------------------

_TELUGU_OFFSETS = {
    "vowels_indep": {
        "aa": "\u0C06", "a": "\u0C05", "ii": "\u0C08", "ee": "\u0C08", "i": "\u0C07",
        "uu": "\u0C0A", "oo": "\u0C0A", "u": "\u0C09", "e": "\u0C0E", "ai": "\u0C10",
        "o": "\u0C12", "au": "\u0C14", "ou": "\u0C14",
    },
    "vowels_dep": {
        "aa": "\u0C3E", "a": "", "ii": "\u0C40", "ee": "\u0C40", "i": "\u0C3F",
        "uu": "\u0C42", "oo": "\u0C42", "u": "\u0C41", "e": "\u0C46", "ai": "\u0C48",
        "o": "\u0C4A", "au": "\u0C4C", "ou": "\u0C4C",
    },
    "consonants": {
        "kh": "\u0C16", "gh": "\u0C18", "chh": "\u0C1B", "ch": "\u0C1A", "jh": "\u0C1D",
        "th": "\u0C25", "dh": "\u0C27", "ph": "\u0C2B", "bh": "\u0C2D", "sh": "\u0C36",
        "k": "\u0C15", "g": "\u0C17", "c": "\u0C1A", "j": "\u0C1C", "t": "\u0C24",
        "d": "\u0C26", "n": "\u0C28", "p": "\u0C2A", "f": "\u0C2B", "b": "\u0C2C",
        "m": "\u0C2E", "y": "\u0C2F", "r": "\u0C30", "l": "\u0C32", "v": "\u0C35",
        "w": "\u0C35", "s": "\u0C38", "h": "\u0C39", "z": "\u0C1C",
    },
    "virama": "\u0C4D",
    "anusvara": "\u0C02",
}

_KANNADA_OFFSETS = {
    "vowels_indep": {
        "aa": "\u0C86", "a": "\u0C85", "ii": "\u0C88", "ee": "\u0C88", "i": "\u0C87",
        "uu": "\u0C8A", "oo": "\u0C8A", "u": "\u0C89", "e": "\u0C8E", "ai": "\u0C90",
        "o": "\u0C92", "au": "\u0C94", "ou": "\u0C94",
    },
    "vowels_dep": {
        "aa": "\u0CBE", "a": "", "ii": "\u0CC0", "ee": "\u0CC0", "i": "\u0CBF",
        "uu": "\u0CC2", "oo": "\u0CC2", "u": "\u0CC1", "e": "\u0CC6", "ai": "\u0CC8",
        "o": "\u0CCA", "au": "\u0CCC", "ou": "\u0CCC",
    },
    "consonants": {
        "kh": "\u0C96", "gh": "\u0C98", "chh": "\u0C9B", "ch": "\u0C9A", "jh": "\u0C9D",
        "th": "\u0CA5", "dh": "\u0CA7", "ph": "\u0CAB", "bh": "\u0CAD", "sh": "\u0CB6",
        "k": "\u0C95", "g": "\u0C97", "c": "\u0C9A", "j": "\u0C9C", "t": "\u0CA4",
        "d": "\u0CA6", "n": "\u0CA8", "p": "\u0CAA", "f": "\u0CAB", "b": "\u0CAC",
        "m": "\u0CAE", "y": "\u0CAF", "r": "\u0CB0", "l": "\u0CB2", "v": "\u0CB5",
        "w": "\u0CB5", "s": "\u0CB8", "h": "\u0CB9", "z": "\u0C9C",
    },
    "virama": "\u0CCD",
    "anusvara": "\u0C82",
}

_CONS_KEYS = sorted(_TELUGU_OFFSETS["consonants"].keys(), key=len, reverse=True)
_VOWEL_KEYS = sorted(_TELUGU_OFFSETS["vowels_indep"].keys(), key=len, reverse=True)


def _phonetic_roman_to_indic(word: str, table: dict[str, Any]) -> str:
    w = word.lower()
    out: list[str] = []
    i = 0
    n = len(w)
    while i < n:
        matched_cons = None
        for ck in _CONS_KEYS:
            if w.startswith(ck, i):
                matched_cons = ck
                break
        if matched_cons:
            cons_char = table["consonants"][matched_cons]
            i += len(matched_cons)
            # Handle doubled consonant (e.g. "valla", "nanna", "nilluttide")
            if i < n and w.startswith(matched_cons, i) and len(matched_cons) == 1:
                out.append(cons_char + table["virama"])
                continue
            matched_vowel = None
            for vk in _VOWEL_KEYS:
                if w.startswith(vk, i):
                    matched_vowel = vk
                    break
            if matched_vowel:
                out.append(cons_char + table["vowels_dep"][matched_vowel])
                i += len(matched_vowel)
            elif i < n:
                out.append(cons_char + table["virama"])
            else:
                # Word-final consonant: keep virama unless 'n'/'m' nasal
                out.append(cons_char + table["virama"])
            continue

        matched_vowel = None
        for vk in _VOWEL_KEYS:
            if w.startswith(vk, i):
                matched_vowel = vk
                break
        if matched_vowel:
            out.append(table["vowels_indep"][matched_vowel])
            i += len(matched_vowel)
            continue

        # Fallback: copy unknown char
        out.append(w[i])
        i += 1
    return "".join(out)


def romanized_to_native(text: str, lang: str) -> str:
    """Convert Romanized Telugu (te-Latn) or Kannada (kn-Latn) to native script.

    Uses Aksharantar lexicons first, preserves common English domain terms,
    numbers, and acronyms, and falls back to phonetic transliteration for OOV
    Indic words.
    """
    load_transliteration_lexicons()
    if lang == "te-Latn":
        lexicon = _TE_LEXICON
        table = _TELUGU_OFFSETS
    elif lang == "kn-Latn":
        lexicon = _KN_LEXICON
        table = _KANNADA_OFFSETS
    else:
        return text

    tokens = re.findall(r"[A-Za-z]+|[^A-Za-z]+", text)
    converted: list[str] = []
    for tok in tokens:
        if not tok.isalpha():
            converted.append(tok)
            continue
        low = tok.lower()
        if low in lexicon:
            converted.append(lexicon[low])
        elif low in _PRESERVE_ENGLISH_WORDS or (tok.isupper() and len(tok) >= 2):
            converted.append(tok)
        else:
            converted.append(_phonetic_roman_to_indic(tok, table))
    return "".join(converted)


# ---------------------------------------------------------------------------
# Native Script (Telugu / Kannada) -> Romanized Latin for Q&A responses
# ---------------------------------------------------------------------------

def _build_indic_to_latin(base: int) -> tuple[dict[str, str], dict[str, str], dict[str, str], str]:
    vowels = {
        chr(base + 0x05): "a", chr(base + 0x06): "aa", chr(base + 0x07): "i",
        chr(base + 0x08): "ee", chr(base + 0x09): "u", chr(base + 0x0A): "oo",
        chr(base + 0x0B): "ru", chr(base + 0x0E): "e", chr(base + 0x0F): "ee",
        chr(base + 0x10): "ai", chr(base + 0x12): "o", chr(base + 0x13): "oo",
        chr(base + 0x14): "au",
    }
    matras = {
        chr(base + 0x3E): "aa", chr(base + 0x3F): "i", chr(base + 0x40): "ee",
        chr(base + 0x41): "u", chr(base + 0x42): "oo", chr(base + 0x43): "ru",
        chr(base + 0x46): "e", chr(base + 0x47): "ee", chr(base + 0x48): "ai",
        chr(base + 0x4A): "o", chr(base + 0x4B): "oo", chr(base + 0x4C): "au",
    }
    consonants = {
        chr(base + 0x15): "k", chr(base + 0x16): "kh", chr(base + 0x17): "g",
        chr(base + 0x18): "gh", chr(base + 0x19): "ng",
        chr(base + 0x1A): "ch", chr(base + 0x1B): "chh", chr(base + 0x1C): "j",
        chr(base + 0x1D): "jh", chr(base + 0x1E): "ny",
        chr(base + 0x1F): "t", chr(base + 0x20): "th", chr(base + 0x21): "d",
        chr(base + 0x22): "dh", chr(base + 0x23): "n",
        chr(base + 0x24): "t", chr(base + 0x25): "th", chr(base + 0x26): "d",
        chr(base + 0x27): "dh", chr(base + 0x28): "n",
        chr(base + 0x2A): "p", chr(base + 0x2B): "ph", chr(base + 0x2C): "b",
        chr(base + 0x2D): "bh", chr(base + 0x2E): "m",
        chr(base + 0x2F): "y", chr(base + 0x30): "r", chr(base + 0x31): "r",
        chr(base + 0x32): "l", chr(base + 0x33): "l", chr(base + 0x35): "v",
        chr(base + 0x36): "sh", chr(base + 0x37): "sh", chr(base + 0x38): "s",
        chr(base + 0x39): "h",
    }
    virama = chr(base + 0x4D)
    return vowels, matras, consonants, virama


_TE_TO_LATIN = _build_indic_to_latin(0x0C00)
_KN_TO_LATIN = _build_indic_to_latin(0x0C80)


def native_to_romanized(text: str, target_lang: str) -> str:
    """Transliterate Telugu or Kannada Unicode script into readable Latin script."""
    if target_lang == "te-Latn":
        vowels, matras, consonants, virama = _TE_TO_LATIN
        anusvara, visarga = "\u0C02", "\u0C03"
        digit_base = 0x0C66
    elif target_lang == "kn-Latn":
        vowels, matras, consonants, virama = _KN_TO_LATIN
        anusvara, visarga = "\u0C82", "\u0C83"
        digit_base = 0x0CE6
    else:
        return text

    out: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch in consonants:
            out.append(consonants[ch])
            nxt = text[i + 1] if i + 1 < n else ""
            if nxt == virama:
                i += 2
            elif nxt in matras:
                out.append(matras[nxt])
                i += 2
            else:
                out.append("a")
                i += 1
        elif ch in vowels:
            out.append(vowels[ch])
            i += 1
        elif ch == anusvara:
            out.append("m")
            i += 1
        elif ch == visarga:
            out.append("h")
            i += 1
        elif digit_base <= ord(ch) <= digit_base + 9:
            out.append(str(ord(ch) - digit_base))
            i += 1
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def _split_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?।\n])\s+", text.strip())
    return [p.strip() for p in parts if p.strip()]


def translate_text(
    text: str,
    source_language: str,
    target_language: str = "en",
) -> dict[str, Any]:
    """Translate text between supported languages using NLLB-200-distilled-600M.

    Never raises on translation failure; returns a status dict so callers can
    preserve the original text and record translation status/errors safely.
    """
    cleaned = re.sub(r"\s+", " ", text.strip())
    if not cleaned:
        return {
            "translatedText": "",
            "sourceLanguage": source_language,
            "targetLanguage": target_language,
            "status": "failed",
            "confidence": 0.0,
            "method": "none",
            "modelName": None,
            "normalizedInput": None,
            "error": "Empty input text",
        }

    if source_language == target_language:
        return {
            "translatedText": text,
            "sourceLanguage": source_language,
            "targetLanguage": target_language,
            "status": "not_needed",
            "confidence": 1.0,
            "method": "identity",
            "modelName": None,
            "normalizedInput": None,
            "error": None,
        }

    if source_language not in NLLB_LANG_MAP or target_language not in NLLB_LANG_MAP:
        return {
            "translatedText": text,
            "sourceLanguage": source_language,
            "targetLanguage": target_language,
            "status": "failed",
            "confidence": 0.0,
            "method": "none",
            "modelName": None,
            "normalizedInput": None,
            "error": f"Unsupported language pair: {source_language} -> {target_language}",
        }

    if not is_translator_ready():
        loaded = load_translation_model()
        if not loaded:
            return {
                "translatedText": text,
                "sourceLanguage": source_language,
                "targetLanguage": target_language,
                "status": "failed",
                "confidence": 0.0,
                "method": "none",
                "modelName": TRANSLATION_MODEL_NAME,
                "normalizedInput": None,
                "error": "Translation model unavailable",
            }

    # Step 1: Normalize Romanized source input to native script for NLLB
    prepared_text = cleaned
    normalized_input: Optional[str] = None
    if source_language in ("te-Latn", "kn-Latn"):
        prepared_text = romanized_to_native(cleaned, source_language)
        normalized_input = prepared_text

    src_nllb = NLLB_LANG_MAP[source_language]
    tgt_nllb = NLLB_LANG_MAP[target_language]

    try:
        sentences = _split_sentences(prepared_text) or [prepared_text]
        translated_parts: list[str] = []
        _TRANSLATOR_TOKENIZER.src_lang = src_nllb
        forced_bos_id = _TRANSLATOR_TOKENIZER.convert_tokens_to_ids(tgt_nllb)

        for sent in sentences:
            inputs = _TRANSLATOR_TOKENIZER(
                sent,
                return_tensors="pt",
                truncation=True,
                max_length=384,
            )
            inputs = {k: v.to(_TRANSLATOR_DEVICE) for k, v in inputs.items()}
            with torch.no_grad():
                generated = _TRANSLATOR_MODEL.generate(
                    **inputs,
                    forced_bos_token_id=forced_bos_id,
                    max_new_tokens=256,
                    num_beams=2,
                    no_repeat_ngram_size=3,
                )
            decoded = _TRANSLATOR_TOKENIZER.batch_decode(generated, skip_special_tokens=True)[0].strip()
            if decoded:
                translated_parts.append(decoded)

        output = " ".join(translated_parts).strip()
        if not output:
            return {
                "translatedText": text,
                "sourceLanguage": source_language,
                "targetLanguage": target_language,
                "status": "failed",
                "confidence": 0.0,
                "method": "nllb_200",
                "modelName": TRANSLATION_MODEL_NAME,
                "normalizedInput": normalized_input,
                "error": "Model produced empty translation",
            }

        # Step 2: If target is Romanized Telugu/Kannada, transliterate native script -> Latin
        if target_language in ("te-Latn", "kn-Latn"):
            output = native_to_romanized(output, target_language)

        # Basic quality / confidence heuristics
        confidence = 0.85 if source_language in ("te", "kn", "en") else 0.72
        status = "completed"
        if output.lower() == cleaned.lower() and source_language != target_language:
            confidence = 0.35
            status = "low_confidence"

        return {
            "translatedText": output,
            "sourceLanguage": source_language,
            "targetLanguage": target_language,
            "status": status,
            "confidence": confidence,
            "method": (
                "aksharantar_phonetic_nllb_200"
                if source_language in ("te-Latn", "kn-Latn") or target_language in ("te-Latn", "kn-Latn")
                else "nllb_200"
            ),
            "modelName": TRANSLATION_MODEL_NAME,
            "normalizedInput": normalized_input,
            "error": None,
        }
    except Exception as exc:
        logger.exception("Translation failed")
        return {
            "translatedText": text,
            "sourceLanguage": source_language,
            "targetLanguage": target_language,
            "status": "failed",
            "confidence": 0.0,
            "method": "nllb_200",
            "modelName": TRANSLATION_MODEL_NAME,
            "normalizedInput": normalized_input,
            "error": str(exc),
        }
