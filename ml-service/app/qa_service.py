"""Project-Aware RAG and Generative Q&A Service.

Combines:
1. Multilingual question translation (NLLB-200 + Aksharantar/phonetic normalization)
2. Follow-up context resolution using conversation history
3. Semantic retrieval (SentenceTransformer paraphrase-multilingual-MiniLM-L12-v2)
4. Grounded answer generation (Qwen/Qwen2.5-0.5B-Instruct, free self-hosted)
5. Multilingual response translation back to the citizen's interaction language
"""

from __future__ import annotations

import logging
import re
from typing import Any, Optional

import torch

from app.similarity import compute_similarity, load_similarity_model
from app.translator import translate_text

logger = logging.getLogger(__name__)

QA_MODEL_NAME = "Qwen/Qwen2.5-0.5B-Instruct"

_QA_MODEL: Any = None
_QA_TOKENIZER: Any = None
_QA_DEVICE: str = "cpu"
_QA_READY: bool = False

_FOLLOWUP_MARKERS = re.compile(
    r"\b(it|its|they|them|their|those|these|that|this|such|more|detail|details|"
    r"measure|measures|reduce|mitigate|mitigation|solution|why|how|what about)\b",
    re.IGNORECASE,
)

_HISTORY_INTENT = re.compile(
    r"\b(history|historical|past|previous|similar|other project|precedent|before|analog)\b",
    re.IGNORECASE,
)


def is_qa_model_ready() -> bool:
    """Return True if the generative Q&A model is loaded."""
    return _QA_READY and _QA_MODEL is not None and _QA_TOKENIZER is not None


def load_qa_model(
    model_name: str = QA_MODEL_NAME,
    device: Optional[str] = None,
    local_files_only: bool = False,
) -> bool:
    """Load the free self-hostable Qwen2.5-0.5B-Instruct model."""
    global _QA_MODEL, _QA_TOKENIZER, _QA_DEVICE, _QA_READY
    if is_qa_model_ready():
        return True
    try:
        from transformers import AutoModelForCausalLM, AutoTokenizer

        target_device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        tokenizer = AutoTokenizer.from_pretrained(model_name, local_files_only=local_files_only)
        dtype = torch.float16 if target_device == "cuda" else torch.float32
        model = AutoModelForCausalLM.from_pretrained(
            model_name,
            dtype=dtype,
            local_files_only=local_files_only,
        )
        model.to(target_device)
        model.eval()

        _QA_TOKENIZER = tokenizer
        _QA_MODEL = model
        _QA_DEVICE = target_device
        _QA_READY = True
        logger.info("Loaded Q&A generative model %s on %s (%s)", model_name, target_device, dtype)
        return True
    except Exception as exc:
        logger.warning("Could not load Q&A generative model %s: %s", model_name, exc)
        _QA_READY = False
        return False


def _build_retrieval_query(
    english_question: str,
    conversation_history: list[dict[str, Any]],
) -> str:
    """Augment follow-up questions with prior turn context for better retrieval."""
    if not conversation_history:
        return english_question
    words = english_question.split()
    if len(words) <= 8 or _FOLLOWUP_MARKERS.search(english_question):
        last_turn = conversation_history[-1]
        prev_q = str(last_turn.get("questionEn") or last_turn.get("question") or "").strip()
        prev_a = str(last_turn.get("answerSummary") or "").strip()
        context_hint = f"{prev_q} {prev_a[:180]}".strip()
        if context_hint:
            return f"{english_question} (Context: {context_hint})"
    return english_question


def _rank_candidates(
    query: str,
    items: list[dict[str, Any]],
    text_key: str,
    top_k: int,
    min_score: float,
) -> list[tuple[dict[str, Any], float]]:
    if not items:
        return []
    candidates = [str(it.get(text_key, ""))[:1000] for it in items]
    sim = compute_similarity(query_text=query[:1000], candidates=candidates)
    ranked: list[tuple[dict[str, Any], float]] = []
    for match in sim.get("matches", []):
        idx = match["index"]
        score = float(match["score"])
        if score >= min_score:
            ranked.append((items[idx], score))
        if len(ranked) >= top_k:
            break
    return ranked


