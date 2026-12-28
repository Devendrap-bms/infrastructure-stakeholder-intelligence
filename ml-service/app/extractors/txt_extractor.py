"""Plain text extraction.

Simple text file extraction with UTF-8 support.
Produces chunks respecting the 30KB byte limit for multilingual support.
"""

from typing import Dict, List, Any, Optional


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


def extract_txt_text(file_content: bytes, file_info: str = "unknown") -> Dict[str, Any]:
    """Extract text from TXT file content.

    Args:
        file_content: Raw TXT file bytes
        file_info: Optional filename for metadata

    Returns:
        Dictionary with:
        - full_text: Complete extracted text
        - chunks: List of {text, chunk_index} dictionaries
        - metadata: {encoding, extraction_method}
        - extraction_method: "txt_parse"
    """
    result = {
        "full_text": "",
        "chunks": [],
        "metadata": {
            "encoding": "utf-8",
        },
        "extraction_method": "txt_parse",
        "extraction_error": None,
    }

    try:
        # Try UTF-8 first, then fall back to latin-1 (which accepts any byte)
        try:
            text = file_content.decode('utf-8')
        except UnicodeDecodeError:
            text = file_content.decode('utf-8', errors='replace')
            result["metadata"]["encoding"] = "utf-8-damaged"

        result["full_text"] = text

        # Create chunks from the extracted text
        chunks_text = chunk_text(text)
        for i, chunk in enumerate(chunks_text):
            result["chunks"].append({
                "text": chunk,
                "chunk_index": i,
                "source": file_info,
            })

    except Exception as e:
        result["extraction_error"] = str(e)
        raise RuntimeError(f"TXT extraction failed: {e}")

    return result


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:
        with open(sys.argv[1], 'rb') as f:
            content = f.read()
        result = extract_txt_text(content, sys.argv[1])
        print(f"Encoding: {result['metadata']['encoding']}")
        print(f"Total chunks: {len(result['chunks'])}")
        if result['chunks']:
            print(f"First chunk: {result['chunks'][0]['text'][:200]}...")