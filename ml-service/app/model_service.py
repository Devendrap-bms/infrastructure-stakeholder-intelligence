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

from pathlib import Path
from app.schemas import (
    AnalyzeResult,
    ClassificationResult,
    DetectLanguageResponse,
    DocumentFact,
    DocumentIntelligenceResponse,
    EntityExtraction,
    LanguageCode,
)
from app.similarity import (
    load_similarity_model,
    load_transliteration_lexicons,
    normalize_text,
)


class ModelStatus:
    """Tracks actual trained model loading status.

    These flags reflect whether actual model WEIGHTS are loaded.
    They should be False when only using keyword/baseline methods.
    """
    LID_MODEL: bool = False
    CLASSIFICATION_MODEL: bool = False
    EXTRACTION_MODEL: bool = False
    CONCERN_12CLASS_MODEL: bool = False
    URGENCY_MODEL: bool = False
    CLASSIFICATION_MODEL_NAME: Optional[str] = None
    LID_MODEL_NAME: Optional[str] = None
    CONCERN_12CLASS_MODEL_NAME: Optional[str] = None
    URGENCY_MODEL_NAME: Optional[str] = None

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
# Environment: pollution, air/water quality, waste, flood, drainage, water, environment
ENVIRONMENTAL_KEYWORDS_TE = [
    "వరద", "వరదలు", "వర్షం", "నీరు", "రోడ్డు",
    # Environment
    "వాతావరణం", "ప్రకృతి", "పర్యావరణం", "వాతావరణ సమస్య", "వాతావరణ నేర్పు",
    # Water quality
    "నీటి నాణ్యత", "నీటి నాణ్యతపై", "నీరు", "తూక్కు", "వర్షపాతం", "వర్షం",
    "నీటి వ్యవస్థ", "సరఫరా", "ప్రవాహం", "వ్యర్థ నిర్వహణ",
    # Air quality
    "వాయువ్య నాణ్యత",
    # Waste
    "వ్యర్థాలు", "కచ్చా", "బిసిలు", "గంధకరం", "గండి",
    # Flood/drainage
    "తూక్కడం", "దారుణత", "బాగితం", "నీటి ప్రకారం",
    # Infrastructure (water, road related)
    "రోడ్డు", "రోడ్", "వాహింగ్", "వాహన", "రస్తె", "మార్గం", "దారి",
    "హైవే", "స్ట్రీట్", "నాషనల్", "పావెట్", "రైలువై",
    # General environmental concern terms
    "ప్రకారం", "తుట్టెందుకు", "ప్రమాదం", "భద్రత", "సురక్షత", "నిర్పర",
]

SOCIAL_KEYWORDS_TE = [
    "విస్తరణ", "వసాలు", "గృహాధికారం", "పుల్లవి", "సమూహం", "మంది",
    "ప్రజా ఆరోగ్యం", "భద్రత", "యాక్సెస్", "విద్య", "పాఠశాల",
    "ారుక్యం", "వైద్యం", "ఆరోగ్యం", "శుచిత్తరత", "బాథ",
    "నీటి సరఫరా", "వైద్య సరఫరా", "రవాణా", "ప్రమాదం", "ఉపాధి",
    "ఉద్యోగి", "ఉద్యోగ సంకీర్ణత", "బంధార్థం", "సామాజిక",
    "రోడ్డు", "వాహనాలు", "మార్గం", "తప్పు", "నెలకు", "విభజన",
    "పిల్లలు", "బాల్యం", "సంతానం", "ప్రేక్షకులు", "ముగింపు",
]

