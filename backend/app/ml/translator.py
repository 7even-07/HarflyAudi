"""Local, unfiltered machine translation using NLLB-200, Opus-MT, or context-aware Ollama LLM."""

import json
import logging
import os
import re
from functools import lru_cache

import httpx
import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

from app.ml.languages import SUPPORTED_TARGET_LANGUAGES, get_nllb_source_code, get_nllb_target_code
from app.ml.romanizer import to_romaji

logger = logging.getLogger(__name__)

NLLB_MODEL_ID = os.getenv("NLLB_MODEL_ID", "facebook/nllb-200-distilled-600M")
OPUS_JA_EN_MODEL_ID = os.getenv("OPUS_JA_EN_MODEL_ID", "Helsinki-NLP/opus-mt-ja-en")
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:7b")


def _get_device_and_dtype() -> tuple[str, torch.dtype]:
    """Use CUDA float16 if available, otherwise CPU float32."""
    if torch.cuda.is_available():
        return "cuda", torch.float16
    return "cpu", torch.float32


@lru_cache(maxsize=2)
def _load_seq2seq(model_id: str) -> tuple[AutoTokenizer, AutoModelForSeq2SeqLM, str]:
    """Load and cache a Hugging Face Seq2Seq tokenizer and model once per process."""
    device, dtype = _get_device_and_dtype()
    tokenizer = AutoTokenizer.from_pretrained(model_id)
    model = AutoModelForSeq2SeqLM.from_pretrained(model_id, dtype=dtype)
    model.to(device)
    model.eval()
    return tokenizer, model, device


def translate_text(
    text: str,
    target_lang: str,
    source_lang: str = "ja",
    use_fast_en_model: bool = False,
) -> str:
    """Translate a single segment locally without any moderation or filtering."""
    stripped = text.strip()
    if not stripped:
        return ""
    if source_lang == target_lang:
        return stripped

    return translate_batch(
        [stripped],
        target_lang=target_lang,
        source_lang=source_lang,
        use_fast_en_model=use_fast_en_model,
    )[0]


def translate_batch(
    texts: list[str],
    target_lang: str,
    source_lang: str = "ja",
    use_fast_en_model: bool = False,
) -> list[str]:
    """Translate a batch of text segments locally using NLLB-200 or Opus-MT."""
    if not texts:
        return []
    if source_lang == target_lang:
        return [t.strip() for t in texts]

    if use_fast_en_model and target_lang == "en" and source_lang == "ja":
        tokenizer, model, device = _load_seq2seq(OPUS_JA_EN_MODEL_ID)
        inputs = tokenizer(
            texts,
            return_tensors="pt",
            padding=True,
            truncation=True,
            max_length=512,
        ).to(device)
        with torch.no_grad():
            outputs = model.generate(**inputs, max_new_tokens=512)
        return [t.strip() for t in tokenizer.batch_decode(outputs, skip_special_tokens=True)]

    tokenizer, model, device = _load_seq2seq(NLLB_MODEL_ID)
    src_nllb = get_nllb_source_code(source_lang)
    tgt_nllb = get_nllb_target_code(target_lang)

    tokenizer.src_lang = src_nllb
    inputs = tokenizer(
        texts,
        return_tensors="pt",
        padding=True,
        truncation=True,
        max_length=512,
    ).to(device)
    forced_bos_token_id = tokenizer.convert_tokens_to_ids(tgt_nllb)
    with torch.no_grad():
        outputs = model.generate(
            **inputs,
            forced_bos_token_id=forced_bos_token_id,
            max_new_tokens=512,
        )
    return [t.strip() for t in tokenizer.batch_decode(outputs, skip_special_tokens=True)]


_JP_CHAR_RE = re.compile(r"[\u3040-\u30ff\u4e00-\u9fff]")
_MACRON_RE = re.compile(r"[āēīōūĀĒĪŌŪ]")


