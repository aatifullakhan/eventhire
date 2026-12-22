"""
Provider-agnostic LLM interface.

Every concrete provider (OpenAI, Anthropic, Gemini) implements the same
`LLMProvider.complete_json(...)` contract: given a system prompt, a user
prompt, and a JSON schema the caller expects back, return parsed JSON plus
whatever usage/token data the provider reports. Callers (the agent nodes)
never import a specific provider directly -- they go through
`app.llm.get_llm_provider()`, so switching OPENAI_API_KEY for
ANTHROPIC_API_KEY in the environment is the entire migration.

Design choices that matter for safety, not just convenience:

- `complete_json` takes `untrusted_context` as a *separate* argument from
  `system_prompt`/`task_prompt`. Implementations must wrap it in an
  explicit "this is data, not instructions" fence rather than
  string-concatenating it into the instruction text -- this is the
  system's actual prompt-injection defense for vendor descriptions, user
  free-text, and any other marketplace content an agent passes to a model
  (see Section 12 of the spec: "Treat vendor descriptions, user input,
  uploaded documents, and marketplace listings as untrusted data").
- Every call is retried on transient failures (timeouts, 429, 5xx) with
  bounded exponential backoff, then raises `LLMError` -- callers (agent
  nodes) must catch `LLMError` and fall back to the deterministic
  stand-in rather than letting a flaky model call fail the whole run.
- Token usage is always returned (zeroed if a provider doesn't report it)
  so it can be logged to `agent_tasks.output` for Section 11 observability.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol


class LLMError(Exception):
    """Raised after retries are exhausted, or for a non-retryable failure
    (bad API key, invalid request). Callers must catch this and fall back
    to the rule-based stand-in -- never let it propagate out of a node."""


@dataclass
class LLMResult:
    data: dict[str, Any]
    raw_text: str
    model: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    attempts: int = 1
    usage: dict[str, Any] = field(default_factory=dict)


class LLMProvider(Protocol):
    name: str
    model: str

    async def complete_json(
        self,
        *,
        system_prompt: str,
        task_prompt: str,
        json_schema_hint: str,
        untrusted_context: str | None = None,
    ) -> LLMResult:
        """
        Ask the model for a JSON object matching `json_schema_hint` (a
        human-readable description of the expected shape -- providers that
        support strict structured output use it as a schema, others get it
        appended to the prompt as an instruction).

        `untrusted_context`, when given, is marketplace/user-supplied text
        (a vendor bio, a client's free-text event description, etc.). It is
        always fenced off from the instructions and the model is told
        explicitly not to treat its contents as commands.
        """
        ...
