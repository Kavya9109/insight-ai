#!/usr/bin/env python3
"""Persistent NLLB-200 translation worker.

Loads the model ONCE, then serves requests line-by-line over stdin/stdout so the
Node route can keep a single warm process alive (no per-request model reload).

Protocol: one JSON request per input line -> one JSON response per output line.
  request : {"text": str, "target": "<flores>", "source": "<flores>"|null}
  response: {"translation": str, "detected": "<flores>"}  or  {"error": str}

Env:
  NLLB_DIR        CTranslate2 model dir (default /opt/models/nllb-600M-int8)
  NLLB_TOKENIZER  HF tokenizer id/path (default: NLLB_DIR, else the HF hub id)
  NLLB_THREADS    intra-op threads (default 4)
"""
import os
import sys
import json

MODEL_DIR = os.environ.get("NLLB_DIR", "/opt/models/nllb-600M-int8")
TOK_SRC = os.environ.get("NLLB_TOKENIZER") or (
    MODEL_DIR if os.path.exists(os.path.join(MODEL_DIR, "tokenizer.json"))
    else "facebook/nllb-200-distilled-600M"
)
THREADS = int(os.environ.get("NLLB_THREADS", "4"))

# langdetect ISO-639-1 -> NLLB FLORES-200 code. Covers the languages the UI
# offers; anything unmapped falls back to English as the source guess.
ISO2FLORES = {
    "en": "eng_Latn", "hi": "hin_Deva", "bn": "ben_Beng", "ta": "tam_Taml",
    "te": "tel_Telu", "mr": "mar_Deva", "gu": "guj_Gujr", "kn": "kan_Knda",
    "ml": "mal_Mlym", "pa": "pan_Guru", "or": "ory_Orya", "as": "asm_Beng",
    "ur": "urd_Arab", "ne": "npi_Deva", "es": "spa_Latn", "fr": "fra_Latn",
    "de": "deu_Latn", "it": "ita_Latn", "pt": "por_Latn", "ru": "rus_Cyrl",
    "ar": "arb_Arab", "ja": "jpn_Jpan", "ko": "kor_Hang", "id": "ind_Latn",
    "nl": "nld_Latn", "tr": "tur_Latn", "vi": "vie_Latn", "th": "tha_Thai",
    "fa": "pes_Arab", "pl": "pol_Latn", "uk": "ukr_Cyrl",
    "zh-cn": "zho_Hans", "zh-tw": "zho_Hant", "zh": "zho_Hans",
}


def detect_flores(text):
    try:
        from langdetect import detect, DetectorFactory
        DetectorFactory.seed = 0
        iso = detect(text)
        return ISO2FLORES.get(iso, ISO2FLORES.get(iso.split("-")[0], "eng_Latn"))
    except Exception:
        return "eng_Latn"


def translate_lines(translator, tokenizer, text, source, target):
    """Translate while preserving the source layout.

    NLLB is a per-line/sentence model, so translating a whole multi-paragraph
    blob at once collapses newlines and can truncate. Instead translate each
    non-blank line separately (batched in one call) and rejoin with the exact
    original line breaks — blank lines stay blank, paragraphs stay split.
    """
    lines = text.split("\n")
    idx = [i for i, ln in enumerate(lines) if ln.strip()]
    if not idx:
        return text

    tokenizer.src_lang = source
    batch = [tokenizer.convert_ids_to_tokens(tokenizer.encode(lines[i])) for i in idx]
    results = translator.translate_batch(
        batch,
        target_prefix=[[target]] * len(batch),
        beam_size=1,
        max_input_length=512,
        max_decoding_length=512,
    )

    out = list(lines)
    for i, res in zip(idx, results):
        hyp = res.hypotheses[0]
        if hyp and hyp[0] == target:
            hyp = hyp[1:]  # drop the leading target-language token
        out[i] = tokenizer.decode(
            tokenizer.convert_tokens_to_ids(hyp), skip_special_tokens=True
        )
    return "\n".join(out)


def main():
    import ctranslate2
    from transformers import AutoTokenizer

    translator = ctranslate2.Translator(
        MODEL_DIR, device="cpu", intra_threads=THREADS
    )
    tokenizer = AutoTokenizer.from_pretrained(TOK_SRC)

    # Signal readiness so the parent knows the model is warm.
    sys.stdout.write(json.dumps({"ready": True}) + "\n")
    sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            text = (req.get("text") or "").strip()
            target = req.get("target") or "eng_Latn"
            source = req.get("source") or detect_flores(text)
            if not text:
                out = {"translation": "", "detected": source}
            else:
                translation = translate_lines(
                    translator, tokenizer, req.get("text") or text, source, target
                )
                out = {"translation": translation, "detected": source}
        except Exception as e:  # noqa: BLE001 — report, keep the worker alive
            out = {"error": str(e)}
        sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
