"""Model service for ML inference.

Implements:
- Language detection (LID) using heuristics and patterns
- Classification (5-category infrastructure feedback) using deterministic keyword matching
- Entity extraction using pattern extraction

Keyword-based classification is the primary (and only current) method.
Model status flags indicate when trained ML models are actually loaded.

Categories: environmental, social, technical, financial, legal

Languages: English (en), Telugu native (te), Kannada native (kn),
           Romanized Telugu (te-Latn), Romanized Kannada (kn-Latn)

Ownership: Devendra (model development, training, evaluation, inference, ML service)
           Dev 1 (Coordinator) - integration support
           Dev 2 (Akshay) - dataset research and preparation only
"""

import os
import re
import json
from contextlib import contextmanager
from typing import Optional, Dict, List, Any, Tuple

import torch
import torch.nn.functional as F

from app.schemas import (
    AnalyzeResult,
    ClassificationResult,
    DetectLanguageResponse,
    EntityExtraction,
    LanguageCode,
)


class ModelStatus:
    """Tracks actual trained model loading status.

    These flags reflect whether actual model WEIGHTS are loaded.
    They should be False when only using keyword/baseline methods.
    """
    LID_MODEL: bool = False
    CLASSIFICATION_MODEL: bool = False
    EXTRACTION_MODEL: bool = False

    @property
    def keyword_classifier_available(self) -> bool:
        """True when keyword-based fallback is available (always True)."""
        return True


class ModelNotReadyError(Exception):
    """Raised when a trained model is not loaded and ready for inference."""
    pass


# Category definitions
CATEGORIES = ["environmental", "financial", "legal", "social", "technical"]


# Minimum score threshold for classification (below this, return "unclassified")
MIN_CLASSIFICATION_THRESHOLD = 1

# Confidence floor for keyword-based matches
BASE_CONFIDENCE_FLOOR = 0.3

# Confidence cap for keyword-based matches
BASE_CONFIDENCE_CAP = 0.95


# Keyword-based classification patterns - English
ENVIRONMENTAL_KEYWORDS_EN = [
    "pollution", "air", "quality", "water", "waste", "landfill", "dump", "sewage",
    "flood", "drainage", "contamination", "emission", "noise", "dust", "smog",
    "environment", "ecology", "ecosystem", "deforestation", "coral", "soil",
    "water quality", "air quality", "noise pollution", "air pollution",
    "solid waste", "sewage", "drainage", "flood", "waterlogging",
    "garbage", "ganda", "garbage dump", "waste management", "recycling",
    "sanitary", "septic", "storm water", "surface water",
]

SOCIAL_KEYWORDS_EN = [
    "displacement", "eviction", "housing", "slum", "community", "resident",
    "community impact", "public health", "safety", "access", "education",
    "school", "hospital", "medical", "health", "sanitation", "toilet",
    "street light", "migration", "social justice", "labor", "employment", "worker", "unemployment",
    "public utility", "facility", "basic services", "living condition",
]

TECHNICAL_KEYWORDS_EN = [
    "delay", "delayed", "construction", "building", "pavement", "crack",
    "pothole", "failure", "malfunction", "breakdown", "technical", "engineering",
    "design", "defect", "material", "cement", "steel",
    "supervisor", "contractor", "project", "completion", "timeline", "schedule",
    "overrun", "underrun", "pipeline", "substation", "transformer",
    "electrical", "wire", "connection", "supply", "power", "lighting",
    "drain", "pipe", "tank", "well",
]

FINANCIAL_KEYWORDS_EN = [
    "cost", "budget", "expense", "overrun", "escalation", "funding", "payment",
    "invoice", "billed", "charged", "afford", "price", "tax", "fee",
    "revenue", "loss", "profit", "investment", "loan", "grant",
    "cost overrun", "budget overrun", "financial", "monetary",
    "billing", "charging", "quot", "estimate", "tender",
]

LEGAL_KEYWORDS_EN = [
    "permit", "approval", "license", "compliance", "violation", "lawsuit",
    "legal", "court", "case", "contract", "agreement", "tender",
    "bid", "auction", "dispute", "demand notice", "eviction notice",
    "no objection", "clearance", "certification", "authority",
    "land acquisition", "revenue", "tax", "deed", "title", "ownership",
    "project", "permit approval", "approval required", "permit required",
]


