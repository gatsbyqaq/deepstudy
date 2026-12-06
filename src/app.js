import corpus from "./data/articles.json" with { type: "json" };
import { POINTS, analyzeSentence } from "./grammar.js";
import { icon } from "./icons.js";
import { dictionary } from "./dict.js";
import { orderSenses, splitSenses } from "./gloss.js";
import { analyze, groupTokens, isProperNoun } from "./lemma.js";
import { INTERVALS, addDays, dueLabel, formatMonthDay, groupKey, nextInterval, studyDate } from "./srs.js";
import { pronunciationAvailability, speak } from "./speak.js";
import {
  DEMO_CODE, FREQ, KEY, LEVELS, TOPICS, cefrOf, defaultSchedule, dueItems, freshState,
  gradeItem, loadState, nextPush, saveGrammarPoint, saveState, saveWord, scheduleSummary, seedDemo, unsaveWord,
  upcomingCounts, weekCount, weekdayName, wordHits,
} from "./store.js";

const articles = corpus.articles || corpus;
const byId = Object.fromEntries(articles.map((article) => [article.id, article]));
let state = loadState();
let pop = null;
let sheet = null;
let toolbar = null;
let session = null;
let search = "";
let searching = false;
let kbTab = "words";
let held = false;
let deleteOpen = false;
let deleteCode = "";
let deleteError = "";
let answering = false;

const app = document.querySelector("#app");
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