def _format_project_context(project: dict[str, Any]) -> str:
    lines: list[str] = []
    if project.get("name"):
        lines.append(f"Project Name: {project['name']}")
    if project.get("description"):
        lines.append(f"Description: {project['description']}")
    if project.get("objectives"):
        lines.append(f"Objectives: {project['objectives']}")
    if project.get("expectedBenefits"):
        lines.append(f"Expected Benefits: {project['expectedBenefits']}")
    if project.get("location"):
        lines.append(f"Location: {project['location']}")
    if project.get("affectedCommunities"):
        lines.append(f"Affected Communities: {project['affectedCommunities']}")
    if project.get("departmentName"):
        lines.append(f"Responsible Department: {project['departmentName']}")
    if project.get("startDate") or project.get("expectedEndDate"):
        lines.append(
            f"Timeline: Planned start {project.get('startDate') or 'not published'}, "
            f"Expected completion {project.get('expectedEndDate') or 'not published'}."
        )
    if project.get("showBudgetPublicly") and project.get("estimatedBudget") is not None:
        lines.append(f"Estimated Budget: Rs. {project['estimatedBudget']:,}")
    else:
        lines.append("Estimated Budget: Not published publicly.")
    return "\n".join(lines)


def _generate_grounded_answer(
    english_question: str,
    project_context: str,
    ranked_docs: list[tuple[dict[str, Any], float]],
    ranked_kg: list[tuple[dict[str, Any], float]],
    ranked_history: list[tuple[dict[str, Any], float]],
    conversation_history: list[dict[str, Any]],
) -> str:
    """Generate a grounded natural-language answer using Qwen2.5-0.5B-Instruct."""
    if not is_qa_model_ready():
        if not load_qa_model():
            raise RuntimeError("Generative Q&A model is not available")

    context_blocks = [f"### Project Overview\n{project_context}"]

    if ranked_docs:
        doc_lines = []
        for idx, (doc, _score) in enumerate(ranked_docs, 1):
            title = doc.get("title") or f"Document {idx}"
            passage = str(doc.get("passage", ""))[:700]
            doc_lines.append(f"[Document: {title}]\n{passage}")
        context_blocks.append("### Approved Public Document Passages\n" + "\n\n".join(doc_lines))

    if ranked_kg:
        kg_lines = [f"- {kg.get('title', 'Fact')}: {kg.get('passage', '')}" for kg, _ in ranked_kg]
        context_blocks.append("### Project Knowledge Graph Relationships\n" + "\n".join(kg_lines))

    if ranked_history:
        hist_lines = []
        for h, _ in ranked_history:
            hist_lines.append(f"- [Historical Case: {h.get('title', 'Past project')}] {str(h.get('passage', ''))[:400]}")
        context_blocks.append(
            "### Historical Infrastructure Examples (From OTHER past projects, NOT this project)\n"
            + "\n".join(hist_lines)
        )

    system_prompt = (
        "You are a helpful, transparent public-information assistant for an infrastructure project. "
        "Answer the citizen's question using ONLY the provided Project Overview, Approved Public Document Passages, "
        "Project Knowledge Graph Relationships, and Historical Infrastructure Examples.\n"
        "Strict rules:\n"
        "1. Do NOT invent or guess any facts, numbers, dates, budgets, or locations not in the context.\n"
        "2. If the provided context does not contain enough information to answer, clearly say that the information "
        "is not available in the published project documents.\n"
        "3. Cite document titles (e.g. 'According to <Document Title>...') when using document passages.\n"
        "4. If you mention historical examples, explicitly state they are from other past projects and do NOT mean "
        "the same will happen in this project.\n"
        "5. Write clearly and concisely for ordinary citizens."
    )

    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for turn in conversation_history[-3:]:
        pq = str(turn.get("questionEn") or turn.get("question") or "").strip()
        pa = str(turn.get("answerSummary") or "").strip()
        if pq and pa:
            messages.append({"role": "user", "content": pq})
            messages.append({"role": "assistant", "content": pa[:500]})

    user_prompt = (
        f"Context:\n{chr(10).join(context_blocks)}\n\n"
        f"Citizen Question: {english_question}\n\n"
        f"Provide a clear, grounded answer:"
    )
    messages.append({"role": "user", "content": user_prompt})

    prompt_text = _QA_TOKENIZER.apply_chat_template(
        messages,
        tokenize=False,
        add_generation_prompt=True,
    )
    inputs = _QA_TOKENIZER(prompt_text, return_tensors="pt", truncation=True, max_length=2048)
    inputs = {k: v.to(_QA_DEVICE) for k, v in inputs.items()}

    with torch.no_grad():
        output_ids = _QA_MODEL.generate(
            **inputs,
            max_new_tokens=280,
            do_sample=False,
            repetition_penalty=1.1,
            pad_token_id=_QA_TOKENIZER.eos_token_id,
        )
    new_tokens = output_ids[0][inputs["input_ids"].shape[1]:]
    answer_text = _QA_TOKENIZER.decode(new_tokens, skip_special_tokens=True).strip()
    return answer_text


