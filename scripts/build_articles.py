#!/usr/bin/env python3
"""Rebuild the article corpus from Project Gutenberg eBook #21.

Source (verified public domain):
  Three Hundred Aesop's Fables
  Author: Aesop
  Translator: George Fyler Townsend (1814–1900)
  https://www.gutenberg.org/ebooks/21

The translator died in 1900. The English text is in the public domain in
the United States (published well before 1929) and in mainland China
(copyright term for a natural person is life plus 50 years).

This script downloads the Gutenberg plain text, drops the Project
Gutenberg header, preface, footnotes and index, and keeps 150 short
fables. It does not fetch any copyrighted article body.

Outputs:
  src/data/articles.json       full text used by the app
  content/manifest-150.json    the same 150 items, for review
"""

from __future__ import annotations

import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC_URL = "https://www.gutenberg.org/cache/epub/21/pg21.txt"
EBOOK_URL = "https://www.gutenberg.org/ebooks/21"
CACHE = Path("/tmp/deepstudy-src/pg21.txt")

FEATURED = [
    "the hare and the tortoise",
    "the ants and the grasshopper",
    "the fox and the grapes",
    "the shepherd's boy and the wolf",
    "the lion and the mouse",
    "the fox and the crow",
    "the dog and the shadow",
    "the crow and the pitcher",
    "the north wind and the sun",
    "the milk-woman and her pail",
    "the wolf in sheep's clothing",
    "the boy and the filberts",
]

# Titles we do not ship. "The Æthiop" turns a person's skin into the joke.
EXCLUDED = ("ethiop",)

SMALL = {
    "a",
    "an",
    "and",
    "as",
    "at",
    "by",
    "for",
    "from",
    "her",
    "his",
    "in",
    "its",
    "of",
    "on",
    "or",
    "the",
    "their",
    "to",
    "with",
}

WORD_RE = re.compile(r"[A-Za-z]+(?:'[A-Za-z]+)?")
ARCHAIC = {"thee", "thou", "thy", "thine", "hath", "doth", "ye", "wert"}


def download() -> str:
    if CACHE.exists() and CACHE.stat().st_size > 10000:
        return CACHE.read_text(encoding="utf-8")
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(SRC_URL, timeout=60) as response:
        text = response.read().decode("utf-8")
    CACHE.write_text(text, encoding="utf-8")
    return text


def unwrap(buf: list[str]) -> str:
    text = ""
    for line in buf:
        line = line.strip()
        if not line:
            continue
        if text.endswith("-") and line[:1].islower():
            text = text[:-1] + line
        elif text:
            text += " " + line
        else:
            text = line
    text = text.replace(" ,", ",").replace(" .", ".").replace(" ;", ";")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def is_title(buf: list[str]) -> bool:
    if len(buf) != 1:
        return False
    title = buf[0].strip()
    if not (8 <= len(title) <= 72):
        return False
    if title[-1] in ".!?;:”\"'":
        return False
    if title.startswith(("“", '"', "‘", "[", "*", "(")):
        return False
    words = title.split()
    # "The Miser" and "The Walnut-Tree" are two words.
    if not (2 <= len(words) <= 12):
        return False
    for word in words:
        core = word.strip(",'").replace("’", "'")
        if core.lower() in SMALL or core[:1].isupper():
            continue
        return False
    return True


def desmallcap(text: str) -> str:
    """Gutenberg plain text sets the opening words in capitals for small caps."""
    parts = text.split(" ")
    index = 0
    while index < len(parts) and index < 8:
        letters = re.sub(r"[^A-Za-z]", "", parts[index])
        long_caps = len(letters) >= 2 and letters.isupper()
        short_caps = letters in {"A", "I"}
        if long_caps or short_caps:
            if short_caps:
                window = parts[index + 1 : index + 4]
                if not any(
                    (token := re.sub(r"[^A-Za-z]", "", item))
                    and len(token) >= 2
                    and token.isupper()
                    for item in window
                ):
                    break
            parts[index] = "".join(
                ch.lower() if ch.isalpha() else ch for ch in parts[index]
            )
            index += 1
            continue
        break
    if index and parts[0]:
        parts[0] = parts[0][0].upper() + parts[0][1:]
    return " ".join(parts)


def slugify(title: str) -> str:
    text = title.replace("’", "'").replace("Æ", "Ae").replace("æ", "ae")
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text


def normalize_title(title: str) -> str:
    return title.replace("’", "'").replace("Æ", "Ae").replace("æ", "ae").lower()


def parse_fables(text: str) -> list[dict]:
    lines = text.splitlines()
    start = next(i for i, line in enumerate(lines) if line == "The Lion And The Mouse" and i > 800)
    end = next(i for i, line in enumerate(lines) if line == "FOOTNOTES" and i > 5000)
    groups: list[list[str]] = []
    buf = []
    for line in lines[start:end]:
        if line.strip() == "":
            if buf:
                groups.append(buf)
                buf = []
            continue
        buf.append(line.strip())
    if buf:
        groups.append(buf)

    fables: list[dict] = []
    current: dict | None = None
    for group in groups:
        if is_title(group):
            if current and current["paragraphs"]:
                fables.append(current)
            current = {"title": unwrap(group), "paragraphs": []}
            continue
        if current is None:
            continue
        paragraph = unwrap(group)
        if paragraph:
            current["paragraphs"].append(paragraph)
    if current and current["paragraphs"]:
        fables.append(current)
    return fables


