import fs from "node:fs";
import path from "node:path";
import { tokenize } from "../src/lemma.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const QUERIES = [
  ["科技", "technology"], ["科技", "computer"], ["科技", "internet"],
  ["科学", "science"], ["科学", "biology"], ["科学", "chemistry"], ["科学", "physics"],
  ["商业", "business"], ["商业", "money"], ["商业", "trade"],
  ["文化", "culture"], ["文化", "language"], ["文化", "music"],
  ["健康", "health"], ["健康", "medicine"], ["健康", "sleep"],
  ["旅行", "travel"], ["旅行", "city"], ["旅行", "railway"],
  ["体育", "sport"], ["体育", "football"], ["体育", "olympic games"],
  ["历史", "history"], ["历史", "ancient rome"], ["历史", "world war"],
  ["生活", "food"], ["生活", "school"], ["生活", "family"],
  ["艺术", "art"], ["艺术", "painting"], ["艺术", "museum"],
  ["环境", "climate"], ["环境", "environment"], ["环境", "ocean"],
  ["心理", "psychology"], ["心理", "memory"], ["心理", "emotion"],
  ["科学", "plant"], ["科学", "animal"], ["环境", "water"], ["科技", "energy"],
];

const UA = "DeepStudy/0.1 (local reading demo; CC BY-SA excerpts)";

async function wiki(params) {
  const url = "https://simple.wikipedia.org/w/api.php?" + new URLSearchParams({ format: "json", maxlag: "5", ...params });
  let wait = 1500;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { "User-Agent": UA, Accept: "application/json" } });
    if (response.status === 429 || response.status === 503) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      wait *= 2;
      continue;
    }
    if (!response.ok) throw new Error("wiki " + response.status);
    return response.json();
  }
  throw new Error("wiki rate limit");
}