# Telugu native script keywords (తెలుగు)
ENVIRONMENTAL_KEYWORDS_TE = [
    "ప్రకారం", "వాతావరణం", "నీటి నాణ్యత", "వాయువ్య నాణ్యత", "నీటి నాణ్యత",
    "వ్యర్థాలు", "కచ్చా తరగతి", "వ్యర్థ నిర్వహణ", "ప్రకారం", "తుట్టెందుకు",
    "వర్షపాతం", "తూక్కడం", "దారుణత", "వాతావరణ నేర్పు", "వాతావరణ సమస్య",
    "నీటి వ్యవస్థ", "వర్షాలు", "బాధ్యత", "ప్రకృతి",
]

SOCIAL_KEYWORDS_TE = [
    "విస్తరణ", "వసాలు", "గృహాధికారం", "పుల్లవి", "సమూహం", "మంది",
    "ప్రజా ఆరోగ్యం", "భద్రత", "యాక్సెస్", "విద్య", "పాఠశాల",
    "ారుక్యం", "వైద్యం", "ఆరోగ్యం", "శుచిత్తరత", "బాథ",
    "నీటి సరఫరా", "వైద్య సరఫరా", "రవాణా", "ప్రమాదం", "ఉపాధి",
    "ఉద్యోగి", "ఉద్యోగ సంకీర్ణత", "బంధార్థం", "సామాజిక",
]

TECHNICAL_KEYWORDS_TE = [
    "దయచేసి", "త్రోత్తుకో", "నిర్మాణం", "ఇల్లు", "రవాణా", "దారి",
    "క్రందింపు", "నష్టం", "దుష్టం", "సాంకేతికం", "అభివృద్ధి",
    "డిజైన్", "నాణ్యత", "ప్రతిభ", "తల్లి", "వైద్యుడు",
    "ప్రతిబంధం", "సమయపు", "రుటుకో", "పెట్టుబడి", "దొంగులు",
    "నిర్మాణ ఖర్చు", "ఇంధనం", "విద్యుత్", "సరకువల", "పైప్‌లు",
]

FINANCIAL_KEYWORDS_TE = [
    "ఖర్చు", "బడ్జెట్", "వ్యర్థం", "అపర్థ్యం", "విస్తరణ", "పేమెంట్",
    "ఇంవాయిస్", "బిల్లి", "చార్జ్", "ఖరీది", "పన్ను",
    "ఆదాయం", "నష్టం", "నెలకు", "సబ్స్క్రిప్షన్", "గ్రాన్ట్",
    "ఖర్చు ఎక్కువవగ్యత", "బడ్జెట్ ఒవర్", "నిత్యచర్య", "మూల్యం",
]

LEGAL_KEYWORDS_TE = [
    "అనుమతి", "ఆమోదం", "లైసెన్స్", "సంచయ నిబంధనలు", "ఉల్లంఘన",
    "విధి", "కేస్", "ఒప్పందం", "ఒప్పందాను", "ప్రతిబంధం",
    "అంతర్భరణ", "అంతర్భరణ నోటీస్", "నిలుపు", "సరకువల",
    "ప్రతిష్టా", "అధికారం", "భూమి పట్టకం", "సంపత్తి",
]


# Kannada native script keywords (ಕನ್ನಡ)
ENVIRONMENTAL_KEYWORDS_KN = [
    "ಪರಿಸರ", "ವಾತಾವರಣ", "ನೀರಿನ ಗುಣಮಟ್ಟ", "ವಾಯು ಗುಣಮಟ್ಟ",
    "ವ್ಯರ್ಥ", "ಕಚೆದು ತರ್ಗ", "ಬಿಸಿಲು", "ತೂಕ್ಕು",
    "ಮಳೆಗಾವಿ", "ತುರೆಹುಿ", "ಮಲೆಮಳೆ", "ಪರಿಸರ ಸಮಸ್ಯೆ",
    "ನೀರಿನ್ಯಾಜಕ", "ಸ್ಟ್ಯೂಯಚ್ಚು", "ಮಳೆಯಾಟ", "ಪ್ರಕೃತಿ",
]

