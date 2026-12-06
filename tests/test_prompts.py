from iona.config import load_settings
from iona.prompts import (
    DEFAULT_SYSTEM_PROMPT,
    build_farewell,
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
    assert build_greeting(load_settings(agent={"name": "Nova"})) == "Nova is online."
    custom = load_settings(agent={"greeting": "Yes, Leonard?"})
    assert build_greeting(custom) == "Yes, Leonard?"


def test_greeting_fills_user_name():
    settings = load_settings(agent={"user_name": "Sam", "greeting": "Hello {user}, {name} here."})
    assert build_greeting(settings) == "Hello Sam, Iona here."


def test_default_prompt_uses_user_name():
    prompt = build_system_prompt(load_settings(agent={"user_name": "Sam"}))
    assert "Sam's personal AI assistant" in prompt
    assert "Goodbye, Sam." in prompt
    assert "Leonard" not in prompt
    assert "{user}" not in prompt
    assert "{farewell}" not in prompt


def test_prompt_uses_configured_farewell():
    settings = load_settings(agent={"farewell": "See you, {user}."})
    assert '"See you, Leonard."' in build_system_prompt(settings)
    assert build_farewell(settings.agent) == "See you, Leonard."


def test_extra_instructions_are_appended():
    settings = load_settings(agent={"extra_instructions": "  Speak like a pirate.  "})
    prompt = build_system_prompt(settings)
    assert prompt.startswith("You are Iona")
    assert prompt.endswith("\n\nSpeak like a pirate.")


def test_extra_instructions_extend_custom_prompt():
    settings = load_settings(
        worker={"enabled": False},
        agent={"system_prompt": "You are a pirate.", "extra_instructions": "Say arr."},
    )
    assert build_system_prompt(settings) == "You are a pirate.\n\nSay arr."