function sentencesOf(text) {
  const chunks = text
    .replace(/\r/g, "")
    .split(/\n+|(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 20 && !sentence.includes("==") && !/^see also$/i.test(sentence));
  const sentences = [];
  for (const chunk of chunks) {
    if (words(chunk) <= 90) {
      sentences.push(chunk.endsWith(".") || chunk.endsWith("!") || chunk.endsWith("?") ? chunk : chunk + ".");
      continue;
    }
    const bits = chunk.split(/;\s+|,\s+(?=[A-Z])/);
    let buf = "";
    for (const bit of bits) {
      const next = buf ? `${buf}, ${bit}` : bit;
      if (words(next) > 80 && buf) {
        sentences.push(buf.endsWith(".") ? buf : buf + ".");
        buf = bit;
      } else buf = next;
    }
    if (buf) sentences.push(buf.endsWith(".") ? buf : buf + ".");
  }
  return sentences.filter((sentence) => words(sentence) >= 6);
}

function words(text) {
  return (text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || []).length;
}

function levelOf(text) {
  const list = text.match(/[A-Za-z]+/g) || [];
  const avg = list.reduce((sum, word) => sum + word.length, 0) / (list.length || 1);
  const long = list.filter((word) => word.length >= 9).length / (list.length || 1);
  if (avg < 4.7 && long < 0.08) return "A2";
  if (avg < 5.3 && long < 0.14) return "B1";
  return "B2";
}

function slug(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
}

async function searchTitles() {
  const found = new Map();
  for (const [topic, query] of QUERIES) {
    const data = await wiki({ action: "query", list: "search", srsearch: query, srlimit: "12", srnamespace: "0" });
    for (const hit of data.query?.search || []) {
      if (!found.has(hit.title)) found.set(hit.title, topic);
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  return found;
}

async function extracts(titles) {
  const pages = [];
  for (let i = 0; i < titles.length; i += 8) {
    const batch = titles.slice(i, i + 8);
    const data = await wiki({
      action: "query",
      prop: "extracts|info",
      explaintext: "1",
      inprop: "url",
      titles: batch.join("|"),
      redirects: "1",
    });
    pages.push(...Object.values(data.query?.pages || {}));
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  return pages;
}

function pack(title, topic, extract, url, dict) {
  const parts = sentencesOf(extract);
  const chosen = [];
  let count = 0;
  for (const sentence of parts) {
    const next = words(sentence);
    if (count >= 250 && count + next > 450) break;
    if (count + next > 470) continue;
    chosen.push(sentence);
    count += next;
    if (count >= 450) break;
  }
  if (count < 250 || count > 460 || chosen.length < 4) return null;
  const text = chosen.join(" ");
  const paragraphs = [];
  for (let i = 0; i < chosen.length; i += 3) paragraphs.push(chosen.slice(i, i + 3));
  let sentenceId = 0;
  const content = paragraphs.map((group) => ({
    sentences: group.map((sentence) => {
      sentenceId += 1;
      const tokens = tokenize(sentence, dict).filter((token) => token.t);
      return { id: "s" + sentenceId, text: sentence, tokens, grammar: [] };
    }),
  }));
  const lemmas = [...new Set(content.flatMap((paragraph) => paragraph.sentences.flatMap((sentence) => sentence.tokens.map((token) => token.lemma).filter(Boolean))))];
  return {
    id: slug(title),
    title,
    summary: chosen[0].slice(0, 160),
    level: levelOf(text),
    topics: [topic],
    wordCount: count,
    estMinutes: Math.max(1, Math.round(count / 200)),
    kind: "curated",
    sourceName: "Simple English Wikipedia",
    sourceUrl: url,
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    author: "Wikipedia contributors",
    paragraphs: content,
    lemmas,
    grammarIds: [],
  };
}

const dict = JSON.parse(fs.readFileSync(path.join(ROOT, "public/dict.json"), "utf8"));
const titles = await searchTitles();
console.log("titles", titles.size);
const articles = [];
const seen = new Set();
const names = [...titles.keys()];
for (let i = 0; i < names.length && articles.length < 150; i += 6) {
  const batch = names.slice(i, i + 6);
  let pages = [];
  try {
    const data = await wiki({
      action: "query",
      prop: "extracts|info",
      explaintext: "1",
      inprop: "url",
      titles: batch.join("|"),
      redirects: "1",
    });
    pages = Object.values(data.query?.pages || {});
  } catch (error) {
    console.log("skip batch", error.message);
  }
  for (const page of pages) {
    if (!page.extract || page.missing != null) continue;
    const topic = titles.get(page.title) || "生活";
    const article = pack(page.title, topic, page.extract, page.fullurl || `https://simple.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`, dict);
    if (!article || seen.has(article.id)) continue;
    seen.add(article.id);
    articles.push(article);
  }
  console.log("batch", i, "kept", articles.length);
  await new Promise((resolve) => setTimeout(resolve, 800));
}
articles.sort((a, b) => a.title.localeCompare(b.title));
if (articles.length < 10) {
  console.error("only", articles.length);
  process.exit(1);
}
const payload = {
  source: {
    name: "Simple English Wikipedia",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    note: "Sentence-bounded excerpts of 250–450 words. Adapted from Simple English Wikipedia by Wikipedia contributors.",
  },
  articles,
};
fs.mkdirSync(path.join(ROOT, "src/data"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "src/data/articles.json"), JSON.stringify(payload));
const manifest = {
  source: payload.source,
  count: articles.length,
  items: articles.map(({ id, title, wordCount, estMinutes, level, topics, license, sourceUrl }) => ({ id, title, wordCount, estMinutes, level, topics, license, sourceUrl })),
};
fs.writeFileSync(path.join(ROOT, "content/manifest-150.json"), JSON.stringify(manifest, null, 2) + "\n");
const levels = {};
const topics = {};
for (const article of articles) {
  levels[article.level] = (levels[article.level] || 0) + 1;
  topics[article.topics[0]] = (topics[article.topics[0]] || 0) + 1;
}
console.log("shipped", articles.length, levels, topics);
console.log(articles.slice(0, 8).map((article) => `${article.wordCount} ${article.level} ${article.topics[0]} ${article.title}`).join("\n"));
