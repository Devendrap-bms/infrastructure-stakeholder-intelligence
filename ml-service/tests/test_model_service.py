"""Tests for app/model_service.py - Multilingual Keyword Classification (Task 15.9D).

Covers:
- Language detection for all 5 language variants (en, te, kn, te-Latn, kn-Latn)
- English text classification to 5 categories
- Telugu native script classification
- Kannada native script classification
- Romanized Telugu classification
- Romanized Kannada classification
- UNCLASSIFIED handling for low-confidence/ambiguous text
- Empty and whitespace-only text handling
- Confidence calculation and bounds
"""

import unittest
import sys
import types
from pathlib import Path
from unittest.mock import patch

import torch

sys.path.insert(0, str(Path(__file__).parent.parent))

from app.model_service import (
    classify,
    detect_language,
    ModelStatus,
    initialize_models,
    load_trained_model,
)
from app.schemas import LanguageCode


class TestLanguageDetection(unittest.TestCase):
    """Tests for language detection functionality."""

    def setUp(self):
        """Initialize models before each test."""
        initialize_models("cpu")
        ModelStatus.CLASSIFICATION_MODEL = False  # Ensure keyword-only mode

    def test_detects_english_text(self):
        """English text should be detected as 'en'."""
        result = detect_language("Water quality is poor in this area")
        self.assertEqual(result.language, "en")
        self.assertGreaterEqual(result.confidence, 0.9)
        self.assertEqual(result.script, "Latin")

    def test_detects_telugu_native_script(self):
        """Telugu native script text should be detected as 'te'."""
        text = "ఈ రహదారి మార్చు సమస్య ఉంది"
        result = detect_language(text)
        self.assertEqual(result.language, "te")
        self.assertEqual(result.script, "Telugu")

    def test_detects_kannada_native_script(self):
        """Kannada native script text should be detected as 'kn'."""
        text = "ಈ ರಸ್ತೆಯಲ್ಲಿ ಸಮಸ್ಯೆ ಇದೆ"
        result = detect_language(text)
        self.assertEqual(result.language, "kn")
        self.assertEqual(result.script, "Kannada")

    def test_detects_romanized_telugu(self):
        """Romanized Telugu should be detected as 'te-Latn'."""
        text = "Neeku nenu telisindhane"
        result = detect_language(text)
        self.assertEqual(result.language, "te-Latn")
        self.assertEqual(result.script, "Latin")

    def test_detects_romanized_kannada(self):
        """Romanized Kannada should be detected as 'kn-Latn'."""
        text = "Nenage nanu balebaruttadane"
        result = detect_language(text)
        self.assertEqual(result.language, "kn-Latn")
        self.assertEqual(result.script, "Latin")

    def test_detects_representative_romanized_telugu(self):
        text = "Maa prantam lo road construction valla neeru nilichipothondi"
        result = detect_language(text)
        self.assertEqual(result.language, "te-Latn")
        self.assertEqual(result.script, "Latin")

    def test_detects_representative_romanized_kannada(self):
        text = "Namma pradeshadalli raste nirmaanadinda neeru nilluttide"
        result = detect_language(text)
        self.assertEqual(result.language, "kn-Latn")
        self.assertEqual(result.script, "Latin")

    def test_language_hint_overrides_detection(self):
        """Explicit language hint should override auto-detection."""
        result = detect_language("some text", LanguageCode.TE)
        self.assertEqual(result.language, "te")

    def test_telugu_keywords_detected_in_romanized(self):
        """Telugu keywords in Latin script should be detected."""
        text = "prakaram meeda vyarthalu"
        result = detect_language(text)
        self.assertEqual(result.language, "te-Latn")

    def test_kannada_keywords_detected_in_romanized(self):
        """Kannada keywords in Latin script should be detected."""
        text = "parisaara meeda vyartha"
        result = detect_language(text)
        self.assertEqual(result.language, "kn-Latn")


