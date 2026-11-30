TASK 14.2 -- Synthetic PDF Document Extraction Verification
============================================================

PDF INSPECTION RESULTS
------------------------------------------------------------
Total pages: 2
Empty pages: 0
Total extracted characters: 4667

KEY PHRASE RESULTS:
  "Willow Stream": FOUND
  "Water pollution": NOT FOUND
  "Land acquisition": FOUND
  "Geotechnical investigation": FOUND
  "₹84 crore": NOT FOUND
  "Pending approvals": NOT FOUND

EXTRACTED TEXT SNIPPETS:
Page 1: 2688 chars - SYNTHETIC INFRASTRUCTURE PROJECT REPORT
FICTIONAL TEST DATA — NOT A REAL GOVERNMENT DOCUMENT
Project: North Valley Connector Road (NVCR-2040)
Location: Imaginary North Valley District
Issue date: 30 N...
Page 2: 1978 chars - T-01 — Ground conditions: A fictional reconnaissance note describes weathered soil and locally soft ground near
Chainage 9+100. No borehole logs, laboratory results or bearing-capacity calculations ar...

CHUNKING VERIFICATION:
------------------------------------------------------------
Total chunks: 1
Largest chunk: 4695 bytes UTF-8
Within 30 KiB limit (30720 bytes): YES
All chunks respect 10,000 char target: YES

Chunk details:
  Chunk 0: 4667 chars, 4695 bytes [30KB:OK, 10K:OK]

--- PHRASE VERIFICATION (Task 14.3) ---
Case-insensitive search of extracted text for target phrases:

1. "Willow Stream": FOUND in original PDF extracted text
   - Exact matching text found in Page 1 excerpt

2. "Water pollution": NOT FOUND in original PDF extracted text
   - No case-insensitive match in the 4,667 extracted characters
   - This is a source-content mismatch: the phrase is absent from the synthetic PDF

3. "Land acquisition": FOUND in original PDF extracted text
   - Exact matching text found in Page 2 excerpt

4. "Geotechnical investigation": FOUND in original PDF extracted text
   - Exact matching text found in Page 2 excerpt

5. "₹84 crore": NOT FOUND in original PDF extracted text
   - The rupee symbol ₹ does not appear in this synthetic PDF at all
   - (₹ appears in other project documents like PAIMANA, but not in this synthetic test document)
   - No "84 crore" or ₹84 pattern found in the 4,667 extracted characters
   - This is a source-content mismatch: the specific phrase and symbol combination is absent

6. "Pending approvals": NOT FOUND in original PDF extracted text
   - No case-insensitive match in the 4,667 extracted characters
   - This is a source-content mismatch: the phrase is absent from the synthetic PDF

Terminal display note: All text was saved with explicit UTF-8 encoding. The rupee symbol ₹ was not present in this PDF's extracted text, so no display encoding issue applies. Any terminal display issues with ₹ in other documents are separate from this synthetic PDF's content.

Extraction failures vs terminal display:
- All 3 "NOT FOUND" phrases (Water pollution, ₹84 crore, Pending approvals) are genuinely absent from the source PDF content
- No terminal-display issue is involved — the UTF-8 file was read correctly and the search was performed on the extracted text content