def words_of(text: str) -> list[str]:
    return WORD_RE.findall(text)


def difficulty(paragraphs: list[str]) -> tuple[float, int, int]:
    tokens = [word.lower() for word in words_of(" ".join(paragraphs))]
    count = len(tokens) or 1
    average = sum(len(word) for word in tokens) / count
    archaic = sum(1 for word in tokens if word in ARCHAIC)
    penalty = 0.0
    if count < 80:
        penalty += (80 - count) / 40
    if count > 220:
        penalty += (count - 220) / 80
    return (average + archaic * 0.2 + penalty, count, archaic)


def split_moral(paragraphs: list[str]) -> tuple[list[str], str]:
    if len(paragraphs) >= 2:
        last = paragraphs[-1]
        if len(last) <= 140 and last.endswith(".") and last.count(".") == 1:
            return paragraphs[:-1], last
    return paragraphs, ""


def main() -> None:
    text = download()
    if "George Fyler Townsend" not in text or "eBook #21" not in text and "eBook #21" not in text:
        if "George Fyler Townsend" not in text:
            raise SystemExit("Downloaded file is not Gutenberg eBook 21")
    fables = parse_fables(text)
    ranked = []
    for fable in fables:
        key = normalize_title(fable["title"])
        if any(token in key for token in EXCLUDED):
            continue
        score, count, archaic = difficulty(fable["paragraphs"])
        featured = key in FEATURED
        if not featured and not (70 <= count <= 260):
            continue
        if featured and count > 420:
            continue
        ranked.append((0 if featured else 1, score, fable, count, archaic, featured))

    ranked.sort(key=lambda item: (item[0], item[1], item[3]))
    # Featured stay in the curated set even if the easy-150 cutoff would drop them.
    featured_rows = [row for row in ranked if row[5]]
    easy_rows = [row for row in ranked if not row[5]]
    chosen = featured_rows + easy_rows[: max(0, 150 - len(featured_rows))]
    if len(chosen) < 150:
        raise SystemExit(f"only {len(chosen)} fables matched; expected 150")

    articles = []
    seen: set[str] = set()
    for _, _, fable, count, _archaic, featured in chosen:
        story, moral = split_moral(fable["paragraphs"])
        story = [desmallcap(paragraph) for paragraph in story]
        moral = desmallcap(moral) if moral else moral
        slug = slugify(fable["title"])
        if slug in seen:
            slug = f"{slug}-2"
        seen.add(slug)
        minutes = max(1, round(count / 90))
        articles.append(
            {
                "id": slug,
                "title": fable["title"],
                "author": "Aesop",
                "translator": "George Fyler Townsend",
                "year": 1867,
                "sourceName": "Project Gutenberg eBook #21",
                "sourceUrl": EBOOK_URL,
                "license": "公有领域",
                "licenseId": "public-domain",
                "licenseUrl": "https://www.gutenberg.org/policy/license",
                "attribution": (
                    "Aesop, translated by George Fyler Townsend (1814–1900). "
                    "Text from Project Gutenberg eBook #21, Three Hundred Aesop’s Fables. "
                    "Public domain in the United States and in mainland China."
                ),
                "level": "CET-4",
                "words": count,
                "minutes": minutes,
                "featured": featured,
                "paragraphs": story,
                "moral": moral,
            }
        )

    articles.sort(key=lambda article: (not article["featured"], article["words"], article["title"]))
    missing = [name for name in FEATURED if not any(normalize_title(article["title"]) == name for article in articles)]
    if missing:
        raise SystemExit("missing featured fables: " + ", ".join(missing))

    payload = {
        "source": {
            "title": "Three Hundred Aesop’s Fables",
            "author": "Aesop",
            "translator": "George Fyler Townsend",
            "translatorDeath": 1900,
            "ebook": 21,
            "url": EBOOK_URL,
            "textUrl": SRC_URL,
            "license": "public-domain",
            "note": "Curated 150 of the shorter fables. The Æthiop is excluded.",
        },
        "articles": articles,
    }
    (ROOT / "src" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "content").mkdir(parents=True, exist_ok=True)
    (ROOT / "src" / "data" / "articles.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    manifest = {
        "source": payload["source"],
        "count": len(articles),
        "items": [
            {
                "id": article["id"],
                "title": article["title"],
                "words": article["words"],
                "minutes": article["minutes"],
                "featured": article["featured"],
                "license": article["license"],
                "licenseId": article["licenseId"],
                "sourceUrl": article["sourceUrl"],
            }
            for article in articles
        ],
    }
    (ROOT / "content" / "manifest-150.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    license_at = text.find("START: FULL LICENSE")
    if license_at == -1:
        raise SystemExit("Project Gutenberg license block not found")
    (ROOT / "content" / "GUTENBERG-LICENSE.txt").write_text(
        text[license_at:].strip() + "\n",
        encoding="utf-8",
    )
    print(f"fables parsed: {len(fables)}")
    print(f"shipped: {len(articles)}")
    print("featured:")
    for article in articles:
        if article["featured"]:
            print(f"  {article['words']:3}  {article['id']}")


if __name__ == "__main__":
    main()
