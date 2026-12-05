from iona.config import LlmSettings
from iona.providers import sampling_options


def test_temperature_is_omitted_by_default():
    assert sampling_options(LlmSettings()) == {"max_tokens": 300}


def test_temperature_is_passed_when_set():
    options = sampling_options(LlmSettings(temperature=0.4))
    assert options == {"max_tokens": 300, "temperature": 0.4}