TECHNICAL_KEYWORDS_TE = [
    "దయచేసి", "త్రోత్తుకో", "నిర్మాణం", "ఇల్లు", "రవాణా", "దారి",
    "క్రందింపు", "నష్టం", "దుష్టం", "సాంకేతికం", "అభివృద్ధి",
    "డిజైన్", "నాణ్యత", "ప్రతిభ", "తల్లి", "వైద్యుడు",
    "ప్రతిబంధం", "సమయపు", "రుటుకో", "పెట్టుబడి", "దొంగులు",
    "నిర్మాణ ఖర్చు", "ఇంధనం", "విద్యుత్", "సరకువల", "పైప్‌లు",
    "రోడ్", "హైవే", "స్ట్రీట్", "నాషనల్", "హైవే", "పావెట్",
    "నిర్మాణ", "ముద్రణ", "అమ్మక", "దిశ", "రహదారి", "మార్చు", "సమస్య",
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
# Environment: pollution, air/water quality, waste, flood, drainage, water, environment
ENVIRONMENTAL_KEYWORDS_KN = [
    "ಮಳೆ", "ಭಾರಿ ಮಳೆ", "ನೀರು", "ರಸ್ತೆ", "ಪ್ರವಾಹ",
    # Environment
    "ಪರಿಸರ", "ವಾತಾವರಣ", "ಪರಿಸರ ಸಮಸ್ಯೆ", "ಪ್ರಕೃತಿ",
    # Water quality
    "ನೀರಿನ ಗುಣಮಟ್ಟ", "ನೀರಿನ್ಯಾಜಕ", "ನೀರು", "ತೂಕ್ಕು", "ಮಳೆಗಾವಿ", "ಮಲೆಮಳೆ",
    "ನೀರಿನ್ಯಾಜಕ", "ಸರಫರೆ", "ಪ್ರವಾಹ", "ತಾರೆ",
    # Air quality
    "ವಾಯು ಗುಣಮಟ್ಟ",
    # Waste
    "ವ್ಯರ್ಥ", "ಕಚೆದು ತರ್ಗ", "ಬಿಸಿಲು", "ತೂಕ್ಕು",
    # Flood/drainage
    "ತುರೆಹುಿ", "ಕಲೆಮಳೆ", "ಪರಿಸರ ಸಮಸ್ಯೆ",
    # Infrastructure (water, road related)
    "ರೋಡ್", "ರಸ್ತೆ", "ರಹದ", "ಮಾರ್ಗ", "ದಾರಿ", "ಹೈವೇ", "ಸ್ಟ್ರೀಟ್",
    "ಫ್ಲಡ್", "ವಾವಳಿ", "ಮಳೆ", "ವಿಷಯ",
    # General environmental concern terms
    "ಅಪಾಯ", "ಸುರಕ್ಷತೆ", "ಭದ್ರತಾ", "ಆಪತ್ತ", "ನಿರ್ಪರ",
    # Road/highway
    "ಹೈವೇ", "ಪಾವೆಟ್", "ನೇಷನಲ್",
]

SOCIAL_KEYWORDS_KN = [
    "ಹೊರಗುಮಾರಿ", "ಹೊರೆ", "ಮಕ್ಕಳ ಇಲ್ಲ", "ಸಮೂಹ", "ರಹಿಸುವರು",
    "ಜನಸಾರ್ಥಿ ಆರೋಗ್ಯ", "ಸುರಕ್ಷತೆ", "ಯಾಕ್ಸೆಸ್", "ಶಿಕ್ಷಣ",
    "ಮತ್ತೆ", "ಆರೋಗ್ಯ", "ಶುಚಿತ್ವ", "ತೈ ಸಾಗಿನ", "ನೀರು",
    "ವಿದ್ಯುತ್", "ಸಾರಿಗೆ", "ಹಾದಿ", "ಕೆಲಸ",
    "ಉದ್ಯೋಗಿ", "ಬೆಳವಣಿಗೆ", "ಜನಸಮೂಹ", "ನಿರ್ವಹಣೆ",
    "ರೋಡ್", "ವಾಹನ", "ಮಾರ್ಗ", "ತಪ್ಪು", "ಯಮನ", "ವಿಭಜನೆ",
    "ಮಕ್ಕಳು", "ಬಾಲ್ಯಂ", "ಸಂತಾನ", "ಮುಗಿದು",
]

TECHNICAL_KEYWORDS_KN = [
    "ದಿನ", "ನಿರ್ಮಾಣ", "ಮನೆ", "ರಸ್ತೆ", "ನಾಲ್ಕು", "ತೆಗೆದುಕೊಳ್ಳು",
    "ದೋಷ", "ತಪ್ಪು", "ತಾಂತ್ರಿಕ", "ವಿಕಾಸ", "ಡಿಜೈನ್",
    "ನಾಣ್ಯತೆ", "ಸಾಮಗ್ರಿ", "ಕಲೆ", "ಉಡುಪಿನ", "ಕಾರ್ಯ",
    "ಸಮಯದ", "ಯೋಜನೆ", "ಪ್ರಾರಂಭ", "ಮುಗಿದು", "ನಿರ್ಮಾಣ ಖರ್ಚು",
    "ವಿದ್ಯುತ್", "ಪೈಪ್", "ಸರ್ಕುವಲ್", "ಬ್ರೋಡ್", "ತಂಡ",
    "ರೋಡ್", "ಹೈವೇ", "ಸ್ಟ್ರೀಟ್", "ನೇಷನಲ್", "ಹೈವೇ", "ಪಾವೆಟ್",
    "ನಿರ್ಮಣ", "ನಕಶಾ", "ಮಾರ್ಗ", "ಕಾರ್ಯ", "ಸಮಸ್ಯೆ", "ರಹದ", "ರಸ್ತೆಯಲ್ಲಿ",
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
# Romanized Telugu keywords (transliterated to Latin script)
ENVIRONMENTAL_KEYWORDS_TE_LATN = [
    "prakaram", "vaatambara", "neeti naanmath", "vaayvaatambara naanmath",
    "vyarthalu", "kachcha tagga", "vyartha nirodhana", "biscalu", "tettuku",
    "malegavi", "tetuku", "drainage", "vaatambara", "pratistha", "purusha",
    "neeru", "stuyachu", "maleato", "prapathi",
    # Water-related
    "neelu", "nee", "neeru", "nuru", "nillu", "neeli",
    # Flood
    "tettuku", "tetuku", "turbuku", "malehide",
    # Environment
    "vaatambara samasye", "parisaara samasye",
    # Road
    "raaste", "raasthe", "maalai", "kaavu", "saath", "velu", "marga", "darvu",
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
# Includes multiple transliteration schemes for robustness
# Romanized Kannada keywords (transliterated to Latin script)
ENVIRONMENTAL_KEYWORDS_KN_LATN = [
    "bhari", "male", "maley", "maḷe", "maḷeya", "neeru",
    # Standard transliteration
    "parisaara", "vaatambara", "neeri gunamata", "vaayu gunamata",
    "vyartha", "kachada taggare", "samasye", "bisculu", "tettku",
    "malegavi", "turbuku", "malehide", "parisaara samasye",
    "neerinyaaja", "stuyachu", "maleato", "prapathi",
    "road", "highway", "street", "flood", "drainage", "water", "school",
    "children", "safety", "sudden", "rain", "muktad",
    # Kannada-script-in-Latin (alternative transliteration)
    "rastheyalli", "raste", "rasthe", "maleyadaga", "maleya", "made",
    "neeru", "nilu", "neeru", "neer",
    "apaya", "apaya", "apaya", "pramadanda",
    "makkalu", "makkalige", "makku",
    "bheeri", "bhari", "malele",
    "road", "highway", "street", "water", "drain",
    "flood", "drainage", "rain", "weather", "disaster",
]

SOCIAL_KEYWORDS_KN_LATN = [
    "horagumaari", "horu", "makkalu illu", "samooha", "rahisuvaru",
    "jana saarthi aarogya", "surakshath", "aaksses", "shividhy",
    "matte", "aarogya", "shuchihta", "taai sagina", "neeru",
    "vidyuth", "sarige", "hade", "kelse",
    "yogisi", "balevarege", "janasamooha", "nirodhane",
    "road", "highway", "street", "water", "drain",
    # Kannada-script-in-Latin
    "makkalu", "makkalige", "balebaruttadane",
    "pramadam", "apāya", "apaya",
    "bhari", "bhāri", "maḷele", "maḍe",
]

TECHNICAL_KEYWORDS_KN_LATN = [
    "raste", "nirdanam", "problem", "construction",
    "dina", "nirmaan", "mannu", "raste", "naalchu", "ettoku",
    "dosha", "tappu", "taantrika", "vikasa", "daizain",
    "naanmatha", "samathy", "kaale", "yojane", "pratyam",
    "mugidu", "nirmaan", "neeri", "paypla", "saruval",
    "road", "construction", "bridge", "work", "material", "cement",
    # Kannada-script-in-Latin
    "rastheyalli", "rasthe", "raste", "maḷeyādāga", "maḍe",
    "nīru", "nillu", "neeru",
    "apāya", "apaya",
    "makkalu", "makkalige",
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
_tokenizer = None
_classifier_labels: List[str] = []
_lid_model = None
_lid_tokenizer = None
_lid_labels: List[str] = []
_concern12_model = None
_concern12_tokenizer = None
_concern12_labels: List[str] = []
_urgency_model = None
_urgency_tokenizer = None
_urgency_labels: List[str] = []
_device = "cpu"

_MODELS_ROOT = Path(__file__).resolve().parents[1] / "models"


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


def _load_seq_cls_checkpoint(model_dir: str) -> Tuple[Any, Any, List[str]]:
    from transformers import AutoConfig, AutoModelForSequenceClassification, AutoTokenizer

    config = AutoConfig.from_pretrained(model_dir)
    if config.model_type not in {"bert", "xlm-roberta"}:
        raise ValueError(f"Unsupported model type: {config.model_type}")
    num_labels = int(getattr(config, "num_labels", 0))
    id2label = getattr(config, "id2label", {})
    labels = [
        str(id2label.get(index, id2label.get(str(index), "")))
        for index in range(num_labels)
    ]
    load_dtype = torch.float16 if _device == "cuda" else torch.float32
    model = AutoModelForSequenceClassification.from_pretrained(model_dir, dtype=load_dtype)
    tokenizer = AutoTokenizer.from_pretrained(model_dir)
    model.to(_device)
    model.eval()
    return model, tokenizer, labels


def load_auxiliary_model(task: str, model_dir: str) -> bool:
    """Load trained auxiliary models (lid_5lang, concern_12class, urgency)."""
    global _lid_model, _lid_tokenizer, _lid_labels
    global _concern12_model, _concern12_tokenizer, _concern12_labels
    global _urgency_model, _urgency_tokenizer, _urgency_labels

    try:
        model, tokenizer, labels = _load_seq_cls_checkpoint(model_dir)
    except Exception as e:
        print(f"Failed to load {task} model from {model_dir}: {e}")
        return False

    if task == "lid_5lang":
        _lid_model, _lid_tokenizer, _lid_labels = model, tokenizer, labels
        ModelStatus.LID_MODEL = True
        ModelStatus.LID_MODEL_NAME = model_dir
        return True
    if task == "concern_12class":
        _concern12_model, _concern12_tokenizer, _concern12_labels = model, tokenizer, labels
        ModelStatus.CONCERN_12CLASS_MODEL = True
        ModelStatus.CONCERN_12CLASS_MODEL_NAME = model_dir
        return True
    if task == "urgency":
        _urgency_model, _urgency_tokenizer, _urgency_labels = model, tokenizer, labels
        ModelStatus.URGENCY_MODEL = True
        ModelStatus.URGENCY_MODEL_NAME = model_dir
        return True
    return False


def load_default_trained_models() -> Dict[str, bool]:
    """Load evidence-selected trained checkpoints from ml-service/models/ if present."""
    if os.environ.get("ML_DISABLE_TRAINED_MODELS") == "1":
        return {"concern_5class": False, "concern_12class": False, "urgency": False, "lid_5lang": False}

    load_transliteration_lexicons()
    load_similarity_model(local_files_only=True)

    status = {
        "concern_5class": False,
        "concern_12class": False,
        "urgency": False,
        "lid_5lang": False,
    }
    p5 = _MODELS_ROOT / "concern_5class" / "mbert"
    if (p5 / "model.safetensors").exists():
        status["concern_5class"] = load_trained_model(str(p5))

    p12 = _MODELS_ROOT / "concern_12class" / "xlmr"
    if (p12 / "model.safetensors").exists():
        status["concern_12class"] = load_auxiliary_model("concern_12class", str(p12))

    purg = _MODELS_ROOT / "urgency" / "xlmr"
    if (purg / "model.safetensors").exists():
        status["urgency"] = load_auxiliary_model("urgency", str(purg))

    plid = _MODELS_ROOT / "lid_5lang" / "mbert"
    if (plid / "model.safetensors").exists():
        status["lid_5lang"] = load_auxiliary_model("lid_5lang", str(plid))

    try:
        from app.translator import load_translation_model
        status["translator"] = load_translation_model(local_files_only=True)
    except Exception:
        status["translator"] = False

    try:
        from app.qa_service import load_qa_model
        status["qa_generative"] = load_qa_model(local_files_only=True)
    except Exception:
        status["qa_generative"] = False

    return status


def initialize_models(device_str: str = None, load_trained: bool = False):
    """Initialize models at startup.

    When load_trained=True and trained checkpoints exist on disk (unless
    ML_DISABLE_TRAINED_MODELS=1), loads the selected mBERT/XLM-R checkpoints.
    """
    global _device
    if device_str:
        _device = device_str
    elif torch.cuda.is_available():
        _device = "cuda"

    try:
        _load_keyword_classifier()
        if load_trained:
            loaded = load_default_trained_models()
            print(f"Models initialized on {_device}: {loaded}")
        else:
            print(f"Keyword classifier initialized on {_device}")
    except Exception as e:
        print(f"Warning: Model initialization issue: {e}")


def load_trained_model(model_name: str) -> bool:
    """Load a trained model and update MODEL_STATUS flags.

    Only accepts BERT/XLM-R checkpoints with the five expected label names,
    because a base encoder or an uninitialized classification head is not ready
    for inference.
    """
    global _classifier, _tokenizer, _classifier_labels
    ModelStatus.CLASSIFICATION_MODEL = False
    ModelStatus.CLASSIFICATION_MODEL_NAME = None
    _classifier = None
    _tokenizer = None
    _classifier_labels = []

    try:
        from transformers import (
            AutoConfig,
            AutoModelForSequenceClassification,
            AutoTokenizer,
        )

        config = AutoConfig.from_pretrained(model_name)
        if config.model_type not in {"bert", "xlm-roberta"}:
            print(f"Unsupported classification model type: {config.model_type}")
            return False

        num_labels = int(getattr(config, "num_labels", 0))
        id2label = getattr(config, "id2label", {})
        labels = [
            str(id2label.get(index, id2label.get(str(index), ""))).lower()
            for index in range(num_labels)
        ]
        if num_labels != len(CATEGORIES) or set(labels) != set(CATEGORIES):
            print(
                "Classification checkpoint must define exactly the five "
                "infrastructure category labels"
            )
            return False

        load_dtype = torch.float16 if _device == "cuda" else torch.float32
        classifier = AutoModelForSequenceClassification.from_pretrained(model_name, dtype=load_dtype)
        tokenizer = AutoTokenizer.from_pretrained(model_name)
        classifier.to(_device)
        classifier.eval()

        _classifier = classifier
        _tokenizer = tokenizer
        _classifier_labels = labels
        ModelStatus.CLASSIFICATION_MODEL = True
        ModelStatus.CLASSIFICATION_MODEL_NAME = model_name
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
        "parisaara", "samasye", "nirdanam", "rasteyalli",
        "maadanu", "nidane", "hara", "kudle", "bannade",
    ]

    # Check strong Romanized Kannada markers before shared/overlapping terms.
    romanized_kn_strong = [
        "namma", "pradesha", "pradeshadalli", "nilluttide",
        "nirmaanadinda", "raste", "nilluttide", "nirdanam",
    ]
    for kw in romanized_kn_strong:
        if kw in text_lower:
            return DetectLanguageResponse(
                language="kn-Latn",
                confidence=0.90,
                script="Latin",
            )

    # Check strong Romanized Telugu markers before shared/overlapping terms.
    romanized_te_strong = [
        "maa", "prantam", "prantham", "nilichipothondi",
        "nirmaanam", "valla", "meeru", "andariki",
    ]
    for kw in romanized_te_strong:
        if kw in text_lower:
            return DetectLanguageResponse(
                language="te-Latn",
                confidence=0.90,
                script="Latin",
            )

    # Check remaining Romanized Kannada unique keywords.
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

    if ModelStatus.LID_MODEL and _lid_model is not None and _lid_tokenizer is not None and _lid_labels:
        try:
            inputs = _lid_tokenizer(text, truncation=True, max_length=96, return_tensors="pt")
            inputs = {k: v.to(_device) for k, v in inputs.items()}
            with torch_no_grad():
                probs = F.softmax(_lid_model(**inputs).logits, dim=-1)[0]
            idx = int(torch.argmax(probs).item())
            pred_lang = _lid_labels[idx]
            script = "Telugu" if pred_lang == "te" else "Kannada" if pred_lang == "kn" else "Latin"
            return DetectLanguageResponse(
                language=pred_lang,
                confidence=round(float(probs[idx].item()), 4),
                script=script,
            )
        except Exception:
            pass

    return DetectLanguageResponse(
        language="en",
        confidence=0.95,
        script="Latin"
    )


def _predict_concern_12class(text: str) -> tuple[Optional[str], list[str]]:
    if not ModelStatus.CONCERN_12CLASS_MODEL or _concern12_model is None or _concern12_tokenizer is None:
        return None, []
    try:
        inputs = _concern12_tokenizer(text, truncation=True, max_length=160, return_tensors="pt")
        inputs = {k: v.to(_device) for k, v in inputs.items()}
        with torch_no_grad():
            probs = F.softmax(_concern12_model(**inputs).logits, dim=-1)[0]
        top_idx = int(torch.argmax(probs).item())
        primary = _concern12_labels[top_idx]
        multi = [
            _concern12_labels[i]
            for i in torch.argsort(probs, descending=True).tolist()[:3]
            if float(probs[i].item()) >= 0.20
        ]
        if primary not in multi:
            multi = [primary] + multi
        return primary, multi
    except Exception:
        return None, []


def _predict_urgency(text: str) -> Optional[str]:
    if ModelStatus.URGENCY_MODEL and _urgency_model is not None and _urgency_tokenizer is not None:
        try:
            inputs = _urgency_tokenizer(text, truncation=True, max_length=160, return_tensors="pt")
            inputs = {k: v.to(_device) for k, v in inputs.items()}
            with torch_no_grad():
                probs = F.softmax(_urgency_model(**inputs).logits, dim=-1)[0]
            top_idx = int(torch.argmax(probs).item())
            return _urgency_labels[top_idx]
        except Exception:
            pass
    lowered = text.lower()
    if any(w in lowered for w in ("collapse", "electrocution", "gas leak", "major flood", "emergency", "critical")):
        return "CRITICAL"
    if any(w in lowered for w in ("urgent", "severe", "sewage", "water main break", "overflow", "hazard")):
        return "HIGH"
    if any(w in lowered for w in ("delay", "pothole", "noise", "dust", "street light")):
        return "MEDIUM"
    return "UNKNOWN"


def classify(text: str, language: Optional[LanguageCode] = None) -> ClassificationResult:
    """Classify text into infrastructure stakeholder categories.

    Uses trained mBERT/XLM-R weights when ModelStatus.CLASSIFICATION_MODEL is True,
    and falls back to explicit deterministic keyword matching when False.
    """
    text_lower = text.lower()
    detected_lang = language or detect_language(text).language
    norm_text = normalize_text(text, str(detected_lang.value if hasattr(detected_lang, "value") else detected_lang))
    concern_12, concerns_multi = _predict_concern_12class(norm_text or text)
    urgency = _predict_urgency(norm_text or text)

    if ModelStatus.CLASSIFICATION_MODEL:
        if _classifier is None or _tokenizer is None or not _classifier_labels:
            raise ModelNotReadyError(
                "Classification model is marked ready but inference resources are unavailable"
            )
        try:
            inputs = _tokenizer(
                norm_text or text,
                truncation=True,
                max_length=512,
                return_tensors="pt",
            )
            inputs = {key: value.to(_device) for key, value in inputs.items()}
            with torch_no_grad():
                logits = _classifier(**inputs).logits
                probabilities = F.softmax(logits, dim=-1)[0]
            predicted_index = int(torch.argmax(probabilities).item())
            category = _classifier_labels[predicted_index]
            ml_conf = float(probabilities[predicted_index].item())
            if category not in CATEGORIES:
                raise ModelNotReadyError(
                    f"Model returned unsupported category label: {category}"
                )
            lang_str = str(detected_lang.value if hasattr(detected_lang, "value") else detected_lang)
            # For non-English languages (te, te-Latn, kn, kn-Latn), if mBERT confidence is
            # below 0.75, check multilingual/Aksharantar keyword signals before committing.
            if lang_str == "en" or ml_conf >= 0.75:
                return ClassificationResult(
                    category=category,
                    confidence=round(ml_conf, 4),
                    subcategory=concern_12.lower() if concern_12 else None,
                    method="ml_model",
                    isModelReady=True,
                    concernCategory=concern_12,
                    concerns=concerns_multi or None,
                    urgency=urgency,
                    modelVersion=ModelStatus.CLASSIFICATION_MODEL_NAME or "mbert-concern-5class",
                )
        except ModelNotReadyError:
            raise
        except Exception as e:
            raise ModelNotReadyError(
                f"Classification model inference failed: {e}"
            ) from e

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
        "environmental": sum(1 for kw in env_keywords if kw.lower() in text_lower),
        "social": sum(1 for kw in social_keywords if kw.lower() in text_lower),
        "technical": sum(1 for kw in technical_keywords if kw.lower() in text_lower),
        "financial": sum(1 for kw in financial_keywords if kw.lower() in text_lower),
        "legal": sum(1 for kw in legal_keywords if kw.lower() in text_lower),
    }

    total_matches = sum(scores.values())

    # Determine classification based on matches
    if total_matches < MIN_CLASSIFICATION_THRESHOLD:
        if ModelStatus.CLASSIFICATION_MODEL and _classifier is not None:
            return ClassificationResult(
                category=category,
                confidence=round(ml_conf, 4),
                subcategory=concern_12.lower() if concern_12 else None,
                method="ml_model",
                isModelReady=True,
                concernCategory=concern_12,
                concerns=concerns_multi or None,
                urgency=urgency,
                modelVersion=ModelStatus.CLASSIFICATION_MODEL_NAME or "mbert-concern-5class",
            )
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
    """Extract entities from text using pattern-based extraction.

    Supports multiple language scripts:
    - English: Location patterns, infrastructure types
    - Telugu: Infrastructure location terms (మార్గం, రోడ్డు, హైవే)
    - Kannada: Infrastructure location terms (ರಸ್ತೆ, ರೋಡ್, ಹೈವೇ)
    """
    locations = []
    stakeholders = []
    infrastructure_types = []
    dates = []

    text_lower = text.lower()

    # Location patterns - English
    location_patterns_en = [
        r'(?:in|at|near|between)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})',
        r'\b(Bengaluru|Bangalore|Mysore|Hubli|Belagavi|Kolkata|Delhi|Mumbai|Hyderabad|Chennai|Ahmedabad)\b',
        r'\b(Ward\s*\d+|Zone\s*\d+|Sector\s*\d+)\b',
    ]

    for pattern in location_patterns_en:
        matches = re.findall(pattern, text, re.IGNORECASE)
        locations.extend([m if isinstance(m, str) else m[0] for m in matches if m])

    # Telugu location terms
    telugu_locations = [
        "మార్గం", "రోడ్డు", "రోడ్", "హైవే", "స్ట్రీట్", "దారి", "రస్తె",
    ]
    for loc in telugu_locations:
        if loc in text or loc.lower() in text_lower:
            locations.append(loc)

    # Kannada location terms
    kannada_locations = [
        "ರಸ್ತೆ", "ರೋಡ್", "ಹೈವೇ", "ಸ್ಟ್ರೀಟ್", "ದಾರಿ", "ಮಾರ್ಗ", "ರಹದ",
    ]
    for loc in kannada_locations:
        if loc in text or loc.lower() in text_lower:
            locations.append(loc)

    # Infrastructure type patterns - English
    infra_patterns = {
        "power_transmission": r'\b(transmission|substation|transformer|grid|electrif|power|line|tower|substation)',
        "road_highway": r'\b(road|highway|street|avenue|drive|boulevard|NH-?\d+|national\s+highway|road\s+construction)',
        "water_supply": r'\b(water|pipeline|sewerage|drainage|irrigation|well|reservoir|water\s+treatment|flood)',
        "railway": r'\b(railway|rail|metro|station|track|railway\s+station)',
        "healthcare": r'\b(hospital|clinic|sanitarium|health|medical|hospital\s+building)',
        "airport": r'\b(airport|atf|aerodrome|runway)',
    }

    for tag, pattern in infra_patterns.items():
        if re.search(pattern, text, re.IGNORECASE):
            infrastructure_types.append(tag)

    # Telugu infrastructure terms
    telugu_infra = {
        "road_highway": ["రోడ్డు", "రోడ్", "హైవే", "స్ట్రీట్", "పావెట్", "నాషనల్", "దారి", "మార్గం", "రస్తె"],
        "water_supply": ["నీరు", "తూక్కు", "సరఫరా", "వ్యర్థ నిర్వహణ", "నీటి వ్యవస్థ", "నీటి నాణ్యత"],
        "flood": ["తూక్కడం", "దారుణత", "బాగితం"],
        "environmental": ["వాతావరణం", "ప్రకృతి", "పర్యావరణం"],
    }

    for tag, terms in telugu_infra.items():
        for term in terms:
            if term in text or term.lower() in text_lower:
                infrastructure_types.append(tag)

    # Kannada infrastructure terms
    kannada_infra = {
        "road_highway": ["ರಸ್ತೆ", "ರೋಡ್", "ಹೈವೇ", "ಸ್ಟ್ರೀಟ್", "ಪಾವೆಟ್", "ನೇಷನಲ್", "ದಾರಿ", "ಮಾರ್ಗ", "ರಹದ"],
        "water_supply": ["ನೀರು", "ತೂಕ್ಕು", "ಸರಫರೆ", "ನೀರಿನ್ಯಾಜಕ", "ತಾರೆ", "ಮಳೆ"],
        "flood": ["ತುರೆಹುಿ", "ಮಲೆಮಳೆ", "ಕಲೆಮಳೆ", "ಪ್ರವಾಹ"],
        "environmental": ["ಪರಿಸರ", "ವಾತಾವರಣ", "ಪರಿಸರ ಸಮಸ್ಯೆ"],
    }

    for tag, terms in kannada_infra.items():
        for term in terms:
            if term in text or term.lower() in text_lower:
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

    # Deduplicate
    return EntityExtraction(
        locations=list(dict.fromkeys(locations)),
        stakeholders=list(dict.fromkeys(stakeholders)),
        infrastructureTypes=list(dict.fromkeys(infrastructure_types)),
        dates=list(dict.fromkeys(dates))
    )


def analyze(text: str, language: Optional[LanguageCode] = None) -> AnalyzeResult:
    """Combined analysis: language detection + classification + entity extraction."""
    detected = detect_language(text, language)
    norm_text = normalize_text(text, detected.language)
    classification = classify(text, language)
    entities = extract_entities(text, language)

    return AnalyzeResult(
        language=detected.language,
        languageConfidence=detected.confidence,
        script=detected.script,
        normalizedText=norm_text,
        classification=classification,
        entities=entities,
        urgency=classification.urgency,
        concerns=classification.concerns,
        modelVersion=classification.modelVersion or "keyword-fallback-v1",
    )


def extract_document_intelligence(
    chunks: List[str],
    document_type: Optional[str] = None,
) -> DocumentIntelligenceResponse:
    """Extract structured facts, risks, mitigations, budgets, timelines, and regulations from document chunks."""
    all_locations: List[str] = []
    all_stakeholders: List[str] = []
    all_infra: List[str] = []
    all_dates: List[str] = []
    facts: List[DocumentFact] = []
    documented_risks: List[Dict[str, Any]] = []
    mitigation_measures: List[Dict[str, Any]] = []
    budget_mentions: List[str] = []
    timeline_mentions: List[str] = []
    regulatory_requirements: List[str] = []

    budget_re = re.compile(r"(?:INR|Rs\.?|USD|\$)\s?[\d,.]+(?:\s?(?:crore|cr|lakh|million|billion|M|B))?|\b\d+(?:\.\d+)?\s?(?:crore|lakh|million|billion)\b", re.IGNORECASE)
    timeline_re = re.compile(r"\b(?:Q[1-4]\s?\d{4}|\d+\s?(?:months?|years?|weeks?)|by\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b", re.IGNORECASE)
    reg_re = re.compile(r"\b(EIA|CRZ|NOC|MoEF(?:CC)?|KSPCB|TSPCB|NHAI|environmental\s+clearance|forest\s+clearance|statutory\s+approval|land\s+acquisition\s+act)\b", re.IGNORECASE)
    risk_signal_re = re.compile(r"\b(risk|hazard|flood|waterlogging|contamination|erosion|displacement|land\s+acquisition|delay|overrun|safety|collapse|shortage|dispute)\b", re.IGNORECASE)
    mitigation_re = re.compile(r"\b(mitigat|buffer|retention\s+pond|noise\s+barrier|relocation\s+package|compensation|drainage\s+upgrade|monitoring|remediation|safeguard)\b", re.IGNORECASE)

    for idx, chunk in enumerate(chunks):
        ent = extract_entities(chunk)
        all_locations.extend(ent.locations)
        all_stakeholders.extend(ent.stakeholders)
        all_infra.extend(ent.infrastructureTypes)
        all_dates.extend(ent.dates)

        for m in budget_re.findall(chunk):
            budget_mentions.append(m.strip())
            facts.append(DocumentFact(factType="budget", value=m.strip(), sourcePassage=chunk[:300], chunkIndex=idx, confidence=0.85, verificationStatus="unverified"))

        for m in timeline_re.findall(chunk):
            timeline_mentions.append(m.strip())
            facts.append(DocumentFact(factType="timeline", value=m.strip(), sourcePassage=chunk[:300], chunkIndex=idx, confidence=0.82, verificationStatus="unverified"))

        for m in reg_re.findall(chunk):
            regulatory_requirements.append(m.strip())
            facts.append(DocumentFact(factType="regulatory", value=m.strip(), sourcePassage=chunk[:300], chunkIndex=idx, confidence=0.88, verificationStatus="unverified"))

        sentences = re.split(r"(?<=[.!?])\s+", chunk.strip())
        for sent in sentences:
            s_clean = sent.strip()
            if len(s_clean) < 12:
                continue
            if risk_signal_re.search(s_clean):
                cls = classify(s_clean[:1000])
                documented_risks.append({
                    "title": s_clean[:120],
                    "category": cls.category if cls.category != "unclassified" else "technical",
                    "concernCategory": cls.concernCategory,
                    "urgency": cls.urgency,
                    "sourcePassage": s_clean[:400],
                    "chunkIndex": idx,
                    "confidence": cls.confidence,
                    "verificationStatus": "unverified",
                    "documentType": document_type,
                })
            if mitigation_re.search(s_clean):
                mitigation_measures.append({
                    "measure": s_clean[:200],
                    "sourcePassage": s_clean[:400],
                    "chunkIndex": idx,
                    "confidence": 0.80,
                    "verificationStatus": "unverified",
                })

    return DocumentIntelligenceResponse(
        entities=EntityExtraction(
            locations=list(dict.fromkeys(all_locations)),
            stakeholders=list(dict.fromkeys(all_stakeholders)),
            infrastructureTypes=list(dict.fromkeys(all_infra)),
            dates=list(dict.fromkeys(all_dates)),
        ),
        facts=facts,
        documentedRisks=documented_risks,
        mitigationMeasures=mitigation_measures,
        budgetMentions=list(dict.fromkeys(budget_mentions)),
        timelineMentions=list(dict.fromkeys(timeline_mentions)),
        regulatoryRequirements=list(dict.fromkeys(regulatory_requirements)),
        verificationStatus="unverified",
        modelVersion=ModelStatus.CLASSIFICATION_MODEL_NAME or "keyword-fallback-v1",
    )