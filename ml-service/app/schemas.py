"""Pydantic schemas for ML Service API requests and responses.

Matches contracts defined in docs/SHARED_CONTRACTS.md §6.
"""

from enum import Enum
from typing import Optional, Annotated

from pydantic import BaseModel, ConfigDict, Field, BeforeValidator, model_validator


def validate_single_text_length(v: str) -> str:
    """Validate single text length (1-1000 chars, non-empty after strip)."""
    if len(v) == 0:
        raise ValueError("text cannot be empty")
    if not v.strip():
        raise ValueError("text cannot be whitespace only")
    if len(v) > 1000:
        raise ValueError(f"text exceeds 1000 character limit ({len(v)} chars)")
    return v


def validate_texts_list(v: list[str]) -> list[str]:
    """Validate texts list for batch endpoints."""
    if len(v) == 0:
        raise ValueError("texts cannot be empty")
    if len(v) > 32:
        raise ValueError(f"batch size exceeds 32 items ({len(v)} items)")
    for i, text in enumerate(v):
        if len(text) == 0:
            raise ValueError(f"text at index {i} cannot be empty")
        if not text.strip():
            raise ValueError(f"text at index {i} cannot be whitespace only")
        if len(text) > 1000:
            raise ValueError(f"text at index {i} exceeds 1000 character limit ({len(text)} chars)")
    return v


class LanguageCode(str, Enum):
    """Supported language identifiers per SHARED_CONTRACTS.md."""
    EN = "en"
    TE = "te"
    TE_LATN = "te-Latn"
    KN = "kn"
    KN_LATN = "kn-Latn"


class DetectLanguageRequest(BaseModel):
    """Request for language detection endpoint."""
    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, BeforeValidator(validate_single_text_length)] = Field(
        ...,
        description="Text to detect language for (1-1000 characters)"
    )


class DetectLanguageResponse(BaseModel):
    """Response for language detection endpoint."""
    language: str = Field(..., description="ISO language code")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Confidence score")
    script: str = Field(..., description="Script identifier (e.g., 'Latn')")


class Category(str, Enum):
    """Classification categories per SHARED_CONTRACTS.md."""
    ENVIRONMENTAL = "environmental"
    SOCIAL = "social"
    TECHNICAL = "technical"
    FINANCIAL = "financial"
    LEGAL = "legal"


class Subcategory(str, Enum):
    """Possible subcategories for classification."""
    WATER_QUALITY = "water quality"
    AIR_QUALITY = "air quality"
    WASTE = "waste"
    NOISE = "noise"
    FLOOD = "flood"
    DISPLACEMENT = "displacement"
    COMMUNITY = "community"
    HEALTH = "health"
    SAFETY = "safety"
    ACCESS = "access"
    COST = "cost"
    TIMELINE = "timeline"
    APPROVAL = "approval"
    PERMIT = "permit"
    ENVIRONMENTAL_IMPACT = "environmental impact"


class ClassificationResult(BaseModel):
    """Single classification result."""
    category: str = Field(..., description="Classification category")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Confidence score")
    subcategory: Optional[str] = Field(None, description="Optional subcategory")
    method: str = Field(..., description="Classification method: 'keyword' or 'ml_model'")
    isModelReady: bool = Field(..., description="True if ML model was loaded for classification")
    concernCategory: Optional[str] = Field(None, description="12-class infrastructure concern category")
    concerns: Optional[list[str]] = Field(None, description="Detected multiple concern categories")
    urgency: Optional[str] = Field(None, description="Urgency level: CRITICAL, HIGH, MEDIUM, LOW, UNKNOWN")
    modelVersion: Optional[str] = Field(None, description="Checkpoint/model version identifier")


class ClassifyResponse(BaseModel):
    """Response for classification endpoint."""
    results: list[ClassificationResult] = Field(..., description="Classification results")


