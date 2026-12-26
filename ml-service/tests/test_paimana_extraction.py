"""Tests for PAIMANA extraction functions.

Tests:
- Ministry header detection
"""

import unittest
import sys
from pathlib import Path

# Add scripts directory to path to import from extract_paimana_karnataka_v8
scripts_path = Path(__file__).parent.parent / "scripts"
sys.path.insert(0, str(scripts_path.parent))

from scripts.extract_paimana_karnataka_v8 import is_ministry_header


class TestMinistryHeaderDetection(unittest.TestCase):
    """Tests for is_ministry_header function."""

    def test_ministry_of_power(self):
        """Ministry of Power should be detected as header."""
        self.assertTrue(is_ministry_header("Ministry of Power"))

    def test_ministry_of_railways(self):
        """Ministry of Railways should be detected as header."""
        self.assertTrue(is_ministry_header("Ministry of Railways"))

    def test_ministry_of_road_transport(self):
        """Ministry of Road Transport & Highways should be detected as header."""
        self.assertTrue(is_ministry_header("Ministry of Road Transport & Highways"))

    def test_department_of_higher_education(self):
        """Department of Higher Education should be detected as header."""
        self.assertTrue(is_ministry_header("Department of Higher Education"))

    def test_transmission_and_distribution_sector(self):
        """Transmission & Distribution sector header should be detected."""
        self.assertTrue(is_ministry_header("Transmission & Distribution"))

    def test_roads_and_highways_sector(self):
        """Roads & Highways sector header should be detected."""
        self.assertTrue(is_ministry_header("Roads & Highways"))

    def test_real_estate_sector(self):
        """Real Estate sector header should be detected."""
        self.assertTrue(is_ministry_header("Real Estate"))

    def test_urban_public_transport_sector(self):
        """Urban Public Transport sector header should be detected."""
        self.assertTrue(is_ministry_header("Urban Public Transport"))

    def test_waste_and_water_sector(self):
        """Waste & Water sector header should be detected."""
        self.assertTrue(is_ministry_header("Waste & Water"))

    def test_non_ministry_header(self):
        """Project name should not be detected as ministry header."""
        self.assertFalse(is_ministry_header("KOPPAL GADAG TRANSMISSION LIMITED"))

    def test_state_name_not_header(self):
        """State names should not be detected as ministry headers."""
        self.assertFalse(is_ministry_header("Karnataka"))
        self.assertFalse(is_ministry_header("Andhra Pradesh"))


if __name__ == "__main__":
    unittest.main()