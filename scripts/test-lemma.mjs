import assert from "node:assert/strict";
import fs from "node:fs";
import { groupTokens, isProperNoun, lemmatizeToken, tokenize } from "../src/lemma.js";
import { groupKey, studyDate } from "../src/srs.js";
import { orderSenses } from "../src/gloss.js";
import { defaultSchedule, scheduleSummary } from "../src/store.js";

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

const names = tokenize("They live in Queens, New York City.", dict);
const queens = names.find((token) => token.t === "Queens");
const york = names.find((token) => token.t === "York");
assert.equal(isProperNoun(queens), true);
assert.equal(queens.lemma, "queens");
assert.equal(queens.click, false);
assert.equal(york.lemma, "york");
assert.equal(isProperNoun(york), true);
assert.equal(york.click, false);
const city = names.find((token) => token.t === "City");
const period = names[names.indexOf(city) + 1];
assert.equal(period.t, ".");
assert.equal(period.pos, "punct");
assert.equal(period.sp, false);
const comma = names[names.indexOf(queens) + 1];
assert.equal(comma.t, ",");

const quoted = tokenize('Archie calls Michael the "Meathead" because.', {});
const meat = groupTokens(quoted).find((group) => group.parts.some((part) => part.t === "Meathead"));
assert.equal(meat.parts.map((part) => part.t).join(""), '"Meathead"');
const theWord = groupTokens(quoted).find((group) => group.parts.some((part) => part.t === "the"));
assert.equal(theWord.parts.map((part) => part.t).join(""), "the");
const cityLine = groupTokens(tokenize("They live in New York City.", {})).find((group) => group.parts.some((part) => part.t === "City"));
assert.equal(cityLine.parts.map((part) => part.t).join(""), "City.");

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
assert.equal(groupKey(new Date().toISOString(), studyDate()), "今天");
assert.equal(groupKey("2026-11-28T02:00:00.000Z", "2026-12-06"), "更早");
const early = "2026-12-05T21:00:00.000Z";
assert.equal(groupKey(early, studyDate(new Date(early))), "今天");
assert.notEqual(groupKey(early, studyDate(new Date(early))), early.slice(0, 10) === studyDate(new Date(early)) ? "更早" : "今天");
const comedy = orderSenses("n. 喜剧, 有趣的事情");
assert.equal(comedy.rest.length, 0);
assert.equal(comedy.primary.zh, "喜剧、有趣的事情");
const klass = orderSenses("n. 班级, 阶级, 种类, 课；vt. 分类", "n");
assert.equal(klass.primary.pos, "n.");
assert.equal(klass.rest.length, 1);
assert.match(klass.primary.zh, /班级、阶级/);
assert.equal(scheduleSummary(defaultSchedule()), "周三、周日 08:00");
console.log("ok", list.length, "articles");
