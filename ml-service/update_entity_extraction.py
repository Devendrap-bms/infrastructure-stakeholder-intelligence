#!/usr/bin/env python3
"""Update entity extraction in model_service.py with multilingual patterns."""

import re

def update_entity_extraction():
    with open('app/model_service.py', 'r', encoding='utf-8') as f:
        content = f.read()

    # New extract_entities function with multilingual patterns
    new_extract = '''def extract_entities(text: str, language: Optional[LanguageCode] = None) -> EntityExtraction:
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
        r'(?:in|at|near|between)\\s+([A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,2})',
        r'\\b(Bengaluru|Bangalore|Mysore|Hubli|Belagavi|Kolkata|Delhi|Mumbai|Hyderabad|Chennai|Ahmedabad)\\b',
        r'\\b(Ward\\s*\\d+|Zone\\s*\\d+|Sector\\s*\\d+)\\b',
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
        "power_transmission": r'\\b(transmission|substation|transformer|grid|electrif|power|line|tower|substation)',
        "road_highway": r'\\b(road|highway|street|avenue|drive|boulevard|NH-?\\d+|national\\s+highway|road\\s+construction)',
        "water_supply": r'\\b(water|pipeline|sewerage|drainage|irrigation|well|reservoir|water\\s+treatment|flood)',
        "railway": r'\\b(railway|rail|metro|station|track|railway\\s+station)',
        "healthcare": r'\\b(hospital|clinic|sanitarium|health|medical|hospital\\s+building)',
        "airport": r'\\b(airport|atf|aerodrome|runway)',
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
        "water_supply": ["ನೀರು", "ತೂಕ್ಕು", "ಸರಫರೆ", "ನೀರಿನ್ಯಾಜಕ", "ತಾರೆ"],
        "flood": ["ತುರೆಹುಿ", "ಮಲೆಮಳೆ", "ಕಲೆಮಳೆ"],
        "environmental": ["ಪರಿಸರ", "ವಾತಾವರಣ", "ಪರಿಸರ ಸಮಸ್ಯೆ"],
    }

    for tag, terms in kannada_infra.items():
        for term in terms:
            if term in text or term.lower() in text_lower:
                infrastructure_types.append(tag)

    # Date patterns
    date_patterns = [
        r'\\b(\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})\\b',
        r'\\b(January|February|March|April|May|June|July|August|September|October|November|December)\\s+\\d{1,2},?\\s+\\d{4}\\b',
        r'\\b(\\d{4})\\b',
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
    )'''

    # Find and replace the extract_entities function
    pattern = r'def extract_entities\\(text: str, language: Optional\\[LanguageCode\\] = None\\) -> EntityExtraction:.*?return EntityExtraction\\([^)]+\\)'
    content = re.sub(pattern, new_extract, content, flags=re.DOTALL)

    with open('app/model_service.py', 'w', encoding='utf-8') as f:
        f.write(content)
    print('Successfully updated entity extraction function')

if __name__ == '__main__':
    update_entity_extraction()