SOCIAL_KEYWORDS_KN = [
    "ಹೊರಗುಮಾರಿ", "ಹೊರೆ", "ಮಕ್ಕಳ ಇಲ್ಲ", "ಸಮೂಹ", "ರಹಿಸುವರು",
    "ಜನಸಾರ್ಥಿ ಆರೋಗ್ಯ", "ಸುರಕ್ಷತೆ", "ಯಾಕ್ಸೆಸ್", "ಶಿಕ್ಷಣ",
    "ಮತ್ತೆ", "ಆರೋಗ್ಯ", "ಶುಚಿತ್ವ", "ತೈ ಸಾಗಿನ", "ನೀರು",
    "ವಿದ್ಯುತ್", "ಸಾರಿಗೆ", "ಹಾದಿ", "ಕೆಲಸ",
    "ಉದ್ಯೋಗಿ", "ಬೆಳವಣಿಗೆ", "ಜನಸಮೂಹ", "ನಿರ್ವಹಣೆ",
]

TECHNICAL_KEYWORDS_KN = [
    "ದಿನ", "ನಿರ್ಮಾಣ", "ಮನೆ", "ರಸ್ತೆ", "ನಾಲ್ಕು", "ತೆಗೆದುಕೊಳ್ಳು",
    "ದೋಷ", "ತಪ್ಪು", "ತಾಂತ್ರಿಕ", "ವಿಕಾಸ", "ಡಿಜೈನ್",
    "ನಾಣ್ಯತೆ", "ಸಾಮಗ್ರಿ", "ಕಲೆ", "ಉಡುಪಿನ", "ಕಾರ್ಯ",
    "ಸಮಯದ", "ಯೋಜನೆ", "ಪ್ರಾರಂಭ", "ಮುಗಿದು", "ನಿರ್ಮಾಣ ಖರ್ಚು",
    "ವಿದ್ಯುತ್", "ಪೈಪ್", "ಸರ್ಕುವಲ್", "ಬ್ರೋಡ್", "ತಂಡ",
]

FINANCIAL_KEYWORDS_KN = [
    "ವೆಚ್ಚ", "ಬಜೆಟ್", "ಖರ್ಚು", "ಹಣ", "ಪಾವತಿ", "ಪಾರ್ಸೆಲ್",
    "ಇಂವಾಯಿಸ್", "ಬಿಲ್", "ಚಾರ್ಜ್", "ಖರೀದಿ", "ಸಮರ್ಥನ",
    "ಆದಾಯ", "ನಷ್ಟ", "ನಿಧಿ", "ಗ್ರಾಂಟ್", "ತೆರಸ",
    "ವೆಚ್ಚ ಎತ್ತಿ", "ಬಜೆಟ್ ಎತ್ತಿ", "ಆರ್ಥಿಕ", "ಮೂಲ್ಯ",
]

LEGAL_KEYWORDS_KN = [
    "ಅನುಮತಿ", "ಮಾನ್ಯ", "ಲೈಸೆನ್ಸ್", "ಅನುಸರಣೆ", "ಉಲ್ಲಂಘನೆ",
    "ನ್ಯಾಯಾಲಯ", "ಕೇಸ್", "ಒಪ್ಪಂದ", "ತೋರಿಸುವ", "ತೃಹಾ",
    "ತಗ್ಗ", "ನೋಟಿಸ್", "ಮಾರ್ಪಾಟು", "ಪ್ರತಿಷ್ಠಾ", "ಅಧಿಕಾರ",
    "ಭೂಮಿ", "ಸಂಪತ್ತಿ", "ಮಾಲಿನ್ಯ", "ಕಾನೂನು",
]


# Romanized Telugu keywords (transliterated to Latin script)
ENVIRONMENTAL_KEYWORDS_TE_LATN = [
    "prakaram", "vaatambara", "neeti naanmath", "vaayvaatambara naanmath",
    "vyarthalu", "kachcha tagga", "vyartha nirodhana", "biscalu", "tettuku",
    "malegavi", "tetuku", "drainage", "vaatambara", "pratistha", "purusha",
    "neeru", "stuyachu", "maleato", "prapathi",
]

