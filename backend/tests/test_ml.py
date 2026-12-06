"""Unit tests for romaji conversion, language mapping, and local translation."""

from app.ml.languages import get_nllb_source_code, get_nllb_target_code
from app.ml.romanizer import to_romaji
from app.ml.translator import translate_text


def test_to_romaji_basic():
    result = to_romaji("東京は美しいです。")
    assert "toukyou" in result.lower()
    assert "utsukushii" in result.lower()


def test_to_romaji_preserves_unfiltered_explicit_words():
    # Verify no censorship or masking is applied
    result = to_romaji("くそ、ふざけるな！")
    assert "kuso" in result.lower()
    assert "*" not in result


def test_language_mapping():
    assert get_nllb_target_code("en") == "eng_Latn"
    assert get_nllb_target_code("hi") == "hin_Deva"
    assert get_nllb_target_code("mr") == "mar_Deva"
    assert get_nllb_source_code("ja") == "jpn_Jpan"


def test_translate_same_language_passthrough():
    text = "こんにちは、世界！"
    assert translate_text(text, target_lang="ja", source_lang="ja") == text
