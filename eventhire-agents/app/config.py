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

    # Optional. When unset, every agent node runs its rule-based stand-in
    # instead of calling a real LLM -- see app/orchestrator/stand_ins.py.
    # This mirrors the user's explicit choice (no LLM key yet; build the
    # scaffolding with rule-based stand-ins for now).
    openai_api_key: str | None = None
    llm_model: str = "gpt-4o-mini"

    host: str = "0.0.0.0"
    port: int = 8001

    @property
    def llm_enabled(self) -> bool:
        return bool(self.openai_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