function withBase(path) {
  const query = path.indexOf("?");
  const pathname = query === -1 ? path : path.slice(0, query);
  const search = query === -1 ? "" : path.slice(query);
  const normalized = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${BASE}${normalized}${search}`;
}

function appPathname() {
  const path = location.pathname;
  if (!BASE) return path || "/";
  if (path === BASE) return "/";
  if (path.startsWith(`${BASE}/`)) return path.slice(BASE.length) || "/";
  return path || "/";
}

function h(tag, attrs = {}, kids = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "onClick") node.addEventListener("click", value);
    else if (key === "onInput") node.addEventListener("input", value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  const append = (kid) => {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(append); return; }
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  };
  append(kids);
  return node;
}

function persist() { saveState(state); }
function go(path) { history.pushState({}, "", withBase(path)); pop = null; sheet = null; toolbar = null; draw(); }
function route() {
  const parts = appPathname().split("/").filter(Boolean);
  return { parts, path: "/" + parts.join("/") };
}

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme || "system";
}

function online() { return navigator.onLine; }

function shell(page, { tabs = true, bare = false, narrow = false, fill = false } = {}) {
  const root = h("div", { class: "app" });
  if (!online()) root.append(h("div", { class: "offline" }, [icon("wifi-off", 16), "离线，显示本机缓存"]));
  const wrap = h("div", { class: "page" + (bare ? " bare" : "") + (narrow ? " narrow" : "") + (fill ? " fill" : "") });
  wrap.append(page);
  root.append(wrap);
  if (tabs) root.append(tabbar());
  return root;
}

function tabbar() {
  const due = dueItems(state).length;
  const items = [
    ["/today", "book-open", "今日"],
    ["/kb", "library", "知识库"],
    ["/review", "repeat", "复习"],
    ["/me", "user-round", "我的"],
  ];
  const current = appPathname();
  return h("nav", { class: "tabbar" }, items.map(([href, name, label]) => {
    const link = h("a", { href: withBase(href), class: current === href || (href === "/kb" && current.startsWith("/kb")) || (href === "/review" && current === "/review") ? "is-on" : "", onClick: (event) => { event.preventDefault(); go(href); } }, [icon(name, 24), label]);
    if (href === "/review" && due > 0) link.append(h("span", { class: "badge num" }, due > 99 ? "99+" : String(due)));
    return link;
  }));
}

function primary(label, onClick, opts = {}) {
  return h("button", { class: "primary" + (opts.block ? " block" : "") + (opts.start ? " start" : ""), type: "button", disabled: opts.disabled || false, onClick }, label);
}

function sensesOf(translation) {
  return splitSenses(translation);
}

function motionMs(variable = "--pop-ms", fallback = 320) {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(variable);
  const value = parseFloat(raw);
  return Number.isFinite(value) ? value : fallback;
}

function ipa(value) {
  if (!value) return "";
  return value.startsWith("/") ? value : `/${value}/`;
}

function articleCards(list) {
  return h("div", { class: "cards" }, list.map((article) => {
    const progress = state.progress[article.id];
    const hits = wordHits(article, state);
    return h("button", { class: "acard", type: "button", onClick: () => go("/read/" + article.id) }, [
      h("h2", { class: progress?.max >= 0.95 ? "t2" : "" }, article.title),
      article.summary ? h("p", { class: "sum" }, article.summary) : null,
      h("div", { class: "meta" }, [
        icon("clock", 14),
        `${article.estMinutes} 分钟`,
        h("span", { class: "pill" }, article.level),
        article.topics[0],
        hits ? h("span", { class: "hit" }, [icon("history", 14), `含 ${hits} 个已学词`]) : null,
      ]),
      progress && progress.max < 0.95 ? h("div", { class: "progress", style: `transform:scaleX(${progress.max})` }) : null,
    ]);
  }));
}

function renderToday() {
  const todayIds = new Set(state.delivered.filter((item) => item.deliveredAt.slice(0, 10) === new Date().toISOString().slice(0, 10) || item.deliveredAt.slice(0, 10) === studyDate()).map((item) => item.articleId));
  let list = [...todayIds].map((id) => byId[id]).filter(Boolean);
  if (!list.length && state.onboarded) {
    list = articles.slice().sort((a, b) => b.score - a.score || 0);
    const picked = articles.filter((article) => !state.delivered.some((item) => item.articleId === article.id)).slice(0, state.schedule.perPush);
    picked.forEach((article) => state.delivered.push({ articleId: article.id, deliveredAt: new Date().toISOString() }));
    persist();
    list = picked;
  }
  const push = nextPush(state.schedule);
  const due = dueItems(state).length;
  const now = new Date();
  const page = h("div", {}, [
    h("header", { class: "top" }, [
      h("div", {}, [
        h("div", { class: "date" }, `${now.getMonth() + 1}月${now.getDate()}日`),
        h("div", { class: "cap t3" }, "周" + "日一二三四五六"[now.getDay()]),
      ]),
    ]),
    h("button", { class: "rowlink", type: "button", onClick: () => go("/me/schedule") }, [
      icon("calendar", 20),
      h("span", { class: "t2" }, push ? `下次 ${push.label}` : "已暂停"),
      icon("chevron-right", 18),
    ]),
    due ? h("button", { class: "rowlink review-row", type: "button", onClick: () => go("/review") }, [icon("repeat", 20), `${due} 项待复习`, icon("chevron-right", 18)]) : null,
    h("div", { class: "section" }, "今日文章"),
    list.length ? articleCards(list) : h("div", { class: "empty" }, [icon("calendar", 48), h("p", {}, state.schedule.paused ? "已暂停" : "今天没有推送"), primary("再读一篇", moreArticle)]),
    list.length ? h("button", { class: "textbtn", type: "button", onClick: moreArticle }, [icon("plus", 18), "再读一篇"]) : null,
    h("button", { class: "textbtn", type: "button", onClick: () => go("/archive") }, ["往期", icon("chevron-right", 16)]),
  ]);
  return shell(page);
}

function moreArticle() {
  const used = new Set(state.delivered.map((item) => item.articleId));
  const next = articles.find((article) => !used.has(article.id));
  if (!next) return;
  state.delivered.push({ articleId: next.id, deliveredAt: new Date().toISOString() });
  persist();
  go("/read/" + next.id);
}

function renderArchive() {
  const groups = new Map();
  for (const item of state.delivered) {
    const article = byId[item.articleId];
    if (!article) continue;
    const key = item.deliveredAt.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(article);
  }
  const page = h("div", {}, [
    h("header", { class: "reader-top" }, [h("button", { type: "button", class: "iconbtn", "aria-label": "返回", onClick: () => go("/today") }, icon("chevron-left", 24)), h("div", {}, "往期")]),
    groups.size ? [...groups.entries()].map(([key, list]) => h("section", {}, [h("div", { class: "section" }, key), articleCards(list)])) : h("div", { class: "empty" }, [icon("book-open", 48), h("p", {}, "还没有往期文章")]),
  ]);
  return shell(page, { tabs: false, bare: true });
}

function findArticle(id) { return byId[id]; }

function renderRead(id) {
  const article = findArticle(id);
  if (!article) return shell(h("div", { class: "empty" }, [icon("circle-alert", 48), h("p", {}, "加载失败"), primary("返回", () => go("/today"))]), { tabs: false, bare: true });
  const progress = state.progress[id] || { max: 0 };
  const body = h("article", { lang: "en", id: "body", class: "read-body" });
  body.append(h("h1", { class: "article-title", id: "atitle" }, article.title));
  body.append(h("p", { class: "by" }, `${article.sourceName} · ${article.license} · ${article.author} · ${article.level} · ${article.estMinutes} 分钟`));
  article.paragraphs.forEach((paragraph) => {
    paragraph.sentences.forEach((sentence) => {
      const line = h("p", { class: "sentence", "data-sid": sentence.id });
      const tokens = sentence.tokens;
      for (const group of groupTokens(tokens)) {
        if (group.kind === "gap") {
          line.append(group.parts[0].t);
          continue;
        }
        const cluster = group.parts.map((token) => {
          if (token.pos === "punct" || token.pos === "gap") return token.t;
          const index = tokens.indexOf(token);
          const proper = isProperNoun(token);
          const known = !proper && state.settings.showMarks && state.words[token.lemma]?.status === "learning";
          return proper
            ? h("span", { class: "w" }, token.t)
            : h("button", { type: "button", class: known ? "w known" : "w", "data-i": index, "data-sid": sentence.id }, token.t);
        });
        line.append(h("span", { class: "tok" }, cluster));
      }
      line.addEventListener("pointerdown", (event) => startHold(event, article, sentence, line));
      body.append(line);
    });
  });
  const done = h("button", { class: "finish", type: "button", disabled: (progress.max || 0) < 0.95, onClick: () => go(`/read/${id}/done`) }, "完成");
  const sourceLink = h("a", { href: article.sourceUrl, target: "_blank", rel: "noopener" }, article.sourceName || "来源");
  const licenseLink = h("a", { href: article.licenseUrl || "https://creativecommons.org/licenses/by-sa/4.0/", target: "_blank", rel: "noopener" }, article.license || "CC BY-SA 4.0");
  const originalLink = h("a", { href: article.sourceUrl, target: "_blank", rel: "noopener" }, "原文");
  body.append(h("footer", { class: "article-foot" }, [
    h("span", { class: "foot-bit" }, ["来源：", sourceLink]),
    h("span", { class: "foot-bit" }, [
      h("span", { class: "sep", "aria-hidden": "true" }, "·"),
      "许可：",
      licenseLink,
      h("span", { class: "sep", "aria-hidden": "true" }, "·"),
      originalLink,
    ]),
  ]));
  body.append(done);
  body.style.fontSize = state.settings.fontSize + "px";
  const head = h("header", { class: "reader-top" }, [
    h("button", { type: "button", class: "iconbtn", "aria-label": "返回", onClick: () => history.length > 1 ? history.back() : go("/today") }, icon("chevron-left", 24)),
    h("div", { class: "title", id: "rtitle" }, article.title),
    h("button", { type: "button", class: "iconbtn", "aria-label": "阅读设置", onClick: openType }, icon("type", 22)),
    h("button", { type: "button", class: "iconbtn", "aria-label": state.settings.showMarks ? "显示已学标记" : "隐藏已学标记", onClick: () => { state.settings.showMarks = !state.settings.showMarks; persist(); draw(); } }, icon(state.settings.showMarks ? "eye" : "eye-off", 22)),
  ]);
  const bar = h("div", { class: "bar" }, h("span", { id: "pbar" }));
  const page = h("div", {}, [head, bar, body]);
  const view = shell(page, { tabs: false, bare: true });
  requestAnimationFrame(() => bindScroll(id, done));
  return view;
}

function bindScroll(id, done) {
  const title = document.querySelector("#atitle");
  const small = document.querySelector("#rtitle");
  const bar = document.querySelector("#pbar");
  const onScroll = () => {
    if (!title || !bar) return;
    const top = title.getBoundingClientRect().top;
    small?.classList.toggle("show", top < 40);
    const total = document.documentElement.scrollHeight - innerHeight;
    const ratio = total > 0 ? Math.min(1, scrollY / total) : 0;
    bar.style.transform = `scaleX(${ratio})`;
    const prev = state.progress[id] || { max: 0 };
    prev.max = Math.max(prev.max || 0, ratio);
    state.progress[id] = prev;
    if (prev.max >= 0.95) done.disabled = false;
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

function startHold(event, article, sentence, line) {
  if (event.target.closest(".popover, .sheet, .toolbar")) return;
  const x = event.clientX;
  const y = event.clientY;
  held = false;
  let moved = false;
  const timer = setTimeout(() => { held = true; openSentence(article, sentence, line, x, y); }, 400);
  const move = (ev) => { if (Math.hypot(ev.clientX - x, ev.clientY - y) > 8) { moved = true; clearTimeout(timer); } };
  const up = () => {
    clearTimeout(timer);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    const button = event.target.closest?.(".w");
    if (!held && !moved && button) {
      const index = Number(button.dataset.i);
      onWord({ currentTarget: button, preventDefault() {}, stopPropagation() {} }, article, sentence, sentence.tokens[index]);
    }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

function onWord(event, article, sentence, token) {
  if (!token || !token.click || held || isProperNoun(token)) return;
  event.preventDefault?.();
  event.stopPropagation?.();
  document.querySelectorAll(".w.tap").forEach((node) => node.classList.remove("tap"));
  event.currentTarget?.classList?.add("tap");
  const info = lookup(token);
  const frequent = FREQ.has(info.lemma);
  if (state.settings.autoSave && info.translation && !frequent) {
    saveWord(state, { lemma: info.lemma, surface: token.t, articleId: article.id, sentenceId: sentence.id, sentenceText: sentence.text });
    persist();
  }
  pop = { article, sentence, token, info, frequent, more: false };
  paintPop();
}

function lookup(token) {
  const dict = dictionary();
  if (!dict) return { word: token.t, lemma: token.lemma || token.t.toLowerCase(), rel: "", phonetic: "", translation: "" };
  const info = analyze(token.t, dict.e, dict.l, token.pos === "n" || token.pos === "v" ? token.pos : "");
  if (token.lemma) info.lemma = token.lemma;
  return info;
}

function paintPop(animate = true) {
  document.querySelector(".popover")?.remove();
  if (!pop) return;
  const { info, token, article } = pop;
  const saved = Boolean(state.words[info.lemma]);
  const ordered = orderSenses(info.translation, token.pos === "n" || token.pos === "v" ? token.pos : "");
  const known = state.words[info.lemma];
  const seen = known && known.firstArticleId !== article.id;
  const voices = pronunciationAvailability();
  const pills = [];
  if (!voices.loaded || voices.us) pills.push(h("button", { type: "button", class: "pillbtn", onClick: () => speak(info.lemma || token.t, "en-US") }, [icon("volume-2", 16), "美"]));
  if (voices.gb) pills.push(h("button", { type: "button", class: "pillbtn", onClick: () => speak(info.lemma || token.t, "en-GB") }, [icon("volume-2", 16), "英"]));
  const senses = [];
  if (!info.translation) senses.push(h("p", {}, "未收录"));
  else {
    senses.push(h("div", { class: "sense" }, [h("b", {}, ordered.primary.pos || ""), ordered.primary.zh]));
    if (pop.more) senses.push(...ordered.rest.map((sense) => h("div", { class: "sense answer" }, [h("b", {}, sense.pos || ""), sense.zh])));
    else if (ordered.rest.length) senses.push(h("button", { type: "button", class: "more", onClick: () => { pop.more = true; paintPop(false); } }, [icon("chevron-down", 16), "更多"]));
  }
  const node = h("div", { class: "popover" + (animate ? "" : " no-motion"), role: "dialog", "aria-modal": "false" }, [
    h("div", { class: "pop-title" }, [
      h("h3", {}, info.lemma || token.t),
      info.lemma && info.lemma !== token.t.toLowerCase() ? h("span", { class: "form" }, `${token.t.toLowerCase()} · ${info.rel === "p" ? "过去式" : info.rel === "s" ? "复数" : "变形"}`) : null,
      h("span", { style: "flex:1" }),
      h("button", { type: "button", class: "iconbtn" + (saved ? " is-saved" : ""), "aria-label": saved ? "已保存，点按取消保存" : "保存到知识库", onClick: toggleSave }, saved ? icon("bookmark-check", 22) : icon("bookmark", 22)),
      h("button", { type: "button", class: "iconbtn", "aria-label": "关闭", onClick: () => closePop(true) }, icon("x", 22)),
    ]),
    h("div", { class: "phon" }, info.phonetic ? ipa(info.phonetic) : ""),
    pills.length ? h("div", { class: "pills" }, pills) : null,
    seen ? h("button", { class: "badge-learned", type: "button", onClick: () => go("/kb/word/" + info.lemma) }, [icon("history", 16), `之前学过 · ${formatMonthDay(studyDate(new Date(known.savedAt)))} · ${known.lookupCount} 次`]) : null,
    ...senses,
  ]);
  document.body.append(node);
  const word = document.querySelector(".w.tap");
  if (word) {
    const rect = word.getBoundingClientRect();
    const popRect = node.getBoundingClientRect();
    if (rect.bottom > popRect.top - 24) window.scrollBy({ top: rect.bottom - (popRect.top - 24) });
  }
}

function toggleSave() {
  const { info, token, article, sentence } = pop;
  if (state.words[info.lemma]) unsaveWord(state, info.lemma);
  else saveWord(state, { lemma: info.lemma, surface: token.t, articleId: article.id, sentenceId: sentence.id, sentenceText: sentence.text });
  persist();
  paintPop();
}

function closePop(animate = false) {
  pop = null;
  document.querySelectorAll(".w.tap").forEach((node) => node.classList.remove("tap"));
  const node = document.querySelector(".popover");
  if (!node) return;
  if (!animate) { node.remove(); return; }
  node.classList.add("is-closing");
  setTimeout(() => node.remove(), motionMs());
}

function openSentence(article, sentence, line, x, y) {
  closePop();
  document.querySelectorAll(".sentence.picked").forEach((node) => node.classList.remove("picked"));
  line.classList.add("picked");
  toolbar = { article, sentence, x, y };
  paintToolbar();
}

function paintToolbar() {
  document.querySelector(".toolbar")?.remove();
  if (!toolbar) return;
  const node = h("div", { class: "toolbar" }, [
    h("button", { type: "button", onClick: openGrammar }, [icon("circle-help", 18), "没看懂"]),
    h("button", { type: "button", "aria-label": "复制", onClick: () => navigator.clipboard?.writeText(toolbar.sentence.text) }, icon("copy", 18)),
  ]);
  document.body.append(node);
  node.style.left = "24px";
  node.style.top = Math.max(56, toolbar.y - 56) + "px";
}

function openGrammar() {
  sheet = { kind: "grammar", ...toolbar };
  toolbar = null;
  document.querySelector(".toolbar")?.remove();
  paintSheet();
}

function paintSheet({ animate = true } = {}) {
  document.querySelector(".scrim")?.remove();
  document.querySelector(".sheet")?.remove();
  if (!sheet) return;
  if (sheet.kind === "grammar") {
    const analysis = analyzeSentence(sheet.sentence);
    const point = analysis.points?.[0];
    const existed = point ? state.grammar[point.id] : null;
    if (point) saveGrammarPoint(state, { pointId: point.id, articleId: sheet.article.id, sentenceId: sheet.sentence.id, sentenceText: sheet.sentence.text });
    else rememberSentence(sheet);
    persist();
    const saved = point && state.grammar[point.id];
    const seen = saved && existed && existed.firstArticleId !== sheet.article.id;
    const quiet = animate ? "" : " no-motion";
    document.body.append(h("div", { class: "scrim" + quiet, onClick: () => closeSheet(true) }));
    document.body.append(h("div", { class: "sheet" + quiet, role: "dialog", "aria-modal": "true" }, [
      h("div", { class: "handle" }),
      h("div", { class: "sheet-h" }, [h("span", {}, [icon("circle-help", 20), " 语法"]), h("button", { type: "button", class: "iconbtn", "aria-label": "关闭", onClick: () => closeSheet(true) }, icon("x", 22))]),
      h("p", { class: "quote", lang: "en" }, highlight(sheet.sentence.text, analysis.highlight)),
      h("div", { class: "cap t3" }, "结构"),
      analysis.parts?.length ? h("div", { class: "blocks" }, analysis.parts.map((part) => h("div", { class: "block" + (part.key ? " key" : "") }, [part.text, h("small", {}, part.role)]))) : h("p", { class: "t2" }, "暂无讲解"),
      analysis.translation ? h("p", { class: "zh" }, analysis.translation) : null,
      h("div", { class: "rule" }),
      point ? h("div", { class: "gcard" }, [
        h("span", { class: "lv" }, point.level),
        h("h4", {}, point.name_zh),
        h("p", { class: "pat" }, point.pattern),
        h("p", { class: "t2" }, point.explanation_zh),
        h("p", { class: "ex", lang: "en" }, point.examples[0]),
      ]) : h("p", { class: "t2" }, "未识别到语法点"),
      h("div", { class: "sheet-foot" }, [
        seen ? h("span", { class: "badge-learned" }, [icon("history", 16), `之前学过 · ${formatMonthDay(studyDate(new Date(saved.savedAt)))} · ${saved.markCount} 次`]) : h("span"),
        h("button", { type: "button", class: "saved", onClick: () => { if (point) { delete state.grammar[point.id]; persist(); paintSheet({ animate: false }); } } }, [icon("bookmark-check", 18), "已保存"]),
      ]),
    ]));
  }
}

function rememberSentence(sheetState) {
  const key = "sentence:" + sheetState.sentence.id;
  if (state.grammar[key]) return;
  const now = new Date().toISOString();
  state.grammar[key] = {
    pointId: null,
    savedAt: now,
    firstArticleId: sheetState.article.id,
    markCount: 1,
    sentenceOnly: true,
    sources: [{ articleId: sheetState.article.id, sentenceId: sheetState.sentence.id, sentenceText: sheetState.sentence.text, createdAt: now }],
  };
}

function highlight(text, piece) {
  if (!piece) return text;
  const at = text.toLowerCase().indexOf(piece.toLowerCase());
  if (at < 0) return text;
  return h("span", {}, [text.slice(0, at), h("mark", {}, text.slice(at, at + piece.length)), text.slice(at + piece.length)]);
}

function closeSheet(animate = false) {
  sheet = null;
  document.querySelectorAll(".sentence.picked").forEach((node) => node.classList.remove("picked"));
  const scrim = document.querySelector(".scrim");
  const panel = document.querySelector(".sheet");
  if (!animate || !panel) { scrim?.remove(); panel?.remove(); return; }
  scrim?.classList.add("is-closing");
  panel.classList.add("is-closing");
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    scrim?.remove();
    panel.remove();
  };
  panel.addEventListener("animationend", remove, { once: true });
  setTimeout(remove, motionMs("--out-ms", 200) + 80);
}

function openType(event) {
  document.querySelector(".popset")?.remove();
  const rect = event.currentTarget.getBoundingClientRect();
  const box = h("div", { class: "popset" }, [
    h("div", { class: "cap t3" }, "字号"),
    h("div", { class: "pills" }, [17, 19, 21, 23].map((size) => h("button", { type: "button", class: "pillbtn" + (state.settings.fontSize === size ? " is-on" : ""), onClick: () => { state.settings.fontSize = size; persist(); draw(); } }, String(size)))),
    h("div", { class: "cap t3" }, "主题"),
    h("div", { class: "pills" }, [
      ["system", "monitor", "跟随系统"],
      ["light", "sun", "浅色"],
      ["dark", "moon", "深色"],
    ].map(([id, name, label]) => h("button", { type: "button", class: "iconbtn", "aria-label": label, onClick: () => { state.settings.theme = id; persist(); applyTheme(); } }, icon(name, 20)))),
  ]);
  box.style.top = rect.bottom + 8 + "px";
  box.style.right = "16px";
  document.body.append(box);
}

function renderDone(id) {
  const article = findArticle(id);
  const words = Object.values(state.words).filter((item) => item.sources.some((source) => source.articleId === id));
  const grammar = Object.values(state.grammar).filter((item) => item.sources.some((source) => source.articleId === id));
  const due = dueItems(state).length;
  const page = h("div", { class: "center" }, [
    icon("check", 32),
    h("h1", { class: "date", style: "font-size:22px" }, "阅读完成"),
    h("div", { class: "meta", style: "justify-content:center" }, [`${article?.estMinutes || 0} 分钟`, `查词 ${words.length}`, `语法 ${grammar.length}`]),
    h("div", { class: "section" }, "本篇新增"),
    ...words.map((item) => h("div", { class: "krow" }, [h("div", {}, [h("div", { class: "w1" }, item.lemma), h("div", { class: "gl" }, sensesOf(dictionary()?.e?.[item.lemma]?.[1] || "")[0]?.zh || "")]), h("button", { type: "button", "aria-label": "取消保存", onClick: () => { unsaveWord(state, item.lemma); persist(); draw(); } }, icon("x", 18))])),
    ...grammar.map((item) => h("div", { class: "krow" }, [h("div", {}, POINTS[item.pointId]?.name_zh || item.pointId)])),
    h("div", { class: "foot" }, [
      due ? h("button", { class: "ghost", type: "button", style: "width:100%;margin-bottom:8px", onClick: () => go("/review") }, `复习 ${due} 项`) : null,
      primary("返回今日", () => go("/today"), { block: true }),
    ]),
  ]);
  return shell(page, { tabs: false, bare: true });
}

function renderKb() {
  const tab = new URLSearchParams(location.search).get("tab") || kbTab;
  kbTab = tab === "grammar" ? "grammar" : "words";
  const query = search.trim().toLowerCase();
  const dict = dictionary();
  let rows = kbTab === "words" ? Object.values(state.words) : Object.values(state.grammar).filter((item) => item.pointId);
  if (query) {
    rows = rows.filter((item) => {
      const key = item.lemma || item.pointId || "";
      const gloss = dict?.e?.[item.lemma]?.[1] || POINTS[item.pointId]?.name_zh || "";
      return key.includes(query) || gloss.toLowerCase().includes(query) || item.sources?.some((source) => source.sentenceText.toLowerCase().includes(query));
    });
  }
  const groups = groupByTime(rows);
  const page = h("div", {}, [
    searching ? h("div", { class: "searchbar" }, [
      icon("search", 18),
      h("input", { id: "q", value: search, placeholder: "搜索", "aria-label": "搜索", onInput: (event) => { search = event.target.value; const pos = event.target.selectionStart; draw(); const input = document.querySelector("#q"); if (input) { input.focus(); input.setSelectionRange(pos, pos); } } }),
      h("button", { type: "button", "aria-label": "关闭", onClick: () => { searching = false; search = ""; draw(); } }, icon("x", 18)),
    ]) : h("header", { class: "kb-top" }, [
      h("h1", {}, "知识库"),
      h("span", {}, [
        h("button", { type: "button", class: "iconbtn", "aria-label": "搜索", onClick: () => { searching = true; draw(); setTimeout(() => document.querySelector("#q")?.focus(), 0); } }, icon("search", 22)),
        h("button", { type: "button", class: "iconbtn", "aria-label": "筛选与排序", onClick: () => {} }, icon("sliders-horizontal", 22)),
      ]),
    ]),
    h("div", { class: "seg" }, [
      h("button", { type: "button", class: kbTab === "words" ? "is-on" : "", onClick: () => { kbTab = "words"; go("/kb?tab=words"); } }, `词 ${Object.keys(state.words).length}`),
      h("button", { type: "button", class: kbTab === "grammar" ? "is-on" : "", onClick: () => { kbTab = "grammar"; go("/kb?tab=grammar"); } }, `语法 ${Object.values(state.grammar).filter((item) => item.pointId).length}`),
    ]),
    rows.length ? [...groups.entries()].map(([label, list]) => h("section", {}, [
      h("div", { class: "group" }, label),
      ...list.map((item) => kbTab === "words" ? wordRow(item, dict) : grammarRow(item)),
    ])) : h("div", { class: "empty" }, [icon(kbTab === "words" ? "bookmark" : "circle-help", 48), h("p", {}, query ? `没有找到「${query}」` : kbTab === "words" ? "阅读时点按单词，自动保存到这里" : "长按句子，选择「没看懂」")]),
  ]);
  return shell(page);
}

function wordRow(item, dict) {
  const gloss = sensesOf(dict?.e?.[item.lemma]?.[1] || "").map((sense) => `${sense.pos} ${sense.zh}`).join(" ");
  return h("button", { class: "krow", type: "button", onClick: () => go("/kb/word/" + item.lemma) }, [
    h("div", {}, [h("div", {}, [h("span", { class: "w1" }, item.lemma), h("span", { class: "ipa" }, ipa(dict?.e?.[item.lemma]?.[0] || ""))]), h("div", { class: "gl" }, gloss)]),
    item.status === "mastered" ? icon("check", 18) : h("span", { class: "cap t3" }, dueLabel(item.dueOn)),
  ]);
}

function grammarRow(item) {
  const point = POINTS[item.pointId];
  return h("button", { class: "krow", type: "button", onClick: () => go("/kb/grammar/" + item.pointId) }, [
    h("div", {}, [h("div", { class: "w1", style: "font-family:var(--sans);font-size:17px" }, point?.name_zh || item.pointId), h("div", { class: "gl serif" }, point?.pattern || "")]),
    h("span", { class: "cap t3" }, `${item.markCount || 1} 次`),
  ]);
}

function groupByTime(items) {
  const today = studyDate();
  const order = ["今天", "昨天", "本周", "更早"];
  const groups = new Map(order.map((key) => [key, []]));
  for (const item of items) groups.get(groupKey(item.savedAt, today)).push(item);
  for (const key of order) if (!groups.get(key).length) groups.delete(key);
  return groups;
}

function renderWord(lemma) {
  const item = state.words[lemma];
  const dict = dictionary()?.e?.[lemma];
  if (!item) return shell(h("div", { class: "empty" }, [h("p", {}, "条目不存在"), primary("返回", () => go("/kb"))]), { tabs: false, bare: true });
  const page = h("div", {}, [
    h("header", { class: "reader-top" }, [h("button", { type: "button", class: "iconbtn", "aria-label": "返回", onClick: () => go("/kb") }, icon("chevron-left", 24))]),
    h("h1", { class: "article-title" }, lemma),
    h("div", { class: "phon" }, ipa(dict?.[0] || "")),
    ...sensesOf(dict?.[1] || "").map((sense) => h("div", { class: "sense" }, [h("b", {}, sense.pos), sense.zh])),
    h("div", { class: "gcard" }, [`第 ${Math.min(item.stage + 1, 5)} 阶段，共 5 阶段`, h("div", {}, `下次复习 ${item.dueOn ? formatMonthDay(item.dueOn) : "已掌握"}`), h("div", {}, `首次 ${formatMonthDay(item.savedAt.slice(0, 10))}`), h("div", {}, `查词 ${item.lookupCount} 次`)]),
    h("div", { class: "section" }, "来源句"),
    ...item.sources.map((source) => h("p", { class: "src", lang: "en" }, source.sentenceText)),
  ]);
  return shell(page, { tabs: false, bare: true });
}

function renderReviewHome() {
  const due = dueItems(state);
  const days = upcomingCounts(state);
  const peak = Math.max(1, ...days.map((day) => day.count));
  const page = h("div", { class: "center narrow" }, [
    due.length ? h("div", { class: "big num" }, String(due.length)) : icon("check", 48),
    h("div", { class: "cap t3" }, due.length ? "待复习" : "没有待复习项"),
    due.length ? primary("开始", () => { session = { queue: due.slice(0, state.settings.sessionCap), index: 0, show: false, stats: { remember: 0, vague: 0, forgot: 0 }, again: [] }; go("/review/session"); }, { start: true }) : null,
    h("div", { class: "bars" }, days.map((day, index) => {
      const height = day.count === 0 ? 4 : Math.max(8, Math.round((day.count / peak) * 64));
      const [year, month, date] = day.date.split("-");
      void year;
      const label = weekdayFromIso(day.date);
      return h("span", { "aria-label": `${label} ${day.count} 项` }, [
        h("i", { class: index === 0 ? "today" : "", style: `height:${height}px` }),
        h("b", {}, `${Number(month)}/${Number(date)}`),
      ]);
    })),
    h("button", { class: "textbtn", type: "button", onClick: cycleCap }, [icon("sliders-horizontal", 18), `每次 ${state.settings.sessionCap} 项`]),
  ]);
  return shell(page, { narrow: true });
}

function cycleCap() {
  const caps = [10, 20, 30];
  const index = caps.indexOf(state.settings.sessionCap);
  state.settings.sessionCap = caps[(index + 1) % caps.length];
  persist();
  draw();
}

function weekdayFromIso(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return "周" + "日一二三四五六"[new Date(year, month - 1, day).getDay()];
}

function renderSession() {
  if (!session) { go("/review"); return h("div"); }
  if (session.index >= session.queue.length) return renderSessionEnd();
  const entry = session.queue[session.index];
  const dict = dictionary()?.e?.[entry.key];
  const point = POINTS[entry.key];
  const source = entry.item.sources?.[0];
  const stage = entry.item.stage || 0;
  const quiet = session.reveal ? " no-enter" : "";
  session.reveal = false;
  const cited = source ? byId[source.articleId] : null;
  const when = source?.createdAt ? formatMonthDay(studyDate(new Date(source.createdAt))) : "";
  const card = h("div", { class: "rcard" + quiet, lang: entry.type === "word" ? "en" : "zh-CN" }, entry.type === "word" ? [
    h("div", { style: "display:flex;justify-content:space-between" }, [h("h2", {}, entry.key), h("button", { type: "button", class: "iconbtn", "aria-label": "播放发音", onClick: () => speak(entry.key, state.settings.pronunciation === "uk" ? "en-GB" : "en-US") }, icon("volume-2", 22))]),
    h("div", { class: "phon" }, ipa(dict?.[0] || "")),
    session.show ? h("div", { class: "answer" }, [
      h("div", {}, sensesOf(dict?.[1] || "")[0] ? `${sensesOf(dict[1])[0].pos} ${sensesOf(dict[1])[0].zh}` : ""),
      source ? h("p", { class: "src", lang: "en" }, markWord(source.sentenceText, source.surface || entry.key)) : null,
      cited ? h("p", { class: "cite cap t3" }, `《${cited.title}》· ${when}`) : null,
      h("div", { class: "stage-row" }, [stageDots(stage), h("span", { class: "cap t3" }, `当前间隔 ${INTERVALS[Math.min(stage, 4)] || 1} 天`)]),
    ]) : null,
  ] : [
    h("p", { class: "quote" }, source?.sentenceText || point?.name_zh),
    session.show ? h("div", { class: "answer" }, [h("h3", {}, point?.name_zh), h("p", { class: "pat" }, point?.pattern), h("p", {}, point?.explanation_zh)]) : null,
  ]);
  if (state.settings.autoPlay && entry.type === "word" && !session.played) {
    session.played = true;
    setTimeout(() => speak(entry.key, "en-US"), 0);
  }
  const page = h("div", { class: "session" }, [
    h("header", { class: "reader-top" }, [
      h("button", { type: "button", class: "iconbtn", "aria-label": "退出复习", onClick: () => { session = null; go("/review"); } }, icon("x", 22)),
      h("div", { class: "bar", style: "width:40%" }, h("span", { style: `transform:scaleX(${session.index / session.queue.length})` })),
      h("span", { class: "cap t3 num" }, `${session.index + 1} / ${session.queue.length}`),
    ]),
    card,
    h("div", { class: "ops-bar" }, session.show ? h("div", { class: "ops" }, [
      gradeButton("forgot", "x", "忘了", "1 天"),
      gradeButton("vague", "minus", "模糊", `${INTERVALS[Math.min(stage, 4)]} 天`),
      gradeButton("remember", "check", "记得", nextInterval(stage, "remember") ? `${nextInterval(stage, "remember")} 天` : "掌握", true),
    ]) : h("button", { class: "showans", type: "button", "data-action": "show", onClick: () => { session.show = true; session.reveal = true; draw(); } }, [icon("eye", 20), "显示答案"])),
  ]);
  return shell(page, { tabs: false, bare: true, fill: true });
}

function stageDots(stage) {
  const reached = Math.max(0, Math.min(5, stage || 0));
  return h("span", { class: "stages", "aria-label": `第 ${reached} 阶段，共 5 阶段` }, [0, 1, 2, 3, 4].map((index) => h("i", { class: index < reached ? "on" : "" })));
}

function markWord(text, word) {
  if (!text || !word) return text || "";
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(text).match(new RegExp(`(^|[^A-Za-z])(${escaped})(?=[^A-Za-z]|$)`, "i"));
  if (!match) return text;
  const at = match.index + match[1].length;
  return h("span", {}, [text.slice(0, at), h("mark", {}, text.slice(at, at + match[2].length)), text.slice(at + match[2].length)]);
}

function gradeButton(result, name, label, hint, accent) {
  return h("div", {}, [
    h("button", { type: "button", class: accent ? "remember" : "", "data-result": result, onClick: () => answer(result) }, [icon(name, 20), label]),
    h("small", {}, hint),
  ]);
}

function answer(result) {
  if (!session || answering) return;
  answering = true;
  const entry = session.queue[session.index];
  const card = document.querySelector(".rcard");
  card?.classList.add("is-leaving");
  setTimeout(() => {
    if (!entry.replay) {
      gradeItem(state, entry, result);
      session.stats[result] += 1;
      persist();
      if (result === "forgot") session.queue.push({ ...entry, replay: true });
    }
    session.index += 1;
    session.show = false;
    session.played = false;
    answering = false;
    draw();
  }, 200);
}

function renderSessionEnd() {
  const page = h("div", { class: "center" }, [
    icon("check", 32),
    h("h1", {}, "复习完成"),
    h("p", {}, `记得 ${session.stats.remember} · 模糊 ${session.stats.vague} · 忘了 ${session.stats.forgot}`),
    primary("返回", () => { session = null; go("/review"); }, { block: true }),
  ]);
  return shell(page, { tabs: false, bare: true });
}

function renderSchedule() {
  const push = nextPush(state.schedule);
  const schedule = state.schedule;
  const page = h("div", {}, [
    h("header", { class: "reader-top simple" }, [
      h("button", { type: "button", class: "iconbtn", "aria-label": "返回", onClick: () => go("/me") }, icon("chevron-left", 24)),
      h("div", { style: "text-align:center;font-weight:600" }, "推送设置"),
      h("span", { class: "save-ind", role: "status", "aria-label": "已保存" }, icon("check", 20)),
    ]),
    h("div", { class: "summary" }, [
      icon("calendar", 24),
      h("div", {}, [h("p", { style: "font-weight:600" }, schedule.paused ? "已暂停" : `下次推送 ${push ? push.label : ""}`), h("p", { class: "t2" }, `${schedule.perPush} 篇 · 每周 ${weekCount(schedule)} 篇`)]),
    ]),
    h("div", { class: "section" }, "频率"),
    h("div", { class: "seg" }, [
      h("button", { type: "button", class: schedule.mode === "daily" ? "is-on" : "", onClick: () => setSchedule({ mode: "daily" }) }, "每天"),
      h("button", { type: "button", class: schedule.mode === "weekdays" ? "is-on" : "", onClick: () => setSchedule({ mode: "weekdays" }) }, "指定星期"),
    ]),
    schedule.mode === "weekdays" ? h("div", { class: "days" }, [1, 2, 3, 4, 5, 6, 7].map((day) => h("button", {
      type: "button", class: "day" + (schedule.weekdays.includes(day) ? " is-on" : ""), "aria-label": weekdayName(day), "aria-pressed": schedule.weekdays.includes(day) ? "true" : "false",
      onClick: () => toggleDay(day),
    }, "周".includes("周") ? ["一", "二", "三", "四", "五", "六", "日"][day - 1] : ""))) : null,
    h("div", { class: "section" }, "时间与数量"),
    h("div", { class: "setrow" }, [icon("clock", 22), "时间", h("span", { class: "num", style: "margin-left:auto" }, schedule.timeLocal), icon("chevron-right", 18)]),
    h("div", { class: "setrow" }, [icon("book-open", 22), "每次篇数", h("span", { class: "stepper" }, [
      h("button", { type: "button", disabled: schedule.perPush <= 1, onClick: () => setSchedule({ perPush: schedule.perPush - 1 }) }, "−"),
      h("b", { class: "num" }, String(schedule.perPush)),
      h("button", { type: "button", disabled: schedule.perPush >= 3, onClick: () => setSchedule({ perPush: schedule.perPush + 1 }) }, "+"),
    ])]),
    h("div", { class: "section" }, "渠道"),
    h("div", { class: "setrow" }, [icon("mail", 22), h("div", {}, ["邮件", h("div", { class: "cap t3" }, state.profileEmail || "未登录")]), switchBtn(schedule.channels.includes("email"), () => toggleChannel("email"))]),
    h("div", { class: "setrow is-muted" }, [icon("bell", 22), h("div", {}, ["浏览器通知", h("div", { class: "cap" }, "即将支持")]), h("button", { class: "switch", disabled: true, "aria-disabled": "true", type: "button" }, h("i"))]),
    h("div", { class: "setrow split" }, [icon("pause", 22), "暂停推送", switchBtn(schedule.paused, () => setSchedule({ paused: !schedule.paused }))]),
    h("p", { class: "cap t3" }, "时区：北京时间（UTC+8）"),
  ]);
  return shell(page, { tabs: false, bare: true });
}

function setSchedule(patch) {
  if (patch.perPush && (patch.perPush < 1 || patch.perPush > 3)) return;
  state.schedule = { ...state.schedule, ...patch };
  persist();
  draw();
}

function toggleDay(day) {
  const days = new Set(state.schedule.weekdays);
  if (days.has(day)) { if (days.size === 1) return; days.delete(day); } else days.add(day);
  setSchedule({ weekdays: [...days].sort() });
}

function toggleChannel(channel) {
  const channels = new Set(state.schedule.channels);
  if (channels.has(channel) && channels.size === 1) return;
  if (channels.has(channel)) channels.delete(channel); else channels.add(channel);
  setSchedule({ channels: [...channels] });
}

function switchBtn(on, onClick) {
  return h("button", { type: "button", class: "switch" + (on ? " is-on" : ""), role: "switch", "aria-checked": on ? "true" : "false", onClick }, h("i"));
}

function renderMe() {
  const dueWords = Object.keys(state.words).length;
  const grammar = Object.values(state.grammar).filter((item) => item.pointId).length;
  const read = Object.values(state.progress).filter((item) => item.max >= 0.95).length;
  const letter = (state.profileEmail || "?").slice(0, 1).toUpperCase();
  const sizes = [17, 19, 21, 23];
  const page = h("div", {}, [
    h("div", { class: "account" }, [
      h("div", { class: "avatar" }, letter),
      h("div", {}, [h("div", {}, state.profileEmail || "未登录"), h("span", { class: "pill" }, state.draftLevel)]),
    ]),
    h("div", { class: "stats" }, [
      h("div", {}, [h("b", { class: "num" }, String(dueWords)), h("span", { class: "cap t3" }, "词")]),
      h("div", {}, [h("b", { class: "num" }, String(grammar)), h("span", { class: "cap t3" }, "语法")]),
      h("div", {}, [h("b", { class: "num" }, String(read)), h("span", { class: "cap t3" }, "已读")]),
    ]),
    h("div", { class: "group-label" }, "学习"),
    h("button", { class: "setrow", type: "button", onClick: () => go("/me/schedule") }, [icon("calendar-clock", 22), "推送设置", h("span", { class: "cap t3", style: "margin-left:auto" }, scheduleSummary(state.schedule))]),
    h("div", { class: "setrow" }, [icon("signal", 22), "等级", h("span", { class: "cap t3", style: "margin-left:auto" }, state.draftLevel)]),
    h("div", { class: "setrow" }, [icon("tags", 22), "兴趣主题", h("span", { class: "cap t3", style: "margin-left:auto" }, (state.profileTopics || []).join("、"))]),
    h("div", { class: "group-label" }, "阅读"),
    h("div", { class: "setrow" }, ["字号", h("span", { class: "stepper" }, [
      h("button", { type: "button", "aria-label": "减小字号", disabled: state.settings.fontSize <= 17, onClick: () => stepSize(-1, sizes) }, "A−"),
      h("b", { class: "num" }, String(state.settings.fontSize)),
      h("button", { type: "button", "aria-label": "增大字号", disabled: state.settings.fontSize >= 23, onClick: () => stepSize(1, sizes) }, "A+"),
    ])]),
    h("div", { class: "setrow" }, ["主题", h("span", { class: "choice-inline" }, [
      ["system", "跟随系统"],
      ["light", "浅色"],
      ["dark", "深色"],
    ].map(([id, label]) => h("button", { type: "button", class: state.settings.theme === id ? "is-on" : "", "aria-label": label, onClick: () => { state.settings.theme = id; persist(); applyTheme(); draw(); } }, label)))]),
    h("div", { class: "setrow" }, ["显示已学标记", switchBtn(state.settings.showMarks, () => { state.settings.showMarks = !state.settings.showMarks; persist(); draw(); })]),
    h("div", { class: "setrow" }, ["查词自动保存", switchBtn(state.settings.autoSave, () => { state.settings.autoSave = !state.settings.autoSave; persist(); draw(); })]),
    h("div", { class: "setrow" }, ["发音默认", h("span", { class: "choice-inline" }, [
      ["us", "美"],
      ["uk", "英"],
    ].map(([id, label]) => h("button", { type: "button", class: state.settings.pronunciation === id ? "is-on" : "", onClick: () => { state.settings.pronunciation = id; persist(); draw(); } }, label)))]),
    h("div", { class: "group-label" }, "复习"),
    h("div", { class: "setrow" }, ["每次上限", h("span", { class: "choice-inline" }, [10, 20, 30].map((cap) => h("button", { type: "button", class: state.settings.sessionCap === cap ? "is-on" : "", onClick: () => { state.settings.sessionCap = cap; persist(); draw(); } }, String(cap))))]),
    h("div", { class: "setrow" }, ["自动播放发音", switchBtn(state.settings.autoPlay, () => { state.settings.autoPlay = !state.settings.autoPlay; persist(); draw(); })]),
    h("div", { class: "group-label" }, "数据"),
    h("button", { class: "setrow", type: "button", onClick: exportLibrary }, [icon("download", 22), "导出知识库"]),
    h("div", { class: "group-label" }, "账号"),
    h("button", { class: "setrow", type: "button", onClick: () => { state = freshState(); persist(); go("/welcome"); } }, [icon("log-out", 22), "退出登录"]),
    h("button", { class: "setrow danger", type: "button", onClick: () => { deleteOpen = true; deleteCode = ""; deleteError = ""; draw(); } }, [icon("trash-2", 22), "删除账号"]),
    h("div", { class: "group-label" }, "关于"),
    h("div", { class: "setrow" }, ["版本", h("span", { class: "cap t3", style: "margin-left:auto" }, "0.1.0")]),
    h("button", { class: "setrow", type: "button", onClick: () => go("/me/privacy") }, ["隐私政策", icon("chevron-right", 18)]),
    deleteOpen ? deleteSheet() : null,
  ]);
  return shell(page);
}

function stepSize(direction, sizes) {
  const index = Math.max(0, sizes.indexOf(state.settings.fontSize));
  const next = sizes[index + direction];
  if (!next) return;
  state.settings.fontSize = next;
  persist();
  draw();
}

function exportLibrary() {
  const words = Object.values(state.words);
  const payload = { words: state.words, grammar: state.grammar, exportedAt: new Date().toISOString() };
  downloadFile("deepstudy.json", JSON.stringify(payload, null, 2), "application/json");
  const lines = ["lemma,savedAt,stage,dueOn,gloss"];
  const dict = dictionary();
  for (const item of words) {
    const gloss = (dict?.e?.[item.lemma]?.[1] || "").replaceAll(",", "、");
    lines.push([item.lemma, item.savedAt, item.stage, item.dueOn || "", gloss].map(csvCell).join(","));
  }
  downloadFile("deepstudy.csv", lines.join("\n"), "text/csv");
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function downloadFile(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function deleteSheet() {
  return h("div", {}, [
    h("div", { class: "scrim", onClick: () => { deleteOpen = false; draw(); } }),
    h("div", { class: "sheet", role: "dialog", "aria-modal": "true" }, [
      h("div", { class: "handle" }),
      h("h2", {}, "删除账号"),
      h("p", { class: "t2" }, "输入邮箱验证码后，本机的学习数据会被清除。"),
      h("input", { class: "field", inputmode: "numeric", maxlength: "6", "aria-label": "验证码", value: deleteCode, onInput: (event) => { deleteCode = event.target.value; } }),
      deleteError ? h("p", { class: "err" }, deleteError) : null,
      h("div", { class: "sheet-foot" }, [
        h("button", { type: "button", class: "ghost", onClick: () => { deleteOpen = false; draw(); } }, "取消"),
        h("button", { type: "button", class: "danger", onClick: confirmDelete }, "删除"),
      ]),
    ]),
  ]);
}

function confirmDelete() {
  if (deleteCode.trim() !== DEMO_CODE) { deleteError = "验证码不正确"; draw(); return; }
  deleteOpen = false;
  state = freshState();
  persist();
  go("/welcome");
}

function renderPrivacy() {
  const page = h("div", {}, [
    h("header", { class: "reader-top simple" }, [
      h("button", { type: "button", class: "iconbtn", "aria-label": "返回", onClick: () => go("/me") }, icon("chevron-left", 24)),
      h("div", { style: "text-align:center;font-weight:600" }, "隐私政策"),
      h("span"),
    ]),
    h("p", {}, "DeepStudy 演示版把等级、推送选择、生词、语法和复习进度存在这台浏览器里，不会上传到服务器。"),
    h("p", {}, "导出知识库会把词条和语法下载为 JSON 与 CSV。删除账号会清除本机数据，不能恢复。"),
    h("p", { class: "t2" }, "文章摘自 Simple English Wikipedia，采用 CC BY-SA 4.0。正文页脚有来源、许可和原文链接。"),
  ]);
  return shell(page, { tabs: false, bare: true });
}

function renderWelcome() {
  const step = state.step || 0;
  let body;
  if (step === 0) {
    body = h("div", {}, [
      h("h1", {}, "选择等级"),
      ...LEVELS.map((level) => h("button", { type: "button", class: "choice" + (state.draftLevel === level.id ? " is-on" : ""), onClick: () => { state.draftLevel = level.id; persist(); draw(); } }, [h("span", {}, level.id), h("span", { class: "t3" }, level.cefr), state.draftLevel === level.id ? icon("check", 18) : null])),
    ]);
  } else if (step === 1) {
    body = h("div", {}, [
      h("h1", {}, "选择主题"),
      h("div", { class: "chips" }, TOPICS.map((topic) => h("button", { type: "button", class: "chip" + (state.draftTopics.includes(topic) ? " is-on" : ""), onClick: () => toggleTopic(topic) }, topic))),
    ]);
  } else if (step === 2) {
    body = h("div", {}, [h("h1", {}, "推送频率"), h("p", { class: "t2" }, "默认周三、周日 08:00，每次 2 篇，邮件。可在完成后修改。")]);
  } else {
    body = h("div", {}, [
      h("h1", {}, "邮箱登录"),
      h("input", { class: "field", type: "email", value: state.email || "", "aria-label": "邮箱", onInput: (event) => { state.email = event.target.value; } }),
      h("div", { class: "codes" }, [0, 1, 2, 3, 4, 5].map((index) => h("input", { class: "code" + (state.loginError ? " bad" : ""), "data-code": index, inputmode: "numeric", maxlength: "1", "aria-label": `验证码第${index + 1}位`, onInput: (event) => onCode(event, index) }))),
      state.loginError ? h("p", { class: "err" }, state.loginError) : null,
      h("button", { class: "textbtn", type: "button", onClick: sendCode }, "发送验证码"),
      h("p", { class: "cap t3" }, "演示不发信。验证码 " + DEMO_CODE),
    ]);
  }
  const page = h("div", {}, [
    h("header", { class: "top" }, [
      step ? h("button", { type: "button", class: "iconbtn", "aria-label": "返回", onClick: () => { state.step -= 1; persist(); draw(); } }, icon("chevron-left", 24)) : h("span"),
      h("span", { class: "dots" }, [0, 1, 2, 3].map((index) => h("i", { class: index === step ? "is-on" : "" }))),
    ]),
    body,
    h("div", { class: "foot" }, primary(step === 3 ? "完成" : "继续", nextStep, { block: true, disabled: step === 1 && state.draftTopics.length === 0 })),
  ]);
  return shell(page, { tabs: false, bare: true });
}

function toggleTopic(topic) {
  const topics = new Set(state.draftTopics);
  if (topics.has(topic)) topics.delete(topic);
  else if (topics.size < 6) topics.add(topic);
  state.draftTopics = [...topics];
  persist();
  draw();
}

function sendCode() {
  state.codeSentAt = Date.now();
  state.loginError = "";
  persist();
}

function onCode(event, index) {
  const inputs = [...document.querySelectorAll("[data-code]")];
  if (event.target.value && inputs[index + 1]) inputs[index + 1].focus();
  const code = inputs.map((input) => input.value).join("");
  if (code.length === 6) {
    if (code !== DEMO_CODE) {
      state.loginError = "验证码不正确";
      persist();
      draw();
      return;
    }
    finishWelcome();
  }
}

function nextStep() {
  if (state.step < 3) { state.step += 1; persist(); draw(); return; }
  finishWelcome();
}

function finishWelcome() {
  state.onboarded = true;
  state.profileEmail = state.email || "mei@example.com";
  state.profileTopics = state.draftTopics.length ? state.draftTopics : ["生活"];
  const picked = articles.filter((article) => article.level === cefrOf(state.draftLevel)).slice(0, state.schedule.perPush);
  (picked.length ? picked : articles.slice(0, state.schedule.perPush)).forEach((article) => state.delivered.push({ articleId: article.id, deliveredAt: new Date().toISOString() }));
  persist();
  go("/today");
}

function draw() {
  applyTheme();
  closePop(false);
  if (!sheet) closeSheet(false);
  if (!toolbar) document.querySelector(".toolbar")?.remove();
  if (!state.onboarded && appPathname() !== "/welcome") {
    history.replaceState({}, "", withBase("/welcome"));
  }
  const { parts } = route();
  let view;
  if (!state.onboarded || parts[0] === "welcome") view = renderWelcome();
  else if (parts[0] === "read" && parts[2] === "done") view = renderDone(parts[1]);
  else if (parts[0] === "read") view = renderRead(parts[1]);
  else if (parts[0] === "archive") view = renderArchive();
  else if (parts[0] === "kb" && parts[1] === "word") view = renderWord(decodeURIComponent(parts[2] || ""));
  else if (parts[0] === "kb" && parts[1] === "grammar") view = renderWord(parts[2]);
  else if (parts[0] === "kb") view = renderKb();
  else if (parts[0] === "review" && parts[1] === "session") view = renderSession();
  else if (parts[0] === "review") view = renderReviewHome();
  else if (parts[0] === "me" && parts[1] === "schedule") view = renderSchedule();
  else if (parts[0] === "me" && parts[1] === "privacy") view = renderPrivacy();
  else if (parts[0] === "me") view = renderMe();
  else view = renderToday();
  app.replaceChildren(view);
  window.scrollTo(0, 0);
}

window.addEventListener("popstate", draw);

export async function start() {
  if (appPathname() === "/") history.replaceState({}, "", withBase(state.onboarded ? "/today" : "/welcome"));
  const fonts = document.fonts;
  if (fonts?.load) {
    await Promise.race([
      Promise.all([
        fonts.load('400 19px "Source Serif 4"'),
        fonts.load('600 28px "Source Serif 4"'),
      ]),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  }
  if (window.speechSynthesis) window.speechSynthesis.addEventListener("voiceschanged", () => { if (pop) paintPop(false); });
  draw();
}

export { seedDemo, KEY, articles };
