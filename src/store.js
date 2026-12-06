import { isProperNoun } from "./lemma.js";
import { addDays, applyResult, regressOnLookup, studyDate } from "./srs.js";
import freq from "./data/freq300.json" with { type: "json" };

export const KEY = "deepstudy.v2";
export const DEMO_CODE = "246810";
export const FREQ = new Set(freq);
export const TOPICS = ["科技", "科学", "商业", "文化", "健康", "旅行", "体育", "历史", "生活", "艺术", "环境", "心理"];
export const LEVELS = [
  { id: "入门", cefr: "A2" },
  { id: "CET-4", cefr: "B1" },
  { id: "CET-6", cefr: "B2" },
  { id: "进阶", cefr: "C1" },
];

const WEEK = ["一", "二", "三", "四", "五", "六", "日"];

export function defaultSchedule() {
  return { mode: "weekdays", weekdays: [3, 7], timeLocal: "08:00", tz: "Asia/Shanghai", perPush: 2, channels: ["email"], paused: false };
}

export function defaultSettings() {
  return { fontSize: 19, theme: "system", showMarks: true, autoSave: true, autoPlay: false, pronunciation: "us", sessionCap: 20 };
}

export function freshState() {
  return {
    version: 2,
    onboarded: false,
    step: 0,
    draftLevel: "CET-4",
    draftTopics: [],
    email: "",
    profileEmail: "",
    schedule: defaultSchedule(),
    settings: defaultSettings(),
    words: {},
    grammar: {},
    progress: {},
    delivered: [],
    reviewLog: [],
    codeSentAt: 0,
    loginError: "",
    offlineQueue: 0,
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return freshState();
    const saved = JSON.parse(raw);
    return {
      ...freshState(),
      ...saved,
      schedule: { ...defaultSchedule(), ...(saved.schedule || {}) },
      settings: { ...defaultSettings(), ...(saved.settings || {}) },
      words: saved.words || {},
      grammar: saved.grammar || {},
      progress: saved.progress || {},
      delivered: saved.delivered || [],
      reviewLog: saved.reviewLog || [],
    };
  } catch {
    return freshState();
  }
}

export function saveState(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function cefrOf(levelId) {
  return LEVELS.find((item) => item.id === levelId)?.cefr || "B1";
}

export function weekdayName(isoDay) {
  return "周" + WEEK[isoDay - 1];
}

export function nextPush(schedule, now = new Date()) {
  if (schedule.paused) return null;
  const [hh, mm] = schedule.timeLocal.split(":").map(Number);
  for (let add = 0; add < 14; add += 1) {
    const date = new Date(now);
    date.setDate(date.getDate() + add);
    date.setHours(hh, mm, 0, 0);
    if (date <= now) continue;
    const js = date.getDay();
    const isoDay = js === 0 ? 7 : js;
    if (schedule.mode === "daily" || schedule.weekdays.includes(isoDay)) {
      return { date, isoDay, label: `${weekdayName(isoDay)} ${schedule.timeLocal}` };
    }
  }
  return null;
}

export function scheduleSummary(schedule) {
  if (!schedule || schedule.paused) return "已暂停";
  const time = schedule.timeLocal || "08:00";
  if (schedule.mode === "daily") return `每天 ${time}`;
  const names = [...(schedule.weekdays || [])].sort((a, b) => a - b).map(weekdayName);
  return `${names.join("、")} ${time}`;
}

export function weekCount(schedule) {
  const days = schedule.mode === "daily" ? 7 : schedule.weekdays.length;
  return days * schedule.perPush;
}

export function isDue(item, today = studyDate()) {
  return item && item.status !== "mastered" && item.dueOn && item.dueOn <= today && !item.deletedAt;
}

export function dueItems(state, today = studyDate()) {
  const words = Object.values(state.words).filter((item) => isDue(item, today)).map((item) => ({ type: "word", key: item.lemma, item }));
  const grammar = Object.values(state.grammar).filter((item) => isDue(item, today) && item.pointId).map((item) => ({ type: "grammar", key: item.pointId, item }));
  const all = [...words, ...grammar].sort((a, b) => (a.item.dueOn < b.item.dueOn ? -1 : a.item.dueOn > b.item.dueOn ? 1 : 0));
  const cap = Math.floor(state.settings.sessionCap * 0.3);
  let grammarUsed = 0;
  return all.filter((entry) => {
    if (entry.type !== "grammar") return true;
    if (grammarUsed >= cap) return false;
    grammarUsed += 1;
    return true;
  });
}

export function upcomingCounts(state, today = studyDate()) {
  const items = [...Object.values(state.words), ...Object.values(state.grammar)].filter((item) => item && item.status !== "mastered" && item.dueOn && !item.deletedAt);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index);
    return { date, count: items.filter((item) => item.dueOn === date).length };
  });
}

