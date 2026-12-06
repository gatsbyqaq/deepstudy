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

const UA = "DeepStudyArticleBot/1.0 (educational CC BY-SA excerpt collector; +https://simple.wikipedia.org/)";
const GAP_MS = 5000;
let lastCallAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function wiki(params) {
  const url = "https://simple.wikipedia.org/w/api.php?" + new URLSearchParams({ format: "json", maxlag: "5", ...params });
  let backoff = 8000;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const gap = lastCallAt + GAP_MS - Date.now();
    if (gap > 0) await sleep(gap);
    lastCallAt = Date.now();
    const response = await fetch(url, {
      signal: AbortSignal.timeout(30000),
      headers: { "User-Agent": UA, "Api-User-Agent": UA, Accept: "application/json" },
    });
    if (response.status === 429 || response.status === 503) {
      const retryAfter = Number(response.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : backoff;
      console.log("backoff", response.status, `${Math.round(delay / 1000)}s`);
      await sleep(delay);
      backoff = Math.min(backoff * 2, 180000);
      lastCallAt = Date.now();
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

const CATEGORIES = [
  ["健康", "Health"], ["健康", "Medicine"], ["健康", "Diseases"],
  ["文化", "Culture"], ["文化", "Languages"], ["文化", "Music"],
  ["旅行", "Geography"], ["旅行", "Transport"], ["旅行", "Countries"],
  ["体育", "Sports"], ["体育", "Olympics"],
  ["商业", "Business"], ["商业", "Economics"],
  ["心理", "Psychology"],
  ["历史", "History"],
  ["环境", "Environment"], ["环境", "Climate"], ["环境", "Ecology"],
  ["生活", "Food"], ["生活", "Everyday life"],
  ["艺术", "Art"], ["艺术", "Literature"],
  ["科技", "Technology"], ["科技", "Computing"],
  ["科学", "Science"], ["科学", "Biology"], ["科学", "Physics"], ["科学", "Chemistry"],
];

async function listTitles(topic, category) {
  const titles = [];
  let cont = {};
  for (let page = 0; page < 3 && titles.length < 40; page += 1) {
    const data = await wiki({
      action: "query",
      list: "categorymembers",
      cmtitle: `Category:${category}`,
      cmlimit: "20",
      cmtype: "page",
      cmnamespace: "0",
      ...cont,
    });
    for (const member of data.query?.categorymembers || []) {
      if (/^List of /i.test(member.title) || /\(disambiguation\)$/i.test(member.title)) continue;
      titles.push([member.title, topic]);
    }
    if (!data.continue) break;
    cont = data.continue;
  }
  return titles;
}

function pack(title, topic, extract, url, dict) {
  const parts = sentencesOf(extract);
  const chosen = [];
  let count = 0;
  for (const sentence of parts) {
    const next = words(sentence);
    if (next > 450) continue;
    if (count + next > 450) {
      if (count >= 250) break;
      continue;
    }
    chosen.push(sentence);
    count += next;
  }
  if (count < 250 || count > 450 || chosen.length < 4) return { reject: count, sentences: chosen.length };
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
const existingPayload = JSON.parse(fs.readFileSync(path.join(ROOT, "src/data/articles.json"), "utf8"));
const articles = [...(existingPayload.articles || [])];
const seen = new Set(articles.map((article) => article.id));
const seenTitles = new Set(articles.map((article) => article.title));
const counts = {};
for (const article of articles) counts[article.topics[0]] = (counts[article.topics[0]] || 0) + 1;
const CAP = 13;

function writeOut() {
  articles.sort((a, b) => a.title.localeCompare(b.title));
  const payload = {
    source: {
      name: "Simple English Wikipedia",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      note: "Sentence-bounded excerpts of 250–450 words. Adapted from Simple English Wikipedia by Wikipedia contributors. CC BY-SA 4.0.",
    },
    articles,
  };
  fs.writeFileSync(path.join(ROOT, "src/data/articles.json"), JSON.stringify(payload));
  const manifest = {
    source: payload.source,
    count: articles.length,
    items: articles.map(({ id, title, wordCount, estMinutes, level, topics, license, sourceUrl }) => ({ id, title, wordCount, estMinutes, level, topics, license, sourceUrl })),
  };
  fs.writeFileSync(path.join(ROOT, "content/manifest-150.json"), JSON.stringify(manifest, null, 2) + "\n");
}

async function consider(title, topic) {
  if (articles.length >= 150 || (counts[topic] || 0) >= CAP) return;
  if (seenTitles.has(title) || /^List of /i.test(title) || /\(disambiguation\)$/i.test(title)) return;
  let page;
  try {
    const data = await wiki({
      action: "query",
      prop: "extracts|info",
      explaintext: "1",
      inprop: "url",
      titles: title,
      redirects: "1",
    });
    page = Object.values(data.query?.pages || {})[0];
  } catch (error) {
    console.log("page skip", title, error.message);
    return;
  }
  if (!page?.extract || page.missing != null) return;
  const article = pack(page.title, topic, page.extract, page.fullurl || `https://simple.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`, dict);
  if (article?.reject) {
    console.log("reject", topic, article.reject, article.sentences, page.title);
    return;
  }
  if (!article || seen.has(article.id)) return;
  seen.add(article.id);
  seenTitles.add(page.title);
  articles.push(article);
  counts[topic] = (counts[topic] || 0) + 1;
  if (articles.length % 5 === 0) writeOut();
  console.log("kept", articles.length, topic, article.wordCount, article.level, article.title);
}

console.log("start", articles.length, JSON.stringify(counts));
for (const [topic, category] of CATEGORIES) {
  if (articles.length >= 150 || (counts[topic] || 0) >= CAP) continue;
  let titles = [];
  try {
    titles = await listTitles(topic, category);
  } catch (error) {
    console.log("category skip", category, error.message);
    continue;
  }
  console.log("category", category, titles.length);
  for (const [title, itemTopic] of titles) {
    if (articles.length >= 150 || (counts[itemTopic] || 0) >= CAP) break;
    await consider(title, itemTopic);
  }
}
for (const [topic, query] of QUERIES) {
  if (articles.length >= 150 || (counts[topic] || 0) >= CAP) continue;
  let hits = [];
  try {
    const data = await wiki({ action: "query", list: "search", srsearch: query, srlimit: "15", srnamespace: "0" });
    hits = data.query?.search || [];
  } catch (error) {
    console.log("search skip", query, error.message);
    continue;
  }
  for (const hit of hits) {
    if (articles.length >= 150 || (counts[topic] || 0) >= CAP) break;
    await consider(hit.title, topic);
  }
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
