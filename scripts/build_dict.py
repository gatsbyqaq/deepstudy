#!/usr/bin/env python3
"""Trim ECDICT down to a file the browser can load.

Full file: https://github.com/skywind3000/ECDICT/blob/master/ecdict.csv
License: MIT, Copyright (c) 2025 Linwei. Commercial use and redistribution
are allowed if this notice is kept. See THIRD-PARTY-NOTICES.md.

What is kept
  - rows whose tag contains zk, gk, cet4, or cet6 (exam headwords a CET-4
    reader actually meets, including easier middle-school words)
  - any row whose word appears in the bundled articles
  - the lemma row of an article word when that row is only linked by
    exchange field "0:"

What is dropped
  - definition (English gloss), collins, oxford, bnc, frq, detail, audio
  - the raw exchange string (it is compiled into the lemma map)

Lemma map
  Built from the exchange field, which ECDICT documents as:
    p past, d past participle, i -ing, 3 third person, r comparative,
    t superlative, s plural, 0 lemma, 1 how the lemma was changed.
  A form maps to [lemma, relation letters]. This is the lookup the app
  tries before any suffix rule.
"""

from __future__ import annotations

import csv
import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CSV_URL = "https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv"
CACHE = Path("/tmp/deepstudy-src/ecdict.csv")
EXAM = {"zk", "gk", "cet4", "cet6"}
REL = set("pdi3rts")
WORD_RE = re.compile(r"[A-Za-z]+(?:'[A-Za-z]+)?")


def ensure_csv() -> None:
    if CACHE.exists() and CACHE.stat().st_size > 1_000_000:
        return
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(CSV_URL, timeout=120) as response:
        CACHE.write_bytes(response.read())


def article_words() -> set[str]:
    payload = json.loads((ROOT / "src" / "data" / "articles.json").read_text(encoding="utf-8"))
    words: set[str] = set()
    for article in payload["articles"]:
        chunks = list(article["paragraphs"])
        if article.get("moral"):
            chunks.append(article["moral"])
        for token in WORD_RE.findall(" ".join(chunks)):
            word = token.lower().replace("’", "'")
            word = re.sub(r"n't$", "", word)
            word = re.sub(r"'(s|ve|re|ll|d|m)$", "", word)
            if word == "ca":
                word = "can"
            if word.isalpha() and len(word) > 1:
                words.add(word)
    return words


def brief(text: str) -> str:
    text = (text or "").replace("\\n", "\n")
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    general = [line for line in lines if not line.startswith("[")]
    chosen = general or lines
    joined = "；".join(chosen[:2])
    if len(joined) > 96:
        joined = joined[:95].rstrip() + "…"
    return joined


def parse_exchange(raw: str) -> list[tuple[str, str]]:
    pairs = []
    for part in (raw or "").split("/"):
        if ":" not in part:
            continue
        code, form = part.split(":", 1)
        code = code.strip()
        form = form.strip().lower()
        if code and form:
            pairs.append((code, form))
    return pairs


def remember(entries: dict, exchanges: dict, row: dict) -> None:
    word = (row.get("word") or "").strip().lower()
    if not word or " " in word:
        return
    entries[word] = [
        (row.get("phonetic") or "").strip()[:40],
        brief(row.get("translation") or ""),
    ]
    exchanges[word] = row.get("exchange") or ""


def main() -> None:
    csv.field_size_limit(10**7)
    ensure_csv()
    needed = article_words()
    entries: dict[str, list[str]] = {}
    exchanges: dict[str, str] = {}
    rows = 0
    with CACHE.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            rows += 1
            word = (row.get("word") or "").strip().lower()
            tags = set((row.get("tag") or "").split())
            if word in needed or (tags & EXAM):
                remember(entries, exchanges, row)

    missing_lemmas = set()
    for word in list(needed):
        exchange = exchanges.get(word, "")
        for code, form in parse_exchange(exchange):
            if code == "0" and form not in entries:
                missing_lemmas.add(form)
    if missing_lemmas:
        with CACHE.open(encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                word = (row.get("word") or "").strip().lower()
                if word in missing_lemmas and word not in entries:
                    remember(entries, exchanges, row)

    lemmas: dict[str, list[str]] = {}

    def add(form: str, lemma: str, code: str) -> None:
        if not form or not lemma or form == lemma:
            return
        current = lemmas.get(form)
        if current is None:
            lemmas[form] = [lemma, code]
            return
        if current[0] != lemma:
            return
        for char in code:
            if char not in current[1]:
                current[1] += char

    for word, exchange in exchanges.items():
        pairs = parse_exchange(exchange)
        codes = {code: form for code, form in pairs}
        if "0" in codes:
            add(word, codes["0"], codes.get("1", ""))
        for code, form in pairs:
            if code in REL:
                add(form, word, code)

    payload = {
        "meta": {
            "name": "ECDICT",
            "url": "https://github.com/skywind3000/ECDICT",
            "license": "MIT",
            "copyright": "Copyright (c) 2025 Linwei",
            "csvBytes": CACHE.stat().st_size,
            "rowsRead": rows,
            "entries": len(entries),
            "lemmaKeys": len(lemmas),
            "kept": "tag intersects zk/gk/cet4/cet6, plus article tokens and their 0: lemmas",
            "fields": "phonetic, short Chinese translation; exchange compiled into lemma map",
        },
        "e": entries,
        "l": lemmas,
    }
    target = ROOT / "public" / "dict.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    target.write_bytes(encoded)
    print(f"rows {rows}")
    print(f"entries {len(entries)} lemmaKeys {len(lemmas)}")
    print(f"dict.json bytes {len(encoded)}")


if __name__ == "__main__":
    main()
