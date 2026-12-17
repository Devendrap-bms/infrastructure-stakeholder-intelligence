#!/usr/bin/env python3
"""Update model_service.py with expanded multilingual keywords and entity extraction."""

import re

def update_model_service():
    with open('app/model_service.py', 'r', encoding='utf-8') as f:
        content = f.read()

    # 1. Update Telugu environmental keywords
    new_te_env = '''# Telugu native script keywords (తెలుగు)
# Environment: pollution, air/water quality, waste, flood, drainage, water, environment
ENVIRONMENTAL_KEYWORDS_TE = [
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
]'''

    # Find the Telugu keywords section
    te_pattern = r'# Telugu native script keywords \(తెలుగు\).*?ENVIRONMENTAL_KEYWORDS_TE = \[[^\]]+\]'
    content = re.sub(te_pattern, new_te_env, content, flags=re.DOTALL)

    # 2. Update Kannada environmental keywords
    new_kn_env = '''# Kannada native script keywords (ಕನ್ನಡ)
# Environment: pollution, air/water quality, waste, flood, drainage, water, environment
ENVIRONMENTAL_KEYWORDS_KN = [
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
]'''

    kn_pattern = r'# Kannada native script keywords \(ಕನ್ನಡ\).*?ENVIRONMENTAL_KEYWORDS_KN = \[[^\]]+\]'
    content = re.sub(kn_pattern, new_kn_env, content, flags=re.DOTALL)

    # 3. Update Romanized Telugu keywords
    new_te_latn = '''# Romanized Telugu keywords (transliterated to Latin script)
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
]'''

    te_latn_pattern = r'ENVIRONMENTAL_KEYWORDS_TE_LATN = \[[^\]]+\]'
    content = re.sub(te_latn_pattern, new_te_latn, content, flags=re.DOTALL)

    # 4. Update Romanized Kannada keywords
    new_kn_latn = '''# Romanized Kannada keywords (transliterated to Latin script)
ENVIRONMENTAL_KEYWORDS_KN_LATN = [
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
]'''

    kn_latn_pattern = r'ENVIRONMENTAL_KEYWORDS_KN_LATN = \[[^\]]+\]'
    content = re.sub(kn_latn_pattern, new_kn_latn, content, flags=re.DOTALL)

    with open('app/model_service.py', 'w', encoding='utf-8') as f:
        f.write(content)
    print('Successfully updated all keyword lists')

if __name__ == '__main__':
    update_model_service()