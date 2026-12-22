from __future__ import annotations

import httpx

from app.llm.base_http_provider import build_prompt, extract_json, post_with_retries
from app.llm.provider import LLMResult

API_URL = "https://api.openai.com/v1/chat/completions"


class OpenAIProvider:
    name = "openai"

    def __init__(self, api_key: str, model: str = "gpt-4o-mini", timeout_seconds: float = 30.0) -> None:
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
        resp = await post_with_retries(
            self._client,
            API_URL,
            headers={"Authorization": f"Bearer {self._api_key}", "content-type": "application/json"},
            json_body={
                "model": self.model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_content},
                ],
                "response_format": {"type": "json_object"},
            },
        )
        body = resp.json()
        raw_text = body["choices"][0]["message"]["content"]
        usage = body.get("usage", {})
        return LLMResult(
            data=extract_json(raw_text),
            raw_text=raw_text,
            model=self.model,
            prompt_tokens=usage.get("prompt_tokens", 0),
            completion_tokens=usage.get("completion_tokens", 0),
            usage=usage,
        )
