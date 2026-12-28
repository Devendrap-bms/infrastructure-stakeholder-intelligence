"""DOCX text extraction using python-docx.

Free/open-source library for DOCX text extraction.
Produces UTF-8 text with paragraph structure preservation.
"""

from typing import Dict, List, Any, Optional
import io


# Maximum chunk size in bytes (30KB for Telugu/Kannada safety)
MAX_CHUNK_BYTE_SIZE = 30 * 1024


def get_utf8_byte_length(text: str) -> int:
    """Calculate UTF-8 byte length of text."""
    return len(text.encode('utf-8'))


def chunk_text(text: str, max_bytes: int = MAX_CHUNK_BYTE_SIZE) -> List[str]:
    """Split text into chunks respecting max byte size.

    Returns list of text chunks.
    """
    chunks = []
    if not text:
        return chunks

    text_bytes = text.encode('utf-8')
    byte_pos = 0

    while byte_pos < len(text_bytes):
        end_byte = min(byte_pos + max_bytes, len(text_bytes))

        # Don't break in the middle of a multi-byte character
        while end_byte > byte_pos:
            try:
                test_text = text_bytes[byte_pos:end_byte].decode('utf-8', errors='strict')
                break
            except UnicodeDecodeError:
                end_byte -= 1
                if end_byte <= byte_pos:
                    end_byte = byte_pos + 1

        if end_byte > byte_pos:
            chunk_text = text_bytes[byte_pos:end_byte].decode('utf-8')
            chunks.append(chunk_text)

        byte_pos = end_byte

    return chunks


def extract_docx_text(file_content: bytes, file_info: str = "unknown") -> Dict[str, Any]:
    """Extract text from DOCX file content.

    Args:
        file_content: Raw DOCX file bytes
        file_info: Optional filename for metadata

    Returns:
        Dictionary with:
        - full_text: Complete extracted text
        - chunks: List of {text, chunk_index} dictionaries
        - metadata: {title, extraction_method}
        - extraction_method: "docx_parse"
    """
    try:
        from docx import Document
    except ImportError:
        raise ImportError(
            "python-docx is not installed. Install with: pip install python-docx"
        )

    result = {
        "full_text": "",
        "chunks": [],
        "metadata": {
            "title": None,
            "author": None,
        },
        "extraction_method": "docx_parse",
        "extraction_error": None,
    }

    try:
        doc = Document(io.BytesIO(file_content))

        # Try to get metadata from document properties
        core_props = doc.core_properties
        if core_props:
            result["metadata"]["title"] = core_props.title
            result["metadata"]["author"] = core_props.author

        # Extract text from all paragraphs
        full_text = []
        for paragraph in doc.paragraphs:
            text = paragraph.text.strip()
            if text:
                full_text.append(text)

        # Also extract from tables
        for table in doc.tables:
            for row in table.rows:
                for cell in row.cells:
                    text = cell.text.strip()
                    if text:
                        full_text.append(text)

        result["full_text"] = "\n\n".join(full_text)

        # Create chunks from the extracted text
        page_chunk_map = {}  # Track which paragraphs belong to which chunk
        paragraphs = []
        for p in doc.paragraphs:
            if p.text.strip():
                paragraphs.append(p.text.strip())
        for table in doc.tables:
            for row in table.rows:
                for cell in row.cells:
                    if cell.text.strip():
                        paragraphs.append(cell.text.strip())

        current_chunk_text = []
        current_chunk_size = 0
        chunk_index = 0

        for para_text in paragraphs:
            if not para_text.strip():
                continue

            para_bytes = get_utf8_byte_length(para_text)

            # If adding this paragraph would exceed chunk size, start a new chunk
            if current_chunk_size + para_bytes > MAX_CHUNK_BYTE_SIZE and current_chunk_text:
                chunk_num = len([c for c in result["chunks"] if c.get("paragraph_range")]) + 1
                result["chunks"].append({
                    "text": "\n\n".join(current_chunk_text),
                    "chunk_index": chunk_index,
                    "source": file_info,
                    "paragraph_range": f"para_{chunk_index}_to_{chunk_index + len(current_chunk_text)}",
                })
                chunk_index += 1
                current_chunk_text = []
                current_chunk_size = 0

            current_chunk_text.append(para_text)
            current_chunk_size += para_bytes

        # Don't forget the last chunk
        if current_chunk_text:
            result["chunks"].append({
                "text": "\n\n".join(current_chunk_text),
                "chunk_index": chunk_index,
                "source": file_info,
            })

    except Exception as e:
        result["extraction_error"] = str(e)
        raise RuntimeError(f"DOCX extraction failed: {e}")

    return result


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:
        with open(sys.argv[1], 'rb') as f:
            content = f.read()
        result = extract_docx_text(content, sys.argv[1])
        print(f"Title: {result['metadata']['title']}")
        print(f"Total chunks: {len(result['chunks'])}")
        if result['chunks']:
            print(f"First chunk: {result['chunks'][0]['text'][:200]}...")