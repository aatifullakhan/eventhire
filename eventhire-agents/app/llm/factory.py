"""Picks the configured LLM provider. Callers never import a concrete
provider class directly -- this is the one place that decides which one
is live, based on `LLM_PROVIDER` and whichever key is actually present."""

from __future__ import annotations

from functools import lru_cache

from app.config import get_settings
from app.llm.provider import LLMProvider

DEFAULT_MODELS = {
    "anthropic": "claude-sonnet-4-5",
    "openai": "gpt-4o-mini",
    "gemini": "gemini-2.0-flash",
    "grok": "grok-4-fast",
}


@lru_cache
def get_llm_provider() -> LLMProvider | None:
    settings = get_settings()
    if not settings.llm_enabled:
        return None

    model = settings.llm_model or DEFAULT_MODELS.get(settings.llm_provider, "")

    if settings.llm_provider == "anthropic" and settings.anthropic_api_key:
        from app.llm.anthropic_provider import AnthropicProvider

        return AnthropicProvider(settings.anthropic_api_key, model=model)

    if settings.llm_provider == "openai" and settings.openai_api_key:
        from app.llm.openai_provider import OpenAIProvider

        return OpenAIProvider(settings.openai_api_key, model=model)

    if settings.llm_provider == "gemini" and settings.gemini_api_key:
        from app.llm.gemini_provider import GeminiProvider

        return GeminiProvider(settings.gemini_api_key, model=model)

    if settings.llm_provider == "grok" and settings.grok_api_key:
        from app.llm.grok_provider import GrokProvider

        return GrokProvider(settings.grok_api_key, model=model)

    # llm_enabled was True (a key exists for the configured provider) but
    # none of the branches above matched -- shouldn't happen given
    # Settings.llm_enabled's own logic, but fail safe rather than guess.
    return None
