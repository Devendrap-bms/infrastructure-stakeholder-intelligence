"""Convex client for the ML service (Task 15.6C.2).

Provides `post_classification_results` for writing classification results
back to the Convex backend through the dedicated authenticated HTTP action:

    POST {CONVEX_SITE_URL}/ml_service/classification-results
    Authorization: Bearer <ML_SERVICE_API_KEY>

Environment variables:
    ML_SERVICE_API_KEY  - server-side API key shared with the Convex deployment
    CONVEX_SITE_URL     - Convex HTTP actions base URL (https://<deployment>.convex.site)

Only classification metadata is sent; no feedback text or API keys are logged.
"""

import os
import time
from typing import Any, Optional

import httpx

DEFAULT_TIMEOUT_SECONDS = 30.0
MAX_RETRIES = 2
RETRY_BACKOFF_SECONDS = 0.25


def get_config() -> dict[str, Optional[str]]:
    """Read ML-service write-back configuration from the environment."""
    return {
        "ML_SERVICE_API_KEY": os.environ.get("ML_SERVICE_API_KEY"),
        "CONVEX_SITE_URL": os.environ.get("CONVEX_SITE_URL"),
    }


def post_classification_results(
    feedback_id: str,
    category: str,
    confidence: float,
    method: str,
    is_model_ready: bool,
    entities: Optional[dict[str, list[str]]] = None,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
) -> dict[str, Any]:
    """Send classification results to the Convex write-back endpoint.

    Returns the parsed JSON response dict.

    Raises:
        RuntimeError: configuration missing, or the endpoint rejected the
            request (non-2xx status).
        httpx.RequestError: network failure after bounded retries.
    """
    if method not in {"keyword", "ml_model"}:
        raise ValueError("method must be 'keyword' or 'ml_model'")
    if not isinstance(is_model_ready, bool):
        raise ValueError("is_model_ready must be a boolean")

    config = get_config()
    api_key = config["ML_SERVICE_API_KEY"]
    site_url = config["CONVEX_SITE_URL"]

    missing = [k for k, v in config.items() if not v]
    if missing:
        raise RuntimeError(
            f"Missing required environment variables: {', '.join(missing)}"
        )

    url = f"{site_url.rstrip('/')}/ml_service/classification-results"

    payload: dict[str, Any] = {
        "feedbackId": feedback_id,
        "category": category,
        "confidence": confidence,
        "method": method,
        "isModelReady": is_model_ready,
    }
    if entities is not None:
        payload["entities"] = entities

    headers = {"Authorization": f"Bearer {api_key}"}

    with httpx.Client(timeout=timeout) as client:
        for attempt in range(MAX_RETRIES + 1):
            try:
                response = client.post(url, json=payload, headers=headers)
            except httpx.RequestError:
                if attempt == MAX_RETRIES:
                    raise
                time.sleep(RETRY_BACKOFF_SECONDS * (2**attempt))
                continue

            status = response.status_code
            if status == 429 or status >= 500:
                if attempt < MAX_RETRIES:
                    time.sleep(RETRY_BACKOFF_SECONDS * (2**attempt))
                    continue
            if not 200 <= status < 300:
                # The endpoint upserts by feedbackId, so retrying transient failures is idempotent.
                raise RuntimeError(
                    f"Convex classification write-back failed: HTTP {status}"
                )
            return response.json()

    raise RuntimeError("Convex classification write-back exhausted retries")