SOCIAL_KEYWORDS_TE_LATN = [
    "bharaami", "bhora", "makkalu illu", "samooham", "rahisuvaru",
    "jana saarthi aarogyam", "surakshath", "aaksses", "shividhy",
    "matte", "aarogya", "shuchihta", "taai sagina", "neeru",
    "vidyuth", "sarige", "hade", "kelse",
    "yogisi", "balevarege", "janasamooha", "nirodhane",
]

TECHNICAL_KEYWORDS_TE_LATN = [
    "daya", "nirdanam", "mannu", "raste", "naalchu", "tettoku",
    "dosha", "tappu", "taantrikam", "vikasa", "daizain",
    "naanmatha", "samathy", "kaale", "yojane", "pratyam",
    "mugidu", "nirmaan", "neeri", "paiplu", "saruval",
]

FINANCIAL_KEYWORDS_TE_LATN = [
    "kharchu", "budget", "vyartham", "appaarthyam", "vistara", "payment",
    "invois", "billi", "charj", "kharidi", "samarthana",
    "aadaayam", "nasham", "nidhi", "grant", "terasa",
    "kharchu etta", "budget etta", "nityachar", "moolyam",
]

LEGAL_KEYWORDS_TE_LATN = [
    "anumanthi", "aamadam", "license", "sanchaya nibandhanalu",
    "ullanghana", "viti", "kase", "oppandam", "tirasuva",
    "noothiisu", "saruval", "pratishta", "adharaamu", "bhoomi",
    "sampathi", "marpu", "kanoonyu",
]


# Romanized Kannada keywords (transliterated to Latin script)
ENVIRONMENTAL_KEYWORDS_KN_LATN = [
    "parisaara", "vaatambara", "neeri gunamata", "vaayu gunamata",
    "vyartha", "kachada taggare", "samasye", "bisculu", "tettku",
    "malegavi", "turbuku", "malehide", "parisaara samasye",
    "neerinyaaja", "stuyachu", "maleato", "prapathi",
]

SOCIAL_KEYWORDS_KN_LATN = [
    "horagumaari", "horu", "makkalu illu", "samooha", "rahisuvaru",
    "jana saarthi aarogya", "surakshath", "aaksses", "shividhy",
    "matte", "aarogya", "shuchihta", "taai sagina", "neeru",
    "vidyuth", "sarige", "hade", "kelse",
    "yogisi", "balevarege", "janasamooha", "nirodhane",
]

TECHNICAL_KEYWORDS_KN_LATN = [
    "dina", "nirmaan", "mannu", "raste", "naalchu", "ettoku",
    "dosha", "tappu", "taantrika", "vikasa", "daizain",
    "naanmatha", "samathy", "kaale", "yojane", "pratyam",
    "mugidu", "nirmaan", "neeri", "paypla", "saruval",
]

FINANCIAL_KEYWORDS_KN_LATN = [
    "vetchchu", "budget", "kharchu", "han", "paavathi", "parshel",
    "invois", "bil", "charj", "khedi", "samarthana",
    "aadayam", "nasham", "nidhi", "grant", "terasa",
    "vetchchu ettu", "budget ettu", "aarthika", "moolya",
]

LEGAL_KEYWORDS_KN_LATN = [
    "anumathi", "maunya", "license", "anusarane", "ullanghana",
    "nyayalaya", "kase", "oppanda", "torisu", "noothis",
    "nojisu", "pratishtha", "adhara", "bhoomi",
    "sampatti", "marpathu", "kanoonyu",
]


# Global model instances
_classifier = None
_device = "cpu"


@contextmanager
def torch_no_grad():
    """Context manager for inference without gradient computation."""
    with torch.no_grad():
        yield


def _load_keyword_classifier():
    """Load keyword-based classifier (always available)."""
    return True  # Always available, no model needed


def _load_embeddings_model():
    """Load sentence transformer embeddings model for semantic matching."""
    try:
        from sentence_transformers import SentenceTransformer
        model = SentenceTransformer('all-MiniLM-L6-v2')
        return model
    except Exception:
        return None