class ClassifyRequest(BaseModel):
    """Request for classification endpoint."""
    model_config = ConfigDict(extra="forbid")

    texts: Annotated[list[str], BeforeValidator(validate_texts_list)] = Field(
        ...,
        description="Texts to classify (max 32 items, max 1000 chars each)"
    )
    languages: Optional[list[LanguageCode]] = Field(
        default=None,
        description="Optional language per text; auto-detect if omitted"
    )

    @model_validator(mode="after")
    def languages_match_texts(self):
        """Validate languages count matches texts count."""
        if self.languages is not None and len(self.languages) != len(self.texts):
            raise ValueError(
                f"languages count ({len(self.languages)}) must match texts count ({len(self.texts)})"
            )
        return self


class ExtractRequest(BaseModel):
    """Request for entity extraction endpoint."""
    model_config = ConfigDict(extra="forbid")

    texts: Annotated[list[str], BeforeValidator(validate_texts_list)] = Field(
        ...,
        description="Texts to extract entities from (max 32 items, max 1000 chars each)"
    )
    languages: Optional[list[LanguageCode]] = Field(
        default=None,
        description="Optional language per text; auto-detect if omitted"
    )

    @model_validator(mode="after")
    def languages_match_texts(self):
        """Validate languages count matches texts count."""
        if self.languages is not None and len(self.languages) != len(self.texts):
            raise ValueError(
                f"languages count ({len(self.languages)}) must match texts count ({len(self.texts)})"
            )
        return self


class EntityExtraction(BaseModel):
    """Extracted entities for a single text."""
    locations: list[str] = Field(default_factory=list, description="Extracted place names")
    stakeholders: list[str] = Field(default_factory=list, description="People/orgs mentioned")
    infrastructureTypes: list[str] = Field(default_factory=list, description="Tech types mentioned")
    dates: list[str] = Field(default_factory=list, description="Date mentions")


class ExtractResponse(BaseModel):
    """Response for entity extraction endpoint."""
    results: list[EntityExtraction] = Field(..., description="Extraction results")


class AnalyzeRequest(BaseModel):
    """Request for combined analyze endpoint."""
    model_config = ConfigDict(extra="forbid")

    texts: Annotated[list[str], BeforeValidator(validate_texts_list)] = Field(
        ...,
        description="Texts to analyze (max 32 items, max 1000 chars each)"
    )
    languages: Optional[list[LanguageCode]] = Field(
        default=None,
        description="Optional language per text; auto-detect if omitted"
    )

    @model_validator(mode="after")
    def languages_match_texts(self):
        """Validate languages count matches texts count."""
        if self.languages is not None and len(self.languages) != len(self.texts):
            raise ValueError(
                f"languages count ({len(self.languages)}) must match texts count ({len(self.texts)})"
            )
        return self


class AnalyzeResult(BaseModel):
    """Combined analysis result for a single text."""
    language: str = Field(..., description="Detected language code")
    languageConfidence: float = Field(..., ge=0.0, le=1.0, description="Language detection confidence")
    script: Optional[str] = Field(None, description="Detected script (Latin, Telugu, Kannada)")
    normalizedText: Optional[str] = Field(None, description="Normalized text preserving original")
    classification: ClassificationResult = Field(..., description="Classification result")
    entities: EntityExtraction = Field(..., description="Extracted entities")
    urgency: Optional[str] = Field(None, description="Urgency level")
    concerns: Optional[list[str]] = Field(None, description="Detected multiple concerns")
    modelVersion: Optional[str] = Field(None, description="Model version identifier")


class AnalyzeResponse(BaseModel):
    """Response for combined analyze endpoint."""
    results: list[AnalyzeResult] = Field(..., description="Analysis results")


class ErrorResponse(BaseModel):
    """Standard error response format per SHARED_CONTRACTS.md §6.6."""
    error: str
    details: Optional[str] = None


class ExtractTextRequest(BaseModel):
    """Request for document text extraction endpoint."""
    model_config = ConfigDict(extra="forbid")

    file_content: str = Field(..., min_length=1, description="Base64-encoded file content")
    file_type: str = Field(..., min_length=1, description="MIME type or short extension (pdf/docx/txt)")
    file_info: str = Field(default="unknown", description="Optional filename for metadata")


