import type { LanguageOption } from "./types";

export const SOURCE_LANGUAGES = [
  { code: "ja", label: "Japanese (Default)" },
  { code: "auto", label: "Auto-detect" },
] as const;

export const WHISPER_MODELS = [
  { code: "small", label: "Small (Fast, Default)" },
  { code: "medium", label: "Medium (Balanced)" },
  { code: "large-v3", label: "Large-v3 (High Accuracy)" },
  { code: "kotoba-tech/kotoba-whisper-v2.0-faster", label: "Kotoba-Whisper v2.0 (Japanese/ASMR)" },
] as const;

export const TRANSLATION_MODES = [
  { code: "fast", label: "Fast NLLB / Opus-MT" },
  { code: "context_llm", label: "Context LLM (Local Ollama)" },
] as const;

export const DEFAULT_JA_PROMPT =
  "これは日本語の囁き声やASMR風の音声です。吐息、短い相槌、感嘆詞も含めて、聞いた通りに正確に日本語で書き起こします。";

export const FALLBACK_TARGET_LANGUAGES: LanguageOption[] = [
  { code: "en", name: "English", native_name: "English", nllb_code: "eng_Latn" },
  { code: "hi", name: "Hindi", native_name: "हिन्दी", nllb_code: "hin_Deva" },
  { code: "mr", name: "Marathi", native_name: "मराठी", nllb_code: "mar_Deva" },
  { code: "es", name: "Spanish", native_name: "Español", nllb_code: "spa_Latn" },
  { code: "fr", name: "French", native_name: "Français", nllb_code: "fra_Latn" },
  { code: "de", name: "German", native_name: "Deutsch", nllb_code: "deu_Latn" },
  { code: "ko", name: "Korean", native_name: "한국어", nllb_code: "kor_Hang" },
  { code: "zh", name: "Chinese (Simplified)", native_name: "简体中文", nllb_code: "zho_Hans" },
  { code: "zh-TW", name: "Chinese (Traditional)", native_name: "繁體中文", nllb_code: "zho_Hant" },
  { code: "pt", name: "Portuguese", native_name: "Português", nllb_code: "por_Latn" },
  { code: "ru", name: "Russian", native_name: "Русский", nllb_code: "rus_Cyrl" },
  { code: "ar", name: "Arabic", native_name: "العربية", nllb_code: "arb_Arab" },
  { code: "it", name: "Italian", native_name: "Italiano", nllb_code: "ita_Latn" },
  { code: "id", name: "Indonesian", native_name: "Bahasa Indonesia", nllb_code: "ind_Latn" },
  { code: "vi", name: "Vietnamese", native_name: "Tiếng Việt", nllb_code: "vie_Latn" },
  { code: "th", name: "Thai", native_name: "ไทย", nllb_code: "tha_Thai" },
  { code: "ja", name: "Japanese", native_name: "日本語", nllb_code: "jpn_Jpan" },
];
