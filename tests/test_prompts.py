from iona.config import load_settings
from iona.prompts import (
    DEFAULT_SYSTEM_PROMPT,
    build_greeting,
    build_system_prompt,
)


def test_default_prompt_uses_agent_name_and_owner():
    prompt = build_system_prompt(load_settings(agent={"name": "Nova"}))
    assert prompt.startswith("You are Nova")
    assert "Leonard" in prompt
    assert "{name}" not in prompt


def test_default_prompt_key_rules():
    prompt = DEFAULT_SYSTEM_PROMPT.lower()
    for rule in (
        "answer first",
        "no filler",
        "how can i help you today",
        "dry wit",
        "done. living room lamp is on.",
        "do not ask for confirmation",
        "never use markdown",
        "read aloud",
        "never invent results",
    ):
        assert rule in prompt, rule


def test_default_prompt_explains_end_call():
    prompt = DEFAULT_SYSTEM_PROMPT
    assert "end_call" in prompt
    assert "thanks, that's all" in prompt
    assert "Do not end the call" in prompt


def test_system_prompt_override():
    settings = load_settings(
        agent={"system_prompt": "You are a pirate."}, worker={"enabled": False}
    )
    assert build_system_prompt(settings) == "You are a pirate."


def test_system_prompt_override_keeps_delegation_rules():
    settings = load_settings(agent={"system_prompt": "You are a pirate."})
    prompt = build_system_prompt(settings)
    assert prompt.startswith("You are a pirate.")
    assert "delegate_task" in prompt


def test_greeting_is_short_and_named():
    assert build_greeting(load_settings(agent={"name": "Nova"})) == "Nova online."
    custom = load_settings(agent={"greeting": "Yes, Leonard?"})
    assert build_greeting(custom) == "Yes, Leonard?"
