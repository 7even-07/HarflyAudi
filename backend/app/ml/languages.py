"""Language definitions and code mappings for Whisper, NLLB-200, and Opus-MT."""

from dataclasses import dataclass


@dataclass(frozen=True)
class LanguageInfo:
    """Metadata and model codes for a supported language."""

    code: str
    name: str
    native_name: str
    nllb_code: str


SUPPORTED_TARGET_LANGUAGES: dict[str, LanguageInfo] = {
    "en": LanguageInfo("en", "English", "English", "eng_Latn"),
    "hi": LanguageInfo("hi", "Hindi", "हिन्दी", "hin_Deva"),
    "mr": LanguageInfo("mr", "Marathi", "मराठी", "mar_Deva"),
    "es": LanguageInfo("es", "Spanish", "Español", "spa_Latn"),
    "fr": LanguageInfo("fr", "French", "Français", "fra_Latn"),
    "de": LanguageInfo("de", "German", "Deutsch", "deu_Latn"),
    "ko": LanguageInfo("ko", "Korean", "한국어", "kor_Hang"),
    "zh": LanguageInfo("zh", "Chinese (Simplified)", "简体中文", "zho_Hans"),
    "zh-TW": LanguageInfo("zh-TW", "Chinese (Traditional)", "繁體中文", "zho_Hant"),
    "pt": LanguageInfo("pt", "Portuguese", "Português", "por_Latn"),
    "ru": LanguageInfo("ru", "Russian", "Русский", "rus_Cyrl"),
    "ar": LanguageInfo("ar", "Arabic", "العربية", "arb_Arab"),
    "it": LanguageInfo("it", "Italian", "Italiano", "ita_Latn"),
    "id": LanguageInfo("id", "Indonesian", "Bahasa Indonesia", "ind_Latn"),
    "vi": LanguageInfo("vi", "Vietnamese", "Tiếng Việt", "vie_Latn"),
    "th": LanguageInfo("th", "Thai", "ไทย", "tha_Thai"),
    "ja": LanguageInfo("ja", "Japanese", "日本語", "jpn_Jpan"),
}

WHISPER_TO_NLLB: dict[str, str] = {
    "ja": "jpn_Jpan",
    "en": "eng_Latn",
    "zh": "zho_Hans",
    "ko": "kor_Hang",
    "es": "spa_Latn",
    "fr": "fra_Latn",
    "de": "deu_Latn",
    "hi": "hin_Deva",
    "mr": "mar_Deva",
    "pt": "por_Latn",
    "ru": "rus_Cyrl",
    "ar": "arb_Arab",
    "it": "ita_Latn",
    "id": "ind_Latn",
    "vi": "vie_Latn",
    "th": "tha_Thai",
}


def get_nllb_target_code(target_lang: str) -> str:
    """Resolve a target language code (e.g. 'en', 'hi') to its NLLB-200 Flores code."""
    info = SUPPORTED_TARGET_LANGUAGES.get(target_lang)
    if info is not None:
        return info.nllb_code
    if "_" in target_lang:
        return target_lang
    raise ValueError(f"Unsupported target language: {target_lang}")


def get_nllb_source_code(whisper_lang: str | None) -> str:
    """Map a Whisper-detected ISO 639-1 language code to an NLLB-200 Flores code."""
    if not whisper_lang:
        return "jpn_Jpan"
    return WHISPER_TO_NLLB.get(whisper_lang.lower(), "jpn_Jpan")