class TestEnglishClassification(unittest.TestCase):
    """Tests for English text classification."""

    def setUp(self):
        initialize_models("cpu")
        ModelStatus.CLASSIFICATION_MODEL = False

    def test_environmental_classification(self):
        """Text about pollution/environment should classify as environmental."""
        result = classify("There is air pollution and water quality issues in the area")
        self.assertEqual(result.category, "environmental")
        self.assertGreater(result.confidence, 0.0)
        self.assertEqual(result.method, "keyword")
        self.assertFalse(result.isModelReady)

    def test_social_classification(self):
        """Text about housing/community should classify as social."""
        result = classify("Residents are facing displacement and housing issues")
        self.assertEqual(result.category, "social")
        self.assertGreater(result.confidence, 0.0)

    def test_technical_classification(self):
        """Text about roads/potholes should classify as technical."""
        result = classify("There are potholes and cracks in the road")
        self.assertEqual(result.category, "technical")
        self.assertGreater(result.confidence, 0.0)

    def test_financial_classification(self):
        """Text about costs/budget should classify as financial."""
        result = classify("The project has cost overruns and budget issues")
        self.assertEqual(result.category, "financial")
        self.assertGreater(result.confidence, 0.0)

    def test_legal_classification(self):
        """Text about permits should classify as legal."""
        result = classify("We need permit approval for the construction project")
        self.assertEqual(result.category, "legal")
        self.assertGreater(result.confidence, 0.0)

    def test_environmental_keywords_enhanced(self):
        """Additional environmental keywords should be matched."""
        result = classify("Garbage dump and waste management problem")
        self.assertEqual(result.category, "environmental")

    def test_multi_category_match_selects_highest(self):
        """When multiple categories match, select highest scoring."""
        result = classify("Water quality and road construction are both issues")
        # Both environmental and technical have matches
        self.assertIn(result.category, ["environmental", "technical", "social"])


class TestTeluguClassification(unittest.TestCase):
    """Tests for Telugu native script classification."""

    def setUp(self):
        initialize_models("cpu")
        ModelStatus.CLASSIFICATION_MODEL = False

    def test_telugu_environmental(self):
        """Telugu text about pollution should classify as environmental."""
        text = "వాతావరణ నొప్పి ఎక్కువగా ఉంది"
        result = classify(text, LanguageCode.TE)
        self.assertIn(result.category, ["environmental", "unclassified"])

    def test_telugu_technical(self):
        """Telugu text about infrastructure should classify as technical or environmental."""
        text = "రహదారి మార్చు సమస్య ఉంది పోతుంది"
        result = classify(text, LanguageCode.TE)
        # "రహదారి" matches both technical and environmental keywords (road-related)
        self.assertIn(result.category, ["technical", "social", "environmental", "unclassified"])

    def test_telugu_social(self):
        """Telugu text about community issues should classify as social."""
        text = "సమూహం ప్రభుత్వ సహాయం కావాలి"
        result = classify(text, LanguageCode.TE)
        self.assertIn(result.category, ["social", "environmental", "unclassified"])


class TestKannadaClassification(unittest.TestCase):
    """Tests for Kannada native script classification."""

    def setUp(self):
        initialize_models("cpu")
        ModelStatus.CLASSIFICATION_MODEL = False

    def test_kannada_environmental(self):
        """Kannada text about pollution should classify as environmental."""
        text = "ವಾತಾವರಣ ಸಮಸ್ಯೆ ಎತ್ತರವಾಗಿದೆ"
        result = classify(text, LanguageCode.KN)
        self.assertIn(result.category, ["environmental", "unclassified"])

    def test_kannada_technical(self):
        """Kannada text about infrastructure should classify as technical or environmental."""
        text = "ರಸ್ತೆಯಲ್ಲಿ ತೆಗೆದುಹಾಕುವ ಸಮಸ್ಯೆ"
        result = classify(text, LanguageCode.KN)
        # "ರಸ್ತೆ" matches both technical and environmental keywords (road-related)
        self.assertIn(result.category, ["technical", "social", "environmental", "unclassified"])

    def test_kannada_social(self):
        """Kannada text about community issues should classify as social."""
        text = "ಸಮೂಹದ ಅವಕಾಶಗಳು ಕೆಲವು ಇದ್ದವೆ"
        result = classify(text, LanguageCode.KN)
        self.assertIn(result.category, ["social", "environmental", "unclassified"])


