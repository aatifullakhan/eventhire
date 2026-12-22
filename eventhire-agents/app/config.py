"""
Centralized settings for the EventHire agent service.

Mirrors the pragmatic-architecture decisions made for the Node backend's
Postgres migration (see backend/src/db.ts): same DATABASE_URL convention,
same "fall back to local dev Postgres" behavior so this service can be
developed and tested without any cloud credentials.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Same local-dev fallback the Node backend's db.ts uses, so both
    # services can be run side by side against one local Postgres instance.
    database_url: str = "postgresql://postgres:devpass@localhost:5432/eventhire_dev"

    # Base URL of the existing Node/Express API. The agent service never
    # talks to the app's tables directly (aside from its own LangGraph
    # checkpoint tables) -- it calls back into the Node backend over HTTP,
    # the same way a human staff member would use the API, so every write
    # still goes through the Node app's existing validation, auth and
    # notification logic instead of duplicating it in Python.
    backend_url: str = "http://localhost:4000"

    # Shared secret the Node backend trusts on `X-Agent-Service-Token` for
    # the (currently unauthenticated-by-user) agent-to-backend calls. Rotate
    # by changing this in both services' env vars.
    agent_service_token: str = "dev-agent-service-token"

    # Which provider to use when a key is present. Switching providers is a
    # one-env-var change (LLM_PROVIDER + the matching *_API_KEY) -- no code
    # change, no graph change. See app/llm/factory.py.
    llm_provider: str = "anthropic"

    # Optional. When no key is set for the *configured* provider, every
    # agent node runs its rule-based stand-in instead of calling a real LLM
    # -- see app/orchestrator/stand_ins.py. This mirrors the user's explicit
    # choice (no LLM key yet; build the real integration now so turning it
    # on later is one env var, not a code change).
    anthropic_api_key: str | None = None
    openai_api_key: str | None = None
    gemini_api_key: str | None = None
    grok_api_key: str | None = None

    # Per-provider sensible default; override with LLM_MODEL if you want a
    # specific one regardless of provider default.
    llm_model: str = ""

    host: str = "0.0.0.0"
    port: int = 8001

    @property
    def _active_key(self) -> str | None:
        return {
            "anthropic": self.anthropic_api_key,
            "openai": self.openai_api_key,
            "gemini": self.gemini_api_key,
            "grok": self.grok_api_key,
        }.get(self.llm_provider)

    @property
    def llm_enabled(self) -> bool:
        return bool(self._active_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
