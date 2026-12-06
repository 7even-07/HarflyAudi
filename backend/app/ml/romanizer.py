"""Japanese-to-Romaji conversion using pykakasi (process-cached, unfiltered)."""

from functools import lru_cache

import pykakasi


@lru_cache(maxsize=1)
def _get_kakasi() -> pykakasi.Kakasi:
    """Return a singleton pykakasi converter instance."""
    return pykakasi.kakasi()


def to_romaji(text: str) -> str:
    """Convert Japanese text (kanji/hiragana/katakana) to spaced Hepburn romaji.

    Preserves all words and punctuation without filtering or masking.
    """
    stripped = text.strip()
    if not stripped:
        return ""

    kks = _get_kakasi()
    tokens = kks.convert(stripped)
    parts: list[str] = []
    for token in tokens:
        hepburn = token.get("hepburn", "").strip()
        orig = token.get("orig", "").strip()
        piece = hepburn if hepburn else orig
        if piece:
            parts.append(piece)

    # Collapse spaces before common punctuation marks for cleaner readability
    romaji = " ".join(parts)
    for punct in ("。", "、", "！", "？", ".", ",", "!", "?", "…"):
        romaji = romaji.replace(f" {punct}", punct)
    return romaji