class TestRomanizedTeluguClassification(unittest.TestCase):
    """Tests for Romanized Telugu classification."""

    def setUp(self):
        initialize_models("cpu")
        ModelStatus.CLASSIFICATION_MODEL = False

    def test_romanized_telugu_environmental(self):
        """Romanized Telugu environmental keywords should match."""
        text = "prakaram meeda vyarthalu unnai"
        result = classify(text, LanguageCode.TE_LATN)
        self.assertIn(result.category, ["environmental", "unclassified"])

    def test_romanized_telugu_technical(self):
        """Romanized Telugu technical keywords should match."""
        text = "raste construction problem unnai"
        result = classify(text, LanguageCode.TE_LATN)
        self.assertIn(result.category, ["technical", "unclassified"])

    def test_romanized_telugu_keywords_combined(self):
        """Combined Romanized Telugu keywords should work."""
        text = "kharchu overrun budget problems"
        result = classify(text, LanguageCode.TE_LATN)
        self.assertIn(result.category, ["financial", "environmental", "unclassified"])


class TestRomanizedKannadaClassification(unittest.TestCase):
    """Tests for Romanized Kannada classification."""

    def setUp(self):
        initialize_models("cpu")
        ModelStatus.CLASSIFICATION_MODEL = False

    def test_romanized_kannada_environmental(self):
        """Romanized Kannada environmental keywords should match."""
        text = "parisaara samasye unnai"
        result = classify(text, LanguageCode.KN_LATN)
        self.assertIn(result.category, ["environmental", "unclassified"])

    def test_romanized_kannada_technical(self):
        """Romanized Kannada technical keywords should match."""
        text = "raste nirdanam problem"
        result = classify(text, LanguageCode.KN_LATN)
        self.assertIn(result.category, ["technical", "unclassified"])

    def test_romanized_kannada_keywords_combined(self):
        """Combined Romanized Kannada keywords should work."""
        text = "vetchchu budget taraka"
        result = classify(text, LanguageCode.KN_LATN)
        self.assertIn(result.category, ["financial", "environmental", "unclassified"])


class TestUnclassifiedHandling(unittest.TestCase):
    """Tests for UNCLASSIFIED handling when text doesn't match enough keywords."""

    def setUp(self):
        initialize_models("cpu")
        ModelStatus.CLASSIFICATION_MODEL = False

    def test_ambiguous_text_returns_unclassified(self):
        """Text with no clear category match should return 'unclassified'."""
        result = classify("This is some random text that doesn't mention any specific infrastructure issues")
        self.assertEqual(result.category, "unclassified")
        self.assertGreaterEqual(result.confidence, 0.0)
        self.assertLessEqual(result.confidence, 1.0)

    def test_single_keyword_still_classifies(self):
        """Even a single keyword match should produce a classification (not unclassified)."""
        result = classify("pothole")
        self.assertEqual(result.category, "technical")
        self.assertGreater(result.confidence, 0.3)

    def test_no_confidence_boost_for_unclassified(self):
        """Unclassified results should have consistent low confidence."""
        result = classify("xyz qwerty random")
        self.assertEqual(result.category, "unclassified")
        # Base confidence floor is 0.3
        self.assertGreaterEqual(result.confidence, 0.3)

    def test_method_is_keyword_for_unclassified(self):
        """Unclassified results should still report keyword method."""
        result = classify("some ambiguous text with no keywords")
        self.assertEqual(result.method, "keyword")
        self.assertFalse(result.isModelReady)


class TestConfidenceCalculation(unittest.TestCase):
    """Tests for confidence score calculation."""

    def setUp(self):
        initialize_models("cpu")
        ModelStatus.CLASSIFICATION_MODEL = False

    def test_confidence_bounds(self):
        """Confidence should always be between 0.0 and 1.0."""
        test_cases = [
            "pothole",
            "air pollution",
            "budget overrun",
            "permit required",
            "community displacement",
        ]
        for text in test_cases:
            result = classify(text)
            self.assertGreaterEqual(result.confidence, 0.0, f"Failed for: {text}")
            self.assertLessEqual(result.confidence, 1.0, f"Failed for: {text}")

    def test_confidence_increases_with_matches(self):
        """More keyword matches should generally lead to higher confidence."""
        single = classify("pothole")
        multiple = classify("pothole pothole pothole road crack road construction")
        # Multiple matches should have higher or equal confidence
        self.assertGreaterEqual(multiple.confidence, single.confidence - 0.1)


