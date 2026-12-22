from __future__ import annotations

import httpx

from app.llm.base_http_provider import build_prompt, extract_json, post_with_retries
from app.llm.provider import LLMResult


class GeminiProvider:
    name = "gemini"

    def __init__(self, api_key: str, model: str = "gemini-2.0-flash", timeout_seconds: float = 30.0) -> None:
        self.model = model
        self._api_key = api_key
        self._client = httpx.AsyncClient(timeout=timeout_seconds)

    async def complete_json(
        self,
        *,
        system_prompt: str,
        task_prompt: str,
        json_schema_hint: str,
        untrusted_context: str | None = None,
    ) -> LLMResult:
        user_content = build_prompt(task_prompt, json_schema_hint, untrusted_context)
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
            f"?key={self._api_key}"
        )
        resp = await post_with_retries(
            self._client,
            url,
            headers={"content-type": "application/json"},
            json_body={
                "system_instruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_content}]}],
                "generationConfig": {"responseMimeType": "application/json"},
            },
        )
        body = resp.json()
        raw_text = body["candidates"][0]["content"]["parts"][0]["text"]
        usage_meta = body.get("usageMetadata", {})
        return LLMResult(
            data=extract_json(raw_text),
            raw_text=raw_text,
            model=self.model,
            prompt_tokens=usage_meta.get("promptTokenCount", 0),
            completion_tokens=usage_meta.get("candidatesTokenCount", 0),
            usage=usage_meta,
        )
