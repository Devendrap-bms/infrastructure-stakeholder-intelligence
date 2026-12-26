"""Tests for Pydantic schemas and validation rules.

Per SHARED_CONTRACTS.md §6:
- Maximum text length: 1,000 characters per text
- Maximum batch size: 32
- Supported languages: en, te, te-Latn, kn, kn-Latn

Note: Uses unittest instead of pytest (pytest not in venv).
"""

import unittest
from pydantic import ValidationError

from app.schemas import (
    AnalyzeRequest,
    ClassifyRequest,
    DetectLanguageRequest,
    ExtractRequest,
    LanguageCode,
)


class TestDetectLanguageRequest(unittest.TestCase):
    """Tests for /detect-language request validation."""

    def test_valid_request(self):
        """Valid request with single text."""
        req = DetectLanguageRequest(text="This is infrastructure planning text.")
        self.assertEqual(req.text, "This is infrastructure planning text.")

    def test_empty_text_rejected(self):
        """Empty text should be rejected."""
        with self.assertRaises(ValidationError) as ctx:
            DetectLanguageRequest(text="")
        self.assertIn("text cannot be empty", str(ctx.exception))

    def test_whitespace_only_rejected(self):
        """Whitespace-only text should be rejected."""
        with self.assertRaises(ValidationError) as ctx:
            DetectLanguageRequest(text="   ")
        self.assertIn("whitespace only", str(ctx.exception))

    def test_max_length_violation(self):
        """Text over 1000 characters should fail validation."""
        long_text = "a" * 1001
        with self.assertRaises(ValidationError) as ctx:
            DetectLanguageRequest(text=long_text)
        self.assertIn("exceeds 1000 character limit", str(ctx.exception))

    def test_exact_max_length_allowed(self):
        """Text exactly 1000 characters should be accepted."""
        text = "a" * 1000
        req = DetectLanguageRequest(text=text)
        self.assertEqual(len(req.text), 1000)


class TestClassifyRequest(unittest.TestCase):
    """Tests for /classify request validation."""

    def test_valid_request(self):
        """Valid request with texts."""
        req = ClassifyRequest(texts=["water quality issue", "road construction"])
        self.assertEqual(len(req.texts), 2)

    def test_valid_with_languages(self):
        """Valid request with matching languages."""
        req = ClassifyRequest(
            texts=["water quality issue", "road construction"],
            languages=[LanguageCode.EN, LanguageCode.TE]
        )
        self.assertIsNotNone(req.languages)
        self.assertEqual(len(req.languages), 2)

    def test_empty_text_in_list_rejected(self):
        """Empty text in list should be rejected."""
        with self.assertRaises(ValidationError) as ctx:
            ClassifyRequest(texts=["valid text", ""])
        self.assertIn("text at index 1", str(ctx.exception))

    def test_language_text_count_mismatch_rejected(self):
        """Language count must match text count."""
        with self.assertRaises(ValidationError) as ctx:
            ClassifyRequest(
                texts=["text1", "text2"],
                languages=[LanguageCode.EN]
            )
        self.assertIn("must match texts count", str(ctx.exception))


class TestExtractRequest(unittest.TestCase):
    """Tests for /extract request validation."""

    def test_valid_request(self):
        """Valid request with texts."""
        req = ExtractRequest(texts=["location mentioned in text"])
        self.assertEqual(len(req.texts), 1)

    def test_valid_with_languages(self):
        """Valid request with languages."""
        req = ExtractRequest(
            texts=["Chennai water issue"],
            languages=[LanguageCode.EN]
        )
        self.assertIsNotNone(req.languages)


class TestAnalyzeRequest(unittest.TestCase):
    """Tests for /analyze request validation."""

    def test_valid_request(self):
        """Valid request with texts."""
        req = AnalyzeRequest(texts=["combined analysis test"])
        self.assertEqual(len(req.texts), 1)

    def test_valid_with_languages(self):
        """Valid request with optional languages."""
        req = AnalyzeRequest(
            texts=["test text"],
            languages=[LanguageCode.TE]
        )
        self.assertEqual(req.languages, [LanguageCode.TE])


class TestLanguageCode(unittest.TestCase):
    """Tests for supported language codes."""

    def test_en_language(self):
        """English language code."""
        self.assertEqual(LanguageCode.EN, "en")

    def test_te_language(self):
        """Telugu language code."""
        self.assertEqual(LanguageCode.TE, "te")

    def test_te_latn_language(self):
        """Romanized Telugu language code."""
        self.assertEqual(LanguageCode.TE_LATN, "te-Latn")

    def test_kn_language(self):
        """Kannada language code."""
        self.assertEqual(LanguageCode.KN, "kn")

    def test_kn_latn_language(self):
        """Romanized Kannada language code."""
        self.assertEqual(LanguageCode.KN_LATN, "kn-Latn")


if __name__ == "__main__":
    unittest.main()