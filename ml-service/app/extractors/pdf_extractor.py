"""PDF text extraction using pypdf.

Free/open-source library for PDF text extraction.
Produces UTF-8 text with page numbers for chunking.
"""

from typing import Dict, List, Any, Optional
import io


# Maximum chunk size in bytes (30KB for Telugu/Kannada safety)
MAX_CHUNK_BYTE_SIZE = 30 * 1024


def get_utf8_byte_length(text: str) -> int:
    """Calculate UTF-8 byte length of text."""
    return len(text.encode('utf-8'))


def chunk_text(text: str, max_bytes: int = MAX_CHUNK_BYTE_SIZE) -> List[Dict[str, Any]]:
    """Split text into chunks respecting max byte size.

    Returns list of {text, start_pos, end_pos} dictionaries.
    """
    chunks = []
    if not text:
        return chunks

    # For safety with multilingual text (Telugu/Kannada can be 3 bytes/char)
    # we chunk by bytes, then convert back to characters
    text_bytes = text.encode('utf-8')
    byte_pos = 0
    char_pos = 0

    while byte_pos < len(text_bytes):
        # Find the next chunk boundary (max 30KB)
        end_byte = min(byte_pos + max_bytes, len(text_bytes))

        # Don't break in the middle of a multi-byte character
        # Walk backwards to find a safe boundary
        while end_byte > byte_pos:
            try:
                # Decode up to end_byte and check if it ends cleanly
                test_text = text_bytes[byte_pos:end_byte].decode('utf-8', errors='strict')
                # Found a valid boundary
                break
            except UnicodeDecodeError:
                end_byte -= 1
                if end_byte <= byte_pos:
                    end_byte = byte_pos + 1

        # Decode this chunk
        if end_byte > byte_pos:
            chunk_text = text_bytes[byte_pos:end_byte].decode('utf-8')
            chunks.append(chunk_text)

        byte_pos = end_byte

    return chunks


def extract_pdf_text(file_content: bytes, file_info: str = "unknown") -> Dict[str, Any]:
    """Extract text from PDF file content.

    Args:
        file_content: Raw PDF file bytes
        file_info: Optional filename for metadata

    Returns:
        Dictionary with:
        - full_text: Complete extracted text
        - chunks: List of {text, page, chunk_index} dictionaries
        - metadata: {pages, title, author, extraction_method}
        - extraction_method: "pdf_extract"
    """
    try:
        from pypdf import PdfReader
    except ImportError as e:
        raise ImportError(
            "pypdf is not installed. Install with: pip install pypdf"
        ) from e

    result = {
        "full_text": "",
        "chunks": [],
        "metadata": {
            "pages": 0,
            "title": None,
            "author": None,
        },
        "extraction_method": "pdf_extract",
        "extraction_error": None,
    }

    try:
        pdf_reader = PdfReader(io.BytesIO(file_content))

        # Try to get metadata
        if hasattr(pdf_reader, 'metadata') and pdf_reader.metadata:
            metadata = pdf_reader.metadata
            result["metadata"]["title"] = metadata.get('/Title', None) if metadata else None
            result["metadata"]["author"] = metadata.get('/Author', None) if metadata else None

        result["metadata"]["pages"] = len(pdf_reader.pages)

        full_text = []
        chunks = []
        chunk_index = 0

        for page_num, page in enumerate(pdf_reader.pages):
            try:
                text = page.extract_text() or ""

                # Clean up text
                text = text.strip()
                if not text:
                    continue

                full_text.append(text)

                # Create chunk if text is large enough
                if get_utf8_byte_length(text) > 1000:  # Only chunk substantial content
                    page_chunks = chunk_text(text)
                    for chunk_text_content in page_chunks:
                        chunks.append({
                            "text": chunk_text_content,
                            "page": page_num + 1,
                            "chunk_index": chunk_index,
                            "source": file_info,
                        })
                        chunk_index += 1
                else:
                    # Small text goes directly as a chunk
                    chunks.append({
                        "text": text,
                        "page": page_num + 1,
                        "chunk_index": chunk_index,
                        "source": file_info,
                    })
                    chunk_index += 1

            except Exception as page_error:
                # Log page-level error but continue with other pages
                print(f"Error extracting page {page_num + 1}: {page_error}")
                continue

        result["full_text"] = "\n\n".join(full_text)
        result["chunks"] = chunks

    except Exception as e:
        result["extraction_error"] = str(e)
        raise RuntimeError(f"PDF extraction failed: {e}")

    return result


if __name__ == "__main__":
    # Test with a sample file
    import sys
    if len(sys.argv) > 1:
        with open(sys.argv[1], 'rb') as f:
            content = f.read()
        result = extract_pdf_text(content, sys.argv[1])
        print(f"Extracted {result['metadata']['pages']} pages")
        print(f"Total chunks: {len(result['chunks'])}")
        if result['chunks']:
            print(f"First chunk: {result['chunks'][0]['text'][:200]}...")