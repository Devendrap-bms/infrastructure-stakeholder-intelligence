"""Application-specific ML taxonomy and unified annotation schema (Part 4 & Part 7)."""

from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field

# 12-class infrastructure concern taxonomy (Part 4, Task 3)
CONCERN_CATEGORIES: tuple[str, ...] = (
    "DRAINAGE_AND_FLOODING",
    "ROADS_AND_TRANSPORTATION",
    "WATER_SUPPLY",
    "ELECTRICITY_AND_UTILITIES",
    "ENVIRONMENTAL_POLLUTION",
    "LAND_ACQUISITION",
    "REHABILITATION_AND_RESETTLEMENT",
    "PUBLIC_HEALTH_AND_SAFETY",
    "CONSTRUCTION_QUALITY",
    "PROJECT_DELAYS",
    "NOISE_AND_DUST_POLLUTION",
    "OTHER_UNCLASSIFIED",
)

# 5-class broad category contract used by Convex schema & existing endpoints
BROAD_CATEGORIES: tuple[str, ...] = (
    "environmental",
    "social",
    "technical",
    "financial",
    "legal",
    "unclassified",
)

# Deterministic mapping from 12-class concern taxonomy to 5-class broad category
CONCERN_TO_BROAD_CATEGORY: dict[str, str] = {
    "DRAINAGE_AND_FLOODING": "environmental",
    "ROADS_AND_TRANSPORTATION": "technical",
    "WATER_SUPPLY": "technical",
    "ELECTRICITY_AND_UTILITIES": "technical",
    "ENVIRONMENTAL_POLLUTION": "environmental",
    "LAND_ACQUISITION": "legal",
    "REHABILITATION_AND_RESETTLEMENT": "social",
    "PUBLIC_HEALTH_AND_SAFETY": "social",
    "CONSTRUCTION_QUALITY": "technical",
    "PROJECT_DELAYS": "financial",
    "NOISE_AND_DUST_POLLUTION": "environmental",
    "OTHER_UNCLASSIFIED": "unclassified",
}

# Urgency classification labels (Part 4, Task 5)
URGENCY_LEVELS: tuple[str, ...] = (
    "CRITICAL",
    "HIGH",
    "MEDIUM",
    "LOW",
    "UNKNOWN",
)

SUPPORTED_LANGUAGES: tuple[str, ...] = (
    "en",
    "te",
    "te-Latn",
    "kn",
    "kn-Latn",
)

SUPPORTED_SCRIPTS: tuple[str, ...] = (
    "Latin",
    "Telugu",
    "Kannada",
)


class UnifiedAnnotationRecord(BaseModel):
    """Unified annotation schema (Part 7.1).

    Separates original public labels, mapped labels, model-generated labels,
    and human-verified labels so unverified external/mapped data is never
    treated as human-verified ground truth.
    """

    id: str
    original_text: str
    normalized_text: str
    language: str
    script: str
    infrastructure_category: list[str] = Field(default_factory=list)
    broad_category: Optional[str] = None
    concern_description: Optional[str] = None
    urgency: str = "UNKNOWN"
    location: Optional[str] = None
    mentioned_impact: Optional[str] = None
    evidence_spans: list[str] = Field(default_factory=list)
    annotator_id: Optional[str] = None
    annotation_status: Literal["unannotated", "mapped_external", "model_predicted", "human_annotated"] = "unannotated"
    verification_status: Literal["unverified", "verified", "rejected"] = "unverified"
    source_dataset: str
    source_record_id: str
    original_public_label: Optional[str] = None