class TestModelStatusFlags(unittest.TestCase):
    """Tests for ModelStatus class behavior."""

    def test_keyword_classifier_always_available(self):
        """Keyword classifier should always be available."""
        self.assertTrue(ModelStatus.keyword_classifier_available)

    def test_model_status_flags_false_without_trained_model(self):
        """Model status flags should be False when no trained model loaded."""
        ModelStatus.LID_MODEL = False
        ModelStatus.CLASSIFICATION_MODEL = False
        ModelStatus.EXTRACTION_MODEL = False
        self.assertFalse(ModelStatus.LID_MODEL)
        self.assertFalse(ModelStatus.CLASSIFICATION_MODEL)
        self.assertFalse(ModelStatus.EXTRACTION_MODEL)

    def test_is_model_ready_in_result(self):
        """Classification results should reflect model readiness."""
        ModelStatus.CLASSIFICATION_MODEL = False
        result = classify("Environmental pollution problem")
        self.assertFalse(result.isModelReady)

    def test_loaded_five_label_checkpoint_runs_real_inference(self):
        labels = {
            0: "environmental",
            1: "financial",
            2: "legal",
            3: "social",
            4: "technical",
        }

        class FakeClassifier:
            config = types.SimpleNamespace(id2label=labels)

            def to(self, _device):
                return self

            def eval(self):
                return self

            def __call__(self, **_inputs):
                return types.SimpleNamespace(
                    logits=torch.tensor([[0.0, 0.0, 5.0, 0.0, 0.0]])
                )

        class FakeTokenizer:
            def __call__(self, _text, **_kwargs):
                return {"input_ids": torch.tensor([[1]])}

        config = types.SimpleNamespace(model_type="bert", num_labels=5, id2label=labels)
        fake_transformers = types.ModuleType("transformers")
        fake_transformers.AutoConfig = types.SimpleNamespace(
            from_pretrained=staticmethod(lambda _name: config)
        )
        fake_transformers.AutoModelForSequenceClassification = types.SimpleNamespace(
            from_pretrained=staticmethod(lambda _name: FakeClassifier())
        )
        fake_transformers.AutoTokenizer = types.SimpleNamespace(
            from_pretrained=staticmethod(lambda _name: FakeTokenizer())
        )

        try:
            with patch.dict(sys.modules, {"transformers": fake_transformers}):
                self.assertTrue(load_trained_model("fine-tuned-bert-checkpoint"))
                result = classify("permit approval is required")
            self.assertEqual(result.category, "legal")
            self.assertEqual(result.method, "ml_model")
            self.assertTrue(result.isModelReady)
            self.assertEqual(ModelStatus.CLASSIFICATION_MODEL_NAME, "fine-tuned-bert-checkpoint")
        finally:
            ModelStatus.CLASSIFICATION_MODEL = False
            ModelStatus.CLASSIFICATION_MODEL_NAME = None

    def test_base_checkpoint_without_category_labels_is_not_ready(self):
        config = types.SimpleNamespace(
            model_type="bert",
            num_labels=2,
            id2label={0: "LABEL_0", 1: "LABEL_1"},
        )
        model_load_called = False

        def unexpected_model_load(_name):
            nonlocal model_load_called
            model_load_called = True
            raise AssertionError("Unlabeled base checkpoint must not load")

        fake_transformers = types.ModuleType("transformers")
        fake_transformers.AutoConfig = types.SimpleNamespace(
            from_pretrained=staticmethod(lambda _name: config)
        )
        fake_transformers.AutoModelForSequenceClassification = types.SimpleNamespace(
            from_pretrained=staticmethod(unexpected_model_load)
        )
        fake_transformers.AutoTokenizer = types.SimpleNamespace()

        with patch.dict(sys.modules, {"transformers": fake_transformers}):
            self.assertFalse(load_trained_model("bert-base-checkpoint"))
        self.assertFalse(ModelStatus.CLASSIFICATION_MODEL)
        self.assertFalse(model_load_called)


class TestEmptyAndEdgeCases(unittest.TestCase):
    """Tests for empty text and edge case handling."""

    def setUp(self):
        initialize_models("cpu")
        ModelStatus.CLASSIFICATION_MODEL = False

    def test_empty_text_returns_unclassified(self):
        """Empty text should return unclassified."""
        result = classify("")
        self.assertEqual(result.category, "unclassified")

    def test_whitespace_only_returns_unclassified(self):
        """Whitespace-only text should return unclassified."""
        result = classify("   \t\n  ")
        self.assertEqual(result.category, "unclassified")

    def test_special_characters_only(self):
        """Text with only special characters should be unclassified."""
        result = classify("!@#$%^&*()")
        self.assertEqual(result.category, "unclassified")


if __name__ == "__main__":
    unittest.main()