def initialize_models(device_str: str = None):
    """Initialize all models at startup.

    Note: This only initializes keyword-based fallback.
    Trained models (mBERT, XLM-R) must be loaded separately via load_trained_model().
    MODEL_STATUS flags remain False until actual weights are loaded.
    """
    global _device
    if device_str:
        _device = device_str
    elif torch.cuda.is_available():
        _device = "cuda"

    try:
        _load_keyword_classifier()
        print(f"Keyword classifier initialized on {_device}")
        print("WARNING: No trained models loaded. MODEL_STATUS flags are False.")
        print("Classification will use keyword fallback only, not ML inference.")
    except Exception as e:
        print(f"Warning: Model initialization issue: {e}")


def load_trained_model(model_name: str) -> bool:
    """Load a trained model and update MODEL_STATUS flags.

    Returns True if model loaded successfully, False otherwise.
    """
    global _classifier
    try:
        if "bert" in model_name.lower() or "xlm-roberta" in model_name.lower():
            from transformers import AutoModelForSequenceClassification, AutoTokenizer
            _classifier = AutoModelForSequenceClassification.from_pretrained(model_name)
            _tokenizer = AutoTokenizer.from_pretrained(model_name)
            ModelStatus.CLASSIFICATION_MODEL = True
            print(f"Loaded trained classification model: {model_name}")
            return True
    except Exception as e:
        print(f"Failed to load {model_name}: {e}")
    return False


def detect_language(text: str, language: Optional[LanguageCode] = None) -> DetectLanguageResponse:
    """Detect language of input text using regex patterns and heuristics.

    Order of detection:
    1. Language hint (if provided) - returns immediately
    2. Telugu unicode script (te)
    3. Kannada unicode script (kn)
    4. Romanized Telugu keywords (te-Latn)
    5. Romanized Kannada keywords (kn-Latn)
    6. Default to English (en)
    """
    # If language hint provided, use it directly
    if language is not None:
        lang_map = {
            LanguageCode.EN: ("en", "Latin"),
            LanguageCode.TE: ("te", "Telugu"),
            LanguageCode.KN: ("kn", "Kannada"),
            LanguageCode.TE_LATN: ("te-Latn", "Latin"),
            LanguageCode.KN_LATN: ("kn-Latn", "Latin"),
        }
        if language in lang_map:
            lang, script = lang_map[language]
            return DetectLanguageResponse(language=lang, confidence=0.90, script=script)

    telugu_unicode = re.compile(r'[ఀ-౿]')  # Telugu unicode range
    kannada_unicode = re.compile(r'[ಀ-೿]')  # Kannada unicode range

    has_telugu = bool(telugu_unicode.search(text))
    has_kannada = bool(kannada_unicode.search(text))

    if has_telugu:
        return DetectLanguageResponse(
            language="te",
            confidence=0.99,
            script="Telugu"
        )
    if has_kannada:
        return DetectLanguageResponse(
            language="kn",
            confidence=0.99,
            script="Kannada"
        )

    text_lower = text.lower()

    # Romanized Telugu keyword patterns (including telisindhane, neeku, nenu)
    romanized_te_keywords = [
        "neeku", "nenu", "nannu", "neelu", "nee", "anu", "adhi",
        "telisindhane", "teli", "tala", "talaka", "talaatlu", "telaatlu",
        "prakaram", "vaatambara", "vyarthalu", "kachcha", "ganda",
        "neeru", "vaayu", "kharchu", "budget", "invois", "darvu", "sambandu",
        "raaste", "maalai", "kaavu", "saath", "velu",
    ]

    # Romanized Kannada keyword patterns (including balebaruttadane, nenage)
    romanized_kn_keywords = [
        "nenage", "nanage", "nanne", "nelu", "neelu",
        "mana", "beku", "halu", "handu", "sukku",
        "prakasa", "vikaasha", "vyartha", "kachcha", "sada",
        "neeri", "balu", "mannu", "raste", "taalu",
        "balebaruttadane", "vattutu", "bechchu", "baage", "belli",
        "manchu", "belaku", "dina", "hara", "korbu",
    ]

    # Check Romanized Kannada first (has more unique keywords)
    # These keywords are unique to Kannada and shouldn't match Telugu
    kn_unique_patterns = ["nenage", "balebaruttadane", "nanage", "prakasa", "vikaasha", "sukku", "belaku", "vattutu", "bechchu", "baage", "manchu"]
    for kw in kn_unique_patterns:
        if kw in text_lower:
            return DetectLanguageResponse(
                language="kn-Latn",
                confidence=0.90,
                script="Latin"
            )

    # Check Romanized Telugu
    for kw in romanized_te_keywords:
        if kw in text_lower:
            return DetectLanguageResponse(
                language="te-Latn",
                confidence=0.90,
                script="Latin"
            )

    # Check Romanized Kannada (remaining patterns)
    for kw in romanized_kn_keywords:
        if kw in text_lower:
            return DetectLanguageResponse(
                language="kn-Latn",
                confidence=0.90,
                script="Latin"
            )

    return DetectLanguageResponse(
        language="en",
        confidence=0.95,
        script="Latin"
    )