class ExtractTextResponse(BaseModel):
    """Response for document text extraction endpoint."""
    text: str = Field(..., description="Full extracted text")
    chunks: list[dict] = Field(default_factory=list, description="Extracted text chunks")
    metadata: dict = Field(default_factory=dict, description="Extraction metadata")
    extraction_method: str = Field(..., description="Extraction method used")


class SimilarityRequest(BaseModel):
    """Request for semantic similarity and duplicate detection."""
    model_config = ConfigDict(extra="forbid")

    query_text: Annotated[str, BeforeValidator(validate_single_text_length)] = Field(
        ..., description="Query feedback text (1-1000 chars)"
    )
    candidates: list[str] = Field(..., min_length=1, max_length=100, description="Candidate texts to compare against")
    query_language: Optional[LanguageCode] = Field(default=None)
    candidate_languages: Optional[list[Optional[LanguageCode]]] = Field(default=None)
    duplicate_threshold: float = Field(default=0.85, ge=0.0, le=1.0)


class SimilarityMatch(BaseModel):
    index: int
    score: float
    isDuplicate: bool


class SimilarityResponse(BaseModel):
    method: str
    modelName: Optional[str] = None
    duplicateThreshold: float
    hasDuplicate: bool
    matches: list[SimilarityMatch]


class DocumentIntelligenceRequest(BaseModel):
    """Request for structured document intelligence extraction."""
    model_config = ConfigDict(extra="forbid")

    chunks: list[str] = Field(..., min_length=1, max_length=64, description="Document text chunks")
    document_type: Optional[str] = Field(default=None, description="Document type (DPR, EIA, etc.)")


class DocumentFact(BaseModel):
    factType: str
    value: str
    sourcePassage: str
    chunkIndex: int
    confidence: float
    verificationStatus: str = "unverified"


class DocumentIntelligenceResponse(BaseModel):
    entities: EntityExtraction
    facts: list[DocumentFact]
    documentedRisks: list[dict]
    mitigationMeasures: list[dict]
    budgetMentions: list[str]
    timelineMentions: list[str]
    regulatoryRequirements: list[str]
    verificationStatus: str = "unverified"
    modelVersion: str


class TranslateRequest(BaseModel):
    """Request for multilingual translation endpoint."""
    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, BeforeValidator(validate_single_text_length)] = Field(
        ..., description="Text to translate (1-1000 chars)"
    )
    source_language: LanguageCode = Field(..., description="Source language code")
    target_language: LanguageCode = Field(default=LanguageCode.EN, description="Target language code")


class TranslateResponse(BaseModel):
    """Response for multilingual translation endpoint."""
    translatedText: str
    sourceLanguage: str
    targetLanguage: str
    status: str
    confidence: float
    method: str
    modelName: Optional[str] = None
    normalizedInput: Optional[str] = None
    error: Optional[str] = None


class QARequest(BaseModel):
    """Request for project-aware RAG & generative Q&A endpoint."""
    model_config = ConfigDict(extra="forbid")

    question: Annotated[str, BeforeValidator(validate_single_text_length)] = Field(
        ..., description="Citizen question (1-1000 chars)"
    )
    language: LanguageCode = Field(default=LanguageCode.EN)
    project: dict = Field(default_factory=dict)
    documents: list[dict] = Field(default_factory=list, max_length=64)
    knowledgeGraph: list[dict] = Field(default_factory=list, max_length=40)
    historicalEvidence: list[dict] = Field(default_factory=list, max_length=40)
    conversationHistory: list[dict] = Field(default_factory=list, max_length=10)


class QAResponse(BaseModel):
    """Response for project-aware Q&A endpoint."""
    question: str
    englishQuestion: str
    language: str
    questionTranslationStatus: str
    answer: list[dict]
    insufficientEvidence: bool
    retrievalMethod: str
    modelName: str