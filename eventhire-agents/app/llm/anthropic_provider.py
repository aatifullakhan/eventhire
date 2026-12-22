from __future__ import annotations

import httpx

from app.llm.base_http_provider import build_prompt, extract_json, post_with_retries
from app.llm.provider import LLMResult

API_URL = "https://api.anthropic.com/v1/messages"


class AnthropicProvider:
    name = "anthropic"

    def __init__(self, api_key: str, model: str = "claude-sonnet-4-5", timeout_seconds: float = 30.0) -> None:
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
            headers={
                "x-api-key": self._api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json_body={
                "model": self.model,
                "max_tokens": 1024,
                "system": system_prompt,
                "messages": [{"role": "user", "content": user_content}],
            },
        )
        body = resp.json()
        raw_text = "".join(block.get("text", "") for block in body.get("content", []) if block.get("type") == "text")
        usage = body.get("usage", {})
        return LLMResult(
            data=extract_json(raw_text),
            raw_text=raw_text,
            model=self.model,
            prompt_tokens=usage.get("input_tokens", 0),
            completion_tokens=usage.get("output_tokens", 0),
            usage=usage,
        )