def classify(text: str, language: Optional[LanguageCode] = None) -> ClassificationResult:
    """Classify text into infrastructure stakeholder categories.

    Uses deterministic keyword-based matching as the primary classification method.
    When trained ML model IS loaded (ModelStatus.CLASSIFICATION_MODEL = True),
    would use model inference instead (currently placeholder).

    Categories: environmental, social, technical, financial, legal

    For low-confidence or ambiguous text, returns category="unclassified" to flag
    for human review rather than fabricating a classification.

    Args:
        text: The citizen feedback text to classify
        language: Optional language hint (en, te, kn, te-Latn, kn-Latn)

    Returns:
        ClassificationResult with category, confidence, method, isModelReady
    """
    text_lower = text.lower()
    detected_lang = language or detect_language(text).language

    # Use ML model if loaded, otherwise use keyword-based fallback
    if ModelStatus.CLASSIFICATION_MODEL and _classifier is not None:
        raise ModelNotReadyError("ML model logic not implemented yet")

    # Select keyword sets based on detected/applied language
    if detected_lang in ("te", "te-Latn"):
        env_keywords = ENVIRONMENTAL_KEYWORDS_EN + ENVIRONMENTAL_KEYWORDS_TE + ENVIRONMENTAL_KEYWORDS_TE_LATN
        social_keywords = SOCIAL_KEYWORDS_EN + SOCIAL_KEYWORDS_TE + SOCIAL_KEYWORDS_TE_LATN
        technical_keywords = TECHNICAL_KEYWORDS_EN + TECHNICAL_KEYWORDS_TE + TECHNICAL_KEYWORDS_TE_LATN
        financial_keywords = FINANCIAL_KEYWORDS_EN + FINANCIAL_KEYWORDS_TE + FINANCIAL_KEYWORDS_TE_LATN
        legal_keywords = LEGAL_KEYWORDS_EN + LEGAL_KEYWORDS_TE + LEGAL_KEYWORDS_TE_LATN
    elif detected_lang in ("kn", "kn-Latn"):
        env_keywords = ENVIRONMENTAL_KEYWORDS_EN + ENVIRONMENTAL_KEYWORDS_KN + ENVIRONMENTAL_KEYWORDS_KN_LATN
        social_keywords = SOCIAL_KEYWORDS_EN + SOCIAL_KEYWORDS_KN + SOCIAL_KEYWORDS_KN_LATN
        technical_keywords = TECHNICAL_KEYWORDS_EN + TECHNICAL_KEYWORDS_KN + TECHNICAL_KEYWORDS_KN_LATN
        financial_keywords = FINANCIAL_KEYWORDS_EN + FINANCIAL_KEYWORDS_KN + FINANCIAL_KEYWORDS_KN_LATN
        legal_keywords = LEGAL_KEYWORDS_EN + LEGAL_KEYWORDS_KN + LEGAL_KEYWORDS_KN_LATN
    else:  # English and default
        env_keywords = ENVIRONMENTAL_KEYWORDS_EN
        social_keywords = SOCIAL_KEYWORDS_EN
        technical_keywords = TECHNICAL_KEYWORDS_EN
        financial_keywords = FINANCIAL_KEYWORDS_EN
        legal_keywords = LEGAL_KEYWORDS_EN

    # Count keyword matches for each category
    scores = {
        "environmental": sum(1 for kw in env_keywords if kw in text_lower),
        "social": sum(1 for kw in social_keywords if kw in text_lower),
        "technical": sum(1 for kw in technical_keywords if kw in text_lower),
        "financial": sum(1 for kw in financial_keywords if kw in text_lower),
        "legal": sum(1 for kw in legal_keywords if kw in text_lower),
    }

    total_matches = sum(scores.values())

    # Determine classification based on matches
    if total_matches < MIN_CLASSIFICATION_THRESHOLD:
        # Not enough matches - return unclassified for human review
        return ClassificationResult(
            category="unclassified",
            confidence=round(BASE_CONFIDENCE_FLOOR, 4),
            subcategory=None,
            method="keyword",
            isModelReady=False,
        )

    # Normalize scores to get confidence for top category
    confidences = {k: v / total_matches for k, v in scores.items()}
    predicted_category = max(confidences, key=confidences.get)
    category_confidence = confidences[predicted_category]

    # Calculate final confidence with boost for matches
    # Base confidence is 0.3, add portion of normalized score
    confidence = min(BASE_CONFIDENCE_CAP, BASE_CONFIDENCE_FLOOR + category_confidence * 0.5)

    return ClassificationResult(
        category=predicted_category,
        confidence=round(confidence, 4),
        subcategory=None,
        method="keyword",
        isModelReady=False,  # True only when actual ML model loaded
    )


