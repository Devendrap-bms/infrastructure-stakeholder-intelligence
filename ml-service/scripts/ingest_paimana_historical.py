#!/usr/bin/env python3
"""
Ingest PAIMANA Karnataka project records into Convex historical_evidence table.

This script:
1. Loads the extracted PAIMANA records from karnataka_projects.jsonl
2. Sends them via Convex mutation (requires CONVEX_ADMIN_KEY)
3. Handles duplicate prevention (server-side)
4. Reports results

USAGE:
    Set environment variables and run:

    CONVEX_URL=https://standing-camel-294.convex.cloud \
    CONVEX_ADMIN_KEY=<your-admin-key> \
    python scripts/ingest_paimana_historical.py

    Get CONVEX_ADMIN_KEY from:
    https://dashboard.convex.dev/t/devendra-p/infrastructure-stakeholder-intelligence/standing-camel-294
    (Settings → Deploy keys → Create new key)
"""

import json
import os
import sys
from pathlib import Path

# Add project root to path
project_root = Path(__file__).parent.parent.parent
sys.path.insert(0, str(project_root))

from convex import ConvexClient


def load_paimana_records(jsonl_path: Path) -> list[dict]:
    """Load PAIMANA records from JSONL file."""
    records = []
    with open(jsonl_path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if line:
                records.append(json.loads(line))
    return records


def main():
    # Configuration - requires Convex admin credentials
    convex_url = os.environ.get("CONVEX_URL")
    convex_admin_key = os.environ.get("CONVEX_ADMIN_KEY")

    if not convex_url:
        print("Error: CONVEX_URL environment variable required")
        print("Example: CONVEX_URL=https://standing-camel-294.convex.cloud")
        sys.exit(1)

    if not convex_admin_key:
        print("Error: CONVEX_ADMIN_KEY environment variable required")
        print("")
        print("To get CONVEX_ADMIN_KEY:")
        print("1. Go to your Convex dashboard:")
        print("   https://dashboard.convex.dev/t/devendra-p/infrastructure-stakeholder-intelligence/standing-camel-294")
        print("")
        print("2. Navigate to: Settings → Deploy keys")
        print("")
        print("3. Click: 'Create new deploy key'")
        print("")
        print("4. Set permissions to 'Full access' (or 'Write' for just mutations)")
        print("")
        print("5. Copy the generated key and export it:")
        print("   export CONVEX_ADMIN_KEY=<your-key>")
        sys.exit(1)

    # Load records
    jsonl_path = Path("ml-service/data/external/paimana/processed/karnataka_projects.jsonl")
    if not jsonl_path.exists():
        print(f"Error: {jsonl_path} not found")
        sys.exit(1)

    records = load_paimana_records(jsonl_path)
    print(f"Loaded {len(records)} PAIMANA records from {jsonl_path}")

    # Connect to Convex with admin credentials
    client = ConvexClient(convex_url)
    client.set_auth(convex_admin_key)

    # Call the ingestion mutation
    print(f"\nCalling ingestPaimanaHistoricalEvidence mutation...")
    try:
        result = client.mutation("historicalEvidence:ingestPaimanaHistoricalEvidence", {
            "records": records
        })

        print("\n" + "=" * 60)
        print("INGESTION RESULTS")
        print("=" * 60)
        print(f"Created: {result['created']}")
        print(f"Skipped (duplicates): {result['skipped']}")
        print(f"Errors: {len(result['errors'])}")
        print(f"Evidence IDs: {len(result['evidenceIds'])}")

        if result['errors']:
            print("\nErrors:")
            for error in result['errors']:
                print(f"  - {error}")

        if result['evidenceIds']:
            print(f"\nFirst 5 evidence IDs: {result['evidenceIds'][:5]}")

        return result

    except Exception as e:
        print(f"Error calling mutation: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()