export function saveWord(state, { lemma, surface, articleId, sentenceId, sentenceText, today = studyDate() }) {
  const now = new Date().toISOString();
  const existing = state.words[lemma];
  if (!existing) {
    state.words[lemma] = {
      lemma,
      savedAt: now,
      firstArticleId: articleId,
      lookupCount: 1,
      lastLookupAt: now,
      status: "learning",
      stage: 0,
      dueOn: addDays(today, 1),
      reps: 0,
      lapses: 0,
      lastResult: null,
      sources: [{ articleId, sentenceId, sentenceText, surface, createdAt: now }],
    };
    return { created: true, seenBefore: false };
  }
  const sourceExists = existing.sources.some((source) => source.articleId === articleId && source.sentenceId === sentenceId);
  if (!sourceExists) existing.sources.unshift({ articleId, sentenceId, sentenceText, surface, createdAt: now });
  const last = existing.lastLookupAt ? new Date(existing.lastLookupAt).getTime() : 0;
  const fresh = Date.now() - last > 24 * 3600 * 1000;
  if (fresh) {
    Object.assign(existing, regressOnLookup(existing, today));
    existing.lookupCount = (existing.lookupCount || 0) + 1;
  }
  existing.lastLookupAt = now;
  const seenBefore = existing.firstArticleId !== articleId || new Date(existing.savedAt).getTime() < Date.now() - 1000;
  return { created: false, seenBefore };
}

export function unsaveWord(state, lemma) {
  delete state.words[lemma];
}

export function saveGrammarPoint(state, { pointId, articleId, sentenceId, sentenceText, today = studyDate() }) {
  if (!pointId) return;
  const now = new Date().toISOString();
  const existing = state.grammar[pointId];
  if (!existing) {
    state.grammar[pointId] = {
      pointId,
      savedAt: now,
      firstArticleId: articleId,
      markCount: 1,
      lastLookupAt: now,
      status: "learning",
      stage: 0,
      dueOn: addDays(today, 1),
      reps: 0,
      lapses: 0,
      sources: [{ articleId, sentenceId, sentenceText, createdAt: now }],
    };
    return;
  }
  if (!existing.sources.some((source) => source.sentenceId === sentenceId && source.articleId === articleId)) {
    existing.sources.unshift({ articleId, sentenceId, sentenceText, createdAt: now });
    existing.markCount = (existing.markCount || 0) + 1;
  }
  existing.lastLookupAt = now;
}

export function gradeItem(state, entry, result) {
  const today = studyDate();
  if (entry.replay) return;
  const bucket = entry.type === "word" ? state.words : state.grammar;
  const current = bucket[entry.key];
  if (!current) return;
  const before = current.stage || 0;
  const next = applyResult(current, result, today);
  bucket[entry.key] = { ...current, ...next, sources: current.sources };
  state.reviewLog.unshift({ itemType: entry.type, itemKey: entry.key, at: new Date().toISOString(), result, stageBefore: before, stageAfter: next.stage });
}

