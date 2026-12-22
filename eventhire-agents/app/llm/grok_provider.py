"""xAI's Grok models, via their OpenAI-compatible chat-completions endpoint.

Same request/response shape as OpenAI's API (same `messages`,
`response_format: {"type": "json_object"}`, same `choices[0].message.content`
+ `usage` shape) -- just a different base URL and key -- so this is almost
identical to OpenAIProvider rather than a true separate implementation.
Kept as its own class (not a OpenAIProvider subclass with a swapped URL) so
each provider file stays self-contained and easy to delete/replace on its
own, matching the other providers in this package.
"""

from __future__ import annotations

import httpx

from app.llm.base_http_provider import build_prompt, extract_json, post_with_retries
from app.llm.provider import LLMResult

API_URL = "https://api.x.ai/v1/chat/completions"


class GrokProvider:
    name = "grok"

    def __init__(self, api_key: str, model: str = "grok-4-fast", timeout_seconds: float = 30.0) -> None:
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