def _looks_untranslated(lines: list[str], translations: list[str], target_lang: str) -> bool:
    """Detect when an LLM echoes Japanese script OR outputs romaji instead of translating."""
    if target_lang == "ja" or not lines:
        return False
    echoed = 0
    for src, tgt in zip(lines, translations):
        s = src.strip()
        t = tgt.strip()
        if not t or (s == t and _JP_CHAR_RE.search(s)):
            echoed += 1
        elif len(_JP_CHAR_RE.findall(t)) > max(3, len(t) * 0.4):
            echoed += 1
        elif _MACRON_RE.search(t):
            echoed += 1
        else:
            # Check if output is mostly romaji matching the Japanese source
            rom = to_romaji(s).lower()
            rom_words = {w for w in re.findall(r"[a-z]{3,}", rom)}
            tgt_words = {w for w in re.findall(r"[a-z]{3,}", t.lower())}
            if len(rom_words) >= 2 and len(rom_words & tgt_words) >= max(2, len(rom_words) // 2):
                echoed += 1
    return echoed >= max(1, len(lines) // 3)


def _translate_window_ollama(
    lines: list[str],
    target_lang: str,
    prev_context: list[tuple[str, str]],
    scene_description: str | None = None,
    ollama_model: str | None = None,
) -> list[str]:
    """Translate a window of segments via local Ollama returning strict JSON."""
    lang_info = SUPPORTED_TARGET_LANGUAGES.get(target_lang)
    target_name = lang_info.name if lang_info else target_lang
    model_name = (ollama_model or OLLAMA_MODEL).strip()
    base_url = OLLAMA_BASE_URL.rstrip("/")

    context_block = ""
    if prev_context:
        ctx_lines = [f"- {orig} => {trans}" for orig, trans in prev_context[-2:]]
        context_block = "Previous lines for continuity (do NOT include these in output):\n" + "\n".join(ctx_lines) + "\n\n"

    scene_block = ""
    if scene_description and scene_description.strip():
        scene_block = f"Scene / character context: {scene_description.strip()}\n\n"

    numbered = "\n".join(f"{i + 1}. {line}" for i, line in enumerate(lines))
    prompt = (
        f"You are an accurate Japanese-to-{target_name} subtitle translator for audio dramas and ASMR.\n"
        f"Translate EVERY numbered Japanese line into {target_name}. NEVER copy the Japanese text into the output.\n"
        "Strict Rules:\n"
        f"- Output MUST be in {target_name}, never Japanese.\n"
        "- Translate ONLY what is actually spoken in each Japanese line. NEVER invent speaker labels (like 'WIFE:' or 'HUSBAND:') or actions not in the Japanese.\n"
        "- If a Japanese line is garbled or fragmented, translate only the recognizable words or use brief ellipsis ('...').\n"
        "- Do NOT censor, soften, euphemize, or skip any explicit words that ARE present in the Japanese.\n"
        "- Keep genuine short reactions (moans, gasps, sighs like ん…, あっ…) natural and brief.\n"
        f"- Return ONLY valid JSON matching {{\"translations\": [\"...\", ...]}} with EXACTLY {len(lines)} {target_name} strings.\n\n"
        f"{scene_block}{context_block}"
        f"Lines to translate ({len(lines)} total):\n{numbered}"
    )

    resp = httpx.post(
        f"{base_url}/api/chat",
        json={
            "model": model_name,
            "messages": [{"role": "user", "content": prompt}],
            "format": "json",
            "stream": False,
            "options": {"temperature": 0.2},
        },
        timeout=60.0,
    )
    resp.raise_for_status()
    content = resp.json()["message"]["content"]
    parsed = json.loads(content)
    translations = parsed.get("translations")
    if not isinstance(translations, list) or len(translations) != len(lines):
        raise ValueError(
            f"Ollama returned {len(translations) if isinstance(translations, list) else 'non-list'} items, expected {len(lines)}"
        )
    cleaned = [str(item).strip() for item in translations]
    if _looks_untranslated(lines, cleaned, target_lang):
        raise ValueError("Ollama echoed untranslated Japanese text")
    return cleaned


def translate_window(
    lines: list[str],
    target_lang: str,
    source_lang: str = "ja",
    translation_mode: str = "fast",
    prev_context: list[tuple[str, str]] | None = None,
    scene_description: str | None = None,
    use_fast_en_model: bool = False,
    ollama_model: str | None = None,
) -> list[str]:
    """Translate a window of segments using Context LLM (Ollama) with NLLB/Opus fallback."""
    if not lines:
        return []
    if source_lang == target_lang:
        return [line.strip() for line in lines]

    if translation_mode == "context_llm":
        try:
            return _translate_window_ollama(
                lines=lines,
                target_lang=target_lang,
                prev_context=prev_context or [],
                scene_description=scene_description,
                ollama_model=ollama_model,
            )
        except Exception as exc:
            logger.warning("Ollama context_llm translation failed (%s); falling back to local Seq2Seq.", exc)

    # Fallback (or default 'fast' mode): NLLB-200 (or Opus-MT for English if enabled)
    return translate_batch(
        lines,
        target_lang=target_lang,
        source_lang=source_lang,
        use_fast_en_model=use_fast_en_model,
    )