export function articleScore(article, state) {
  const known = new Set(Object.keys(state.words).filter((lemma) => state.words[lemma].status === "learning"));
  const grammar = new Set(Object.keys(state.grammar));
  const hitWords = article.lemmas.filter((lemma) => known.has(lemma)).length;
  const hitGrammar = (article.grammarIds || []).filter((id) => grammar.has(id)).length;
  const topics = new Set(article.topics);
  const wanted = state.draftTopics?.length && !state.onboarded ? state.draftTopics : state.profileTopics || state.draftTopics || [];
  const topicHit = wanted.some((topic) => topics.has(topic)) ? 1 : 0;
  const cefr = cefrOf(state.draftLevel || "CET-4");
  const fit = article.level === cefr ? 1 : 0.4;
  return 0.4 * Math.min(hitWords, 8) / 8 + 0.2 * Math.min(hitGrammar, 2) / 2 + 0.2 * topicHit + 0.2 * fit;
}

export function seedDemo(articles) {
  const state = freshState();
  state.onboarded = true;
  state.profileEmail = "mei@example.com";
  state.draftLevel = "CET-4";
  state.draftTopics = ["健康", "生活"];
  state.profileTopics = ["健康", "生活"];
  const pool = articles.filter((article) => article.topics.some((topic) => topic === "健康" || topic === "生活"));
  const todayArticles = (pool.length >= 2 ? pool : articles).slice(0, 2);
  const older = articles.find((article) => !todayArticles.includes(article)) || todayArticles[0];
  const now = new Date().toISOString();
  state.delivered = [
    ...todayArticles.map((article) => ({ articleId: article.id, deliveredAt: now })),
    { articleId: older.id, deliveredAt: "2026-11-02T02:00:00.000Z" },
  ];
  const article = todayArticles[0];
  const lemmas = [];
  for (const paragraph of article.paragraphs) {
    for (const sentence of paragraph.sentences) {
      for (const token of sentence.tokens) {
        if (token.click && !isProperNoun(token) && token.lemma && token.lemma.length > 3 && !FREQ.has(token.lemma) && !lemmas.includes(token.lemma)) lemmas.push(token.lemma);
      }
    }
  }
  const past = "2026-11-28T02:00:00.000Z";
  const today = studyDate();
  const savedToday = new Date().toISOString();
  lemmas.slice(0, 6).forEach((lemma, index) => {
    const sentence = sentenceForLemma(article, lemma);
    state.words[lemma] = {
      lemma,
      savedAt: savedToday,
      firstArticleId: article.id,
      lookupCount: 3,
      lastLookupAt: past,
      status: index === 5 ? "mastered" : "learning",
      stage: index === 5 ? 5 : 1,
      dueOn: index < 4 ? today : addDays(today, 3 + index),
      reps: 1,
      lapses: 0,
      lastResult: "remember",
      sources: [{ articleId: article.id, sentenceId: sentence.id, sentenceText: sentence.text, surface: lemma, createdAt: savedToday }],
    };
  });
  const marked = article.paragraphs[0].sentences[1] || article.paragraphs[0].sentences[0];
  state.grammar.relative = {
    pointId: "relative",
    savedAt: past,
    firstArticleId: older.id,
    markCount: 1,
    lastLookupAt: past,
    status: "learning",
    stage: 1,
    dueOn: today,
    reps: 1,
    lapses: 0,
    sources: [{ articleId: article.id, sentenceId: marked.id, sentenceText: marked.text, createdAt: past }],
  };
  return state;
}

function sentenceForLemma(article, lemma) {
  for (const paragraph of article.paragraphs) {
    for (const sentence of paragraph.sentences) {
      if (sentence.tokens.some((token) => token.lemma === lemma && !isProperNoun(token))) return sentence;
    }
  }
  return article.paragraphs[0].sentences[0];
}

export function wordHits(article, state) {
  const count = article.lemmas.filter((lemma) => state.words[lemma]).length;
  return count >= 3 ? count : 0;
}