def extract_entities(text: str, language: Optional[LanguageCode] = None) -> EntityExtraction:
    """Extract entities from text using pattern-based extraction."""
    locations = []
    stakeholders = []
    infrastructure_types = []
    dates = []

    # Location patterns
    location_patterns = [
        r'(?:in|at|near|between)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})',
        r'\b(Bengaluru|Bangalore|Mysore|Hubli|Belagavi|Kolkata|Delhi|Mumbai|Hyderabad|Chennai|Ahmedabad)\b',
        r'\b(Ward\s*\d+|Zone\s*\d+|Sector\s*\d+)\b',
    ]

    for pattern in location_patterns:
        matches = re.findall(pattern, text, re.IGNORECASE)
        locations.extend([m if isinstance(m, str) else m[0] for m in matches if m])

    # Infrastructure type patterns based on classification categories
    infra_patterns = {
        "power_transmission": r'\b(transmission|substation|transformer|grid|electrif|power|line|tower|substation)',
        "road_highway": r'\b(road|highway|street|avenue|drive|boulevard|NH-?\d+|national\s+highway|road\s+construction)',
        "water_supply": r'\b(water|pipeline|sewerage|drainage|irrigation|well|reservoir|water\s+treatment)',
        "railway": r'\b(railway|rail|metro|station|track|railway\s+station)',
        "healthcare": r'\b(hospital|clinic|sanitarium|health|medical|hospital\s+building)',
        "airport": r'\b(airport|atf|aerodrome|runway)',
    }

    for tag, pattern in infra_patterns.items():
        if re.search(pattern, text, re.IGNORECASE):
            infrastructure_types.append(tag)

    # Date patterns
    date_patterns = [
        r'\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b',
        r'\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}\b',
        r'\b(\d{4})\b',
    ]

    for pattern in date_patterns:
        matches = re.findall(pattern, text, re.IGNORECASE)
        dates.extend(matches)

    return EntityExtraction(
        locations=list(dict.fromkeys(locations)),
        stakeholders=list(dict.fromkeys(stakeholders)),
        infrastructureTypes=list(dict.fromkeys(infrastructure_types)),
        dates=list(dict.fromkeys(dates))
    )


def analyze(text: str, language: Optional[LanguageCode] = None) -> AnalyzeResult:
    """Combined analysis: language detection + classification + entity extraction."""
    detected = detect_language(text, language)
    classification = classify(text, language)
    entities = extract_entities(text, language)

    return AnalyzeResult(
        language=detected.language,
        languageConfidence=detected.confidence,
        classification=classification,
        entities=entities
    )