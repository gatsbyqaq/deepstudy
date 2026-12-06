import assert from "node:assert/strict";
import fs from "node:fs";
import { lemmatizeToken, tokenize } from "../src/lemma.js";

const dict = JSON.parse(fs.readFileSync(new URL("../public/dict.json", import.meta.url), "utf8"));
const ctx = { entries: dict.e, lemmas: dict.l };

for (const [surface, pos, expected] of [
  ["ran", "", "run"],
  ["running", "", "run"],
  ["runs", "", "run"],
  ["went", "", "go"],
  ["gone", "", "go"],
  ["better", "", "good"],
  ["best", "", "good"],
  ["studies", "", "study"],
  ["studying", "", "study"],
  ["wolves", "", "wolf"],
  ["saw", "v", "see"],
  ["saw", "n", "saw"],
  ["leaves", "n", "leaf"],
  ["leaves", "v", "leave"],
  ["teacher", "", "teacher"],
]) {
  assert.equal(lemmatizeToken(surface, { ...ctx, pos }), expected, surface + " " + pos);
}

const tokens = tokenize("The saw is sharp, but she saw him. Don't stop.", dict);
const lemmas = tokens.filter((token) => token.click).map((token) => token.lemma);
assert.ok(lemmas.includes("saw"), "noun saw");
assert.ok(lemmas.includes("see"), "verb saw");
assert.ok(lemmas.includes("do") && lemmas.includes("not"), "don't splits");

const articles = JSON.parse(fs.readFileSync(new URL("../src/data/articles.json", import.meta.url), "utf8"));
const list = articles.articles || [];
assert.ok(list.length >= 10, "need excerpts");
for (const article of list) {
  assert.equal(article.license, "CC BY-SA 4.0");
  assert.ok(article.wordCount >= 250 && article.wordCount <= 460, article.title + " " + article.wordCount);
  assert.ok(["A2", "B1", "B2", "C1"].includes(article.level));
  assert.ok(article.paragraphs[0].sentences[0].tokens.length > 0);
}
console.log("ok", list.length, "articles");
