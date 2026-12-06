import assert from "node:assert/strict";
import fs from "node:fs";
import { analyze, normalize, suffixCandidates } from "../src/lemma.js";
import corpus from "../src/data/articles.json" with { type: "json" };

const tiny = {
  run: ["", "跑"],
  city: ["", "城市"],
  love: ["", "爱"],
  stop: ["", "停止"],
  box: ["", "盒子"],
  leaf: ["", "叶子"],
  study: ["", "学习"],
  go: ["", "去"],
  teacher: ["", "教师"],
  morning: ["", "早晨"],
  make: ["", "制作"],
};
const noMap = {};

assert.deepEqual(suffixCandidates("running"), ["runn", "runne", "run"]);
assert.equal(analyze("running", tiny, noMap).lemma, "run");
assert.equal(analyze("cities", tiny, noMap).lemma, "city");
assert.equal(analyze("loved", tiny, noMap).lemma, "love");
assert.equal(analyze("stopped", tiny, noMap).lemma, "stop");
assert.equal(analyze("boxes", tiny, noMap).lemma, "box");
assert.equal(analyze("leaves", tiny, noMap).lemma, "leaf");
assert.equal(analyze("studies", tiny, noMap).lemma, "study");
assert.equal(analyze("goes", tiny, noMap).lemma, "go");
assert.equal(analyze("making", tiny, noMap).lemma, "make");
assert.equal(analyze("teacher", tiny, noMap).lemma, "teacher");
assert.equal(analyze("morning", tiny, noMap).lemma, "morning");
assert.equal(normalize("didn't"), "did");
assert.equal(normalize("can't"), "can");
assert.equal(normalize("Tortoise's"), "tortoise");

const dict = JSON.parse(fs.readFileSync(new URL("../public/dict.json", import.meta.url), "utf8"));
const entries = dict.e;
const lemmas = dict.l;
for (const [surface, lemma] of [
  ["gave", "give"],
  ["ridiculed", "ridicule"],
  ["teeth", "tooth"],
  ["mice", "mouse"],
  ["running", "run"],
  ["tortoise", "tortoise"],
  ["teacher", "teacher"],
  ["morning", "morning"],
  ["didn't", "do"],
]) {
  const got = analyze(surface, entries, lemmas);
  assert.equal(got.lemma, lemma, `${surface} -> ${got.lemma}, expected ${lemma}`);
  if (lemma !== got.word) assert.ok(got.translation, surface + " missing translation");
}

assert.equal(corpus.articles.length, 150);
const featured = corpus.articles.filter((item) => item.featured);
assert.equal(featured.length, 12);
for (const article of corpus.articles) {
  assert.equal(article.licenseId, "public-domain");
  assert.ok(article.attribution.includes("Townsend"));
  assert.ok(article.sourceUrl.includes("gutenberg.org/ebooks/21"));
  assert.ok(article.paragraphs.length >= 1);
  assert.ok(article.words >= 50 && article.words <= 260);
  const blob = JSON.stringify(article);
  assert.equal(blob.toLowerCase().includes("ethiop"), false);
}
assert.ok(dict.meta.license === "MIT");
assert.ok(dict.meta.entries < 20000);
assert.ok(dict.meta.rowsRead > 700000);

const banned = ["fonts.googleapis.com", "dict.youdao.com", "googleapis.com", "gstatic.com"];
const sources = ["src/main.js", "src/speak.js", "src/style.css", "index.html"];
for (const file of sources) {
  const text = fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
  for (const host of banned) assert.equal(text.includes(host), false, file + " mentions " + host);
}

console.log("ok", dict.meta.entries, "entries", dict.meta.lemmaKeys, "lemmas");
