import fs from "node:fs";
import path from "node:path";
import { tokenize } from "../src/lemma.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const UA = "DeepStudyArticleBot/1.0 (educational CC BY-SA excerpt collector; +https://simple.wikipedia.org/)";
const GAP_MS = 5000;
let lastCallAt = 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

function words(text) {
  return (text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || []).length;
}

function sentencesOf(text) {
  const chunks = text.replace(/\r/g, "").split(/\n+|(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 20 && !s.includes("=="));
  const sentences = [];
  for (const chunk of chunks) {
    if (words(chunk) <= 90) {
      sentences.push(/[.!?]$/.test(chunk) ? chunk : `${chunk}.`);
      continue;
    }
    let buf = "";
    for (const bit of chunk.split(/;\s+|,\s+(?=[A-Z])/)) {
      const next = buf ? `${buf}, ${bit}` : bit;
      if (words(next) > 80 && buf) {
        sentences.push(/[.!?]$/.test(buf) ? buf : `${buf}.`);
        buf = bit;
      } else buf = next;
    }
    if (buf) sentences.push(/[.!?]$/.test(buf) ? buf : `${buf}.`);
  }
  return sentences.filter((s) => words(s) >= 6);
}

function levelOf(text) {
  const list = text.match(/[A-Za-z]+/g) || [];
  const avg = list.reduce((sum, word) => sum + word.length, 0) / (list.length || 1);
  const long = list.filter((word) => word.length >= 9).length / (list.length || 1);
  if (avg < 4.7 && long < 0.08) return "A2";
  if (avg < 5.3 && long < 0.14) return "B1";
  return "B2";
}

function pack(title, extract, url, dict) {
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
  if (count < 250 || count > 450 || chosen.length < 4) return null;
  let sentenceId = 0;
  const paragraphs = [];
  for (let i = 0; i < chosen.length; i += 3) {
    paragraphs.push({
      sentences: chosen.slice(i, i + 3).map((sentence) => {
        sentenceId += 1;
        return { id: "s" + sentenceId, text: sentence, tokens: tokenize(sentence, dict).filter((token) => token.t), grammar: [] };
      }),
    });
  }
  const lemmas = [...new Set(paragraphs.flatMap((p) => p.sentences.flatMap((s) => s.tokens.map((t) => t.lemma).filter(Boolean))))];
  const id = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  return {
    id, title, summary: chosen[0].slice(0, 160), level: levelOf(chosen.join(" ")), topics: ["生活"],
    wordCount: count, estMinutes: Math.max(1, Math.round(count / 200)), kind: "curated",
    sourceName: "Simple English Wikipedia", sourceUrl: url, license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/", author: "Wikipedia contributors",
    paragraphs, lemmas, grammarIds: [],
  };
}

const TITLES = ["Bread", "Rice", "Cooking", "Breakfast", "Chocolate", "Coffee", "Tea", "Cheese", "Potato", "Tomato", "Milk", "Sugar", "Soup", "Sandwich", "Restaurant", "Kitchen", "Clothing", "Cotton", "School", "Family"];
const dict = JSON.parse(fs.readFileSync(path.join(ROOT, "public/dict.json"), "utf8"));
const payload = JSON.parse(fs.readFileSync(path.join(ROOT, "src/data/articles.json"), "utf8"));
const have = new Set(payload.articles.map((article) => article.title));
const added = [];
for (const title of TITLES) {
  if (have.has(title) || added.length >= 6) continue;
  const data = await wiki({ action: "query", prop: "extracts|info", explaintext: "1", inprop: "url", titles: title, redirects: "1" });
  const page = Object.values(data.query?.pages || {})[0];
  if (!page?.extract) continue;
  const article = pack(page.title, page.extract, page.fullurl, dict);
  if (!article || payload.articles.some((item) => item.id === article.id)) {
    console.log("reject", page.title);
    continue;
  }
  added.push(article);
  console.log("add", article.wordCount, article.level, article.title);
}
if (!added.length) {
  console.log("no additions");
  process.exit(0);
}
const dropTopics = ["科技", "体育", "艺术", "商业", "环境", "旅行"];
const drop = [];
for (const topic of dropTopics) {
  if (drop.length >= added.length) break;
  const candidate = payload.articles.filter((article) => article.topics[0] === topic).sort((a, b) => b.title.localeCompare(a.title))[0];
  if (candidate) drop.push(candidate.id);
}
payload.articles = payload.articles.filter((article) => !drop.includes(article.id)).concat(added);
payload.articles.sort((a, b) => a.title.localeCompare(b.title));
fs.writeFileSync(path.join(ROOT, "src/data/articles.json"), JSON.stringify(payload));
const topics = {};
for (const article of payload.articles) topics[article.topics[0]] = (topics[article.topics[0]] || 0) + 1;
console.log("count", payload.articles.length, topics, "dropped", drop.length);