def answer_project_question(payload: dict[str, Any]) -> dict[str, Any]:
    """Run the full multilingual RAG + Generative Q&A pipeline."""
    load_similarity_model(local_files_only=True)

    raw_question = str(payload.get("question", "")).strip()
    language = str(payload.get("language", "en"))
    project = payload.get("project") or {}
    documents = payload.get("documents") or []
    kg_items = payload.get("knowledgeGraph") or []
    hist_items = payload.get("historicalEvidence") or []
    conv_history = payload.get("conversationHistory") or []

    # 1. Translate question to English if needed
    q_translation_status = "not_needed"
    english_question = raw_question
    if language != "en":
        tr = translate_text(raw_question, source_language=language, target_language="en")
        q_translation_status = tr["status"]
        if tr["status"] in ("completed", "low_confidence") and tr["translatedText"]:
            english_question = tr["translatedText"]

    # 2. Build retrieval query (with follow-up resolution)
    retrieval_query = _build_retrieval_query(english_question, conv_history)

    # 3. Semantic retrieval across approved project documents, KG, and historical analogs
    ranked_docs = _rank_candidates(retrieval_query, documents, "passage", top_k=4, min_score=0.14)
    ranked_kg = _rank_candidates(retrieval_query, kg_items, "passage", top_k=3, min_score=0.16)

    wants_history = bool(_HISTORY_INTENT.search(retrieval_query)) or (len(ranked_docs) == 0)
    ranked_history = (
        _rank_candidates(retrieval_query, hist_items, "passage", top_k=2, min_score=0.18)
        if wants_history
        else []
    )

    project_context = _format_project_context(project)
    has_project_meta = bool(project.get("name") or project.get("description"))

    # Check if we have any relevant evidence at all
    if not ranked_docs and not ranked_kg and not ranked_history and not has_project_meta:
        unavailable_en = (
            "I could not find verified information in the published project documents "
            "to answer this question. Please check with the responsible department."
        )
        final_text = unavailable_en
        if language != "en":
            tr_out = translate_text(unavailable_en, source_language="en", target_language=language)
            if tr_out["status"] in ("completed", "low_confidence") and tr_out["translatedText"]:
                final_text = tr_out["translatedText"]
        return {
            "question": raw_question,
            "englishQuestion": english_question,
            "language": language,
            "questionTranslationStatus": q_translation_status,
            "answer": [{"text": final_text, "classification": "unsupported", "sources": []}],
            "insufficientEvidence": True,
            "retrievalMethod": "multilingual_embedding" if compute_similarity("test", ["test"])["method"] == "multilingual_embedding" else "lexical_fallback",
            "modelName": QA_MODEL_NAME,
        }

    # 4. Generate grounded natural-language answer in English
    generated_en = _generate_grounded_answer(
        english_question=english_question,
        project_context=project_context,
        ranked_docs=ranked_docs,
        ranked_kg=ranked_kg,
        ranked_history=ranked_history,
        conversation_history=conv_history,
    )

    # 5. Translate answer into citizen's language if non-English
    final_answer_text = generated_en
    if language != "en" and generated_en:
        tr_ans = translate_text(generated_en, source_language="en", target_language=language)
        if tr_ans["status"] in ("completed", "low_confidence") and tr_ans["translatedText"]:
            final_answer_text = tr_ans["translatedText"]

    # 6. Build provenance sources
    doc_sources = [
        {
            "type": "document",
            "id": str(d.get("id", "")),
            "projectId": str(project.get("id", "")),
            "title": str(d.get("title", "Public document")),
            "passage": str(d.get("passage", ""))[:400],
            "provenance": "DOCUMENTED",
            "verificationStatus": str(d.get("verificationStatus", "unverified")),
            "isHistorical": False,
        }
        for d, _ in ranked_docs
    ]
    if not doc_sources and has_project_meta:
        doc_sources.append(
            {
                "type": "project",
                "id": str(project.get("id", "")),
                "projectId": str(project.get("id", "")),
                "title": str(project.get("name", "Project overview")),
                "passage": project_context[:400],
                "provenance": "DOCUMENTED",
                "verificationStatus": "unverified",
                "isHistorical": False,
            }
        )

    kg_sources = [
        {
            "type": "entity",
            "id": str(k.get("id", "")),
            "projectId": str(project.get("id", "")),
            "title": str(k.get("title", "Knowledge Graph")),
            "passage": str(k.get("passage", ""))[:300],
            "provenance": "PATTERN_INFERRED",
            "verificationStatus": "unverified",
            "isHistorical": False,
        }
        for k, _ in ranked_kg
    ]

    hist_sources = [
        {
            "type": "historical_evidence",
            "id": str(h.get("id", "")),
            "title": str(h.get("title", "Historical example")),
            "passage": str(h.get("passage", ""))[:400],
            "provenance": "HISTORICAL_ANALOG",
            "verificationStatus": "unverified",
            "isHistorical": True,
        }
        for h, _ in ranked_history
    ]

    lower_en = generated_en.lower()
    is_unavailable = any(
        phrase in lower_en
        for phrase in (
            "not available in the published",
            "does not contain",
            "no information",
            "no specific data",
            "no specific information",
            "not mentioned in the provided",
            "cannot find",
        )
    )

    segments: list[dict[str, Any]] = [
        {
            "text": final_answer_text,
            "classification": "unsupported" if is_unavailable else "documented_fact",
            "sources": doc_sources + kg_sources,
        }
    ]

    if hist_sources:
        hist_note_en = (
            "Related historical examples from other past infrastructure projects "
            "(these are analogies only and do not mean the same will happen here): "
            + "; ".join(f"{h['title']}" for h in hist_sources)
        )
        hist_note = hist_note_en
        if language != "en":
            tr_h = translate_text(hist_note_en, source_language="en", target_language=language)
            if tr_h["status"] in ("completed", "low_confidence") and tr_h["translatedText"]:
                hist_note = tr_h["translatedText"]
        segments.append(
            {
                "text": hist_note,
                "classification": "historical_analogy",
                "sources": hist_sources,
            }
        )

    return {
        "question": raw_question,
        "englishQuestion": english_question,
        "language": language,
        "questionTranslationStatus": q_translation_status,
        "answer": segments,
        "insufficientEvidence": is_unavailable,
        "retrievalMethod": "multilingual_embedding",
        "modelName": QA_MODEL_NAME,
    }
