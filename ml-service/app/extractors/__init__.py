"""Document text extractors for PDF, DOCX, and TXT files."""

from .pdf_extractor import extract_pdf_text
from .docx_extractor import extract_docx_text
from .txt_extractor import extract_txt_text

__all__ = ["extract_pdf_text", "extract_docx_text", "extract_txt_text"]