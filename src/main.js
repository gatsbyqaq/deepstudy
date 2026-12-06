import corpus from "./data/articles.json";
import { noteFor } from "./data/grammar.js";
import { analyze, relLabel } from "./lemma.js";
import { dictionary, loadDict } from "./dict.js";
import { speak } from "./speak.js";
import { addDays, loadState, saveState, todayISO } from "./store.js";

const TODAY_ID = "the-hare-and-the-tortoise";
const DEMO_CODE = "246810";
const articles = corpus.articles;

let state = loadState();
let sheet = null;

const app = document.querySelector("#app");
const sheetEl = document.querySelector("#sheet");

function h(tag, attrs = {}, kids = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "onClick") node.addEventListener("click", value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const kid of [].concat(kids)) {
    if (kid == null || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme === "dark" ? "dark" : "light";
}

function parseRoute() {
  const parts = (location.hash.replace(/^#/, "") || "/today").split("/").filter(Boolean);
  if (parts[0] === "read" && parts[1]) return { name: "read", id: decodeURIComponent(parts[1]) };
  if (["catalog", "library", "review", "me"].includes(parts[0])) return { name: parts[0] };
  return { name: "today" };
}

function articleById(id) {
  return articles.find((item) => item.id === id) || null;
}

function featured() {
  return articles.filter((item) => item.featured);
}

function lookup(surface) {
  const dict = dictionary();
  if (!dict) return null;
  return analyze(surface, dict.e, dict.l);
}

function hasWord(info) {
  return state.words.some((item) => item.lemma === info.lemma);
}

function firstSentence(text) {
  const match = String(text).match(/^[\s\S]{12,320}?[.!?]/);
  return match ? match[0] : String(text).slice(0, 180);
}

function tokenFragment(text, paragraph) {
  const fragment = document.createDocumentFragment();
  const pattern = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) fragment.append(text.slice(last, match.index));
    const surface = match[0];
    let end = match.index + surface.length;
    const trailing = text.slice(end).match(/^[.,;:!?)}\]]+/);
    const glue = trailing ? trailing[0] : "";
    end += glue.length;
    const button = h(
      "button",
      {
        type: "button",
        class: "w",
        "data-w": surface,
        onClick: (event) => openWord(event.currentTarget, surface, paragraph),
      },
      surface
    );
    fragment.append(glue ? h("span", { class: "tok" }, [button, glue]) : button);
    last = end;
  }
  if (last < text.length) fragment.append(text.slice(last));
  return fragment;
}

function readingMinutes(article) {
  return Math.max(1, Math.round(article.words / 80));
}

function openWord(button, surface, paragraph) {
  document.querySelectorAll(".w.is-on").forEach((node) => node.classList.remove("is-on"));
  button.classList.add("is-on");
  const route = parseRoute();
  sheet = { kind: "word", surface, paragraph, articleId: route.id };
  paintSheet();
}

function openGrammar(article, key, paragraph) {
  document.querySelectorAll(".w.is-on").forEach((node) => node.classList.remove("is-on"));
  sheet = { kind: "grammar", articleId: article.id, key: String(key), paragraph, title: article.title };
  paintSheet();
}

function closeSheet() {
  sheet = null;
  document.querySelectorAll(".w.is-on").forEach((node) => node.classList.remove("is-on"));
  paintSheet();
}

function persist() {
  saveState(state);
}

function addWord(info, paragraph, articleId) {
  if (!state.words.some((item) => item.lemma === info.lemma)) {
    state.words.unshift({
      lemma: info.lemma,
      surface: info.word,
      articleId,
      context: paragraph.slice(0, 160),
    });
  }
  if (!state.review[info.lemma]) state.review[info.lemma] = { due: todayISO(), box: 0 };
  persist();
  paintSheet();
}

function removeWord(lemma) {
  state.words = state.words.filter((item) => item.lemma !== lemma);
  delete state.review[lemma];
  persist();
  draw();
}

function saveGrammar(entry) {
  if (state.grammarSaved.some((item) => item.id === entry.id)) return;
  state.grammarSaved.unshift(entry);
  persist();
  paintSheet();
}

function dueLemmas() {
  const today = todayISO();
  const seen = new Set();
  return state.words
    .map((item) => item.lemma)
    .filter((lemma) => {
      if (seen.has(lemma)) return false;
      seen.add(lemma);
      const due = state.review[lemma]?.due || today;
      return due <= today;
    })
    .sort();
}

function grade(lemma, remembered) {
  const today = todayISO();
  const current = state.review[lemma] || { due: today, box: 0 };
  if (remembered) {
    current.box = Math.min(2, (current.box || 0) + 1);
    current.due = addDays(today, current.box === 1 ? 2 : 5);
  } else {
    current.box = 0;
    current.due = addDays(today, 1);
  }
  state.review[lemma] = current;
  state.flipped = false;
  persist();
  draw();
}

function nav(name) {
  const items = [
    ["today", "#/today", "今日"],
    ["library", "#/library", "知识库"],
    ["review", "#/review", "复习"],
    ["me", "#/me", "我的"],
  ];
  return h(
    "nav",
    { class: "nav" },
    items.map(([id, href, label]) =>
      h("a", { href, class: name === id || (name === "catalog" && id === "today") ? "is-on" : "" }, label)
    )
  );
}

function topbar(route) {
  if (route.name === "read") {
    const article = articleById(route.id);
    return h("header", { class: "top" }, [
      h("a", { class: "back", href: "#/today" }, "返回"),
      h("span", { class: "demo-pill" }, article ? article.license : "演示"),
    ]);
  }
  return h("header", { class: "top" }, [
    h("a", { class: "brand", href: "#/today" }, "DeepStudy"),
    h("span", { class: "demo-pill" }, "演示模式"),
  ]);
}

function articleLink(article) {
  return h("a", { class: "row", href: "#/read/" + article.id }, [
    h("strong", {}, article.title),
    h("span", {}, `${article.words} 词 · 约 ${readingMinutes(article)} 分钟 · ${article.license}`),
  ]);
}

function renderToday() {
  const article = articleById(TODAY_ID);
  const status = state.progress[article.id] === "done" ? "已读完" : state.progress[article.id] ? "读过" : "未读";
  const others = featured().filter((item) => item.id !== article.id).slice(0, 4);
  return h("div", {}, [
    h("p", { class: "kicker" }, formatDate(new Date()) + " · 今日一文固定为这一篇，方便演示"),
    h("article", { class: "hero" }, [
      h("div", {}, [h("span", { class: "level" }, "CET-4"), h("span", { class: "muted small" }, status)]),
      h("h1", {}, article.title),
      h("p", { class: "muted small" }, `${article.author} · ${article.translator} 译 · ${article.words} 词 · 约 ${readingMinutes(article)} 分钟`),
      h("p", { class: "small" }, `${article.license} · ${article.sourceName}`),
      h("div", { class: "actions" }, [h("a", { class: "primary", href: "#/read/" + article.id }, "开始阅读")]),
    ]),
    h("h2", {}, "精选"),
    h("ul", { class: "list" }, others.map((item) => h("li", {}, articleLink(item)))),
    h("p", {}, h("a", { class: "linkish", href: "#/catalog" }, `文库 · ${articles.length} 篇`)),
  ]);
}

function renderCatalog() {
  const page = h("div", {}, [
    h("h1", {}, "文库"),
    h("p", { class: "muted small" }, "150 篇都来自 Project Gutenberg 第 21 号电子书，公有领域。"),
    h("input", { class: "search", type: "text", placeholder: "搜索标题", "aria-label": "搜索标题" }),
    h("ul", { class: "list" }),
  ]);
  const input = page.querySelector("input");
  const list = page.querySelector("ul");
  const fill = () => {
    const query = input.value.trim().toLowerCase();
    const matched = articles.filter((item) => item.title.toLowerCase().includes(query));
    list.replaceChildren(...matched.map((item) => h("li", {}, articleLink(item))));
  };
  input.addEventListener("input", fill);
  fill();
  return page;
}

function renderRead(route) {
  const article = articleById(route.id);
  if (!article) return h("p", {}, "没有这一篇。");
  if (state.progress[article.id] !== "done") {
    state.progress[article.id] = "read";
    persist();
  }
  const blocks = article.paragraphs.map((paragraph, index) =>
    h("section", {}, [
      h("p", { class: "para" }, tokenFragment(paragraph, paragraph)),
      h("div", { class: "para-tools" }, [
        h(
          "button",
          { type: "button", "data-action": "grammar", "data-key": String(index), onClick: () => openGrammar(article, index, paragraph) },
          "没看懂"
        ),
      ]),
    ])
  );
  const moral = article.moral
    ? h("section", { class: "moral" }, [
        h("span", { class: "tag" }, "寓意"),
        h("p", {}, tokenFragment(article.moral, article.moral)),
        h("div", { class: "para-tools" }, [
          h(
            "button",
            { type: "button", "data-action": "grammar", "data-key": "moral", onClick: () => openGrammar(article, "moral", article.moral) },
            "没看懂"
          ),
        ]),
      ])
    : null;
  return h("article", {}, [
    h("h1", { class: "article-title" }, article.title),
      h("p", { class: "byline" }, [
      `${article.author}，${article.translator} 译。`,
      h("br"),
      article.attribution.replaceAll("’", "'").replaceAll("‘", "'"),
      h("br"),
      h("a", { href: article.sourceUrl, class: "linkish" }, article.sourceName),
    ]),
    ...blocks,
    moral,
    h("div", { class: "actions" }, [
      h(
        "button",
        {
          type: "button",
          class: "primary",
          onClick: () => {
            state.progress[article.id] = "done";
            sheet = null;
            persist();
            location.hash = "#/review";
          },
        },
        state.progress[article.id] === "done" ? "已读完，去复习" : "读完了，去复习"
      ),
    ]),
  ]);
}

function renderLibrary() {
  const dict = dictionary();
  const wordRows = state.words.map((item) => {
    const translation = dict?.e?.[item.lemma]?.[1] || "";
    return h("li", { class: "row" }, [
      h("div", { class: "word-line" }, [
        h("strong", {}, item.surface),
        h("button", { type: "button", class: "text-btn", onClick: () => removeWord(item.lemma) }, "移除"),
      ]),
      h("span", {}, translation || "词典里没有这条释义"),
    ]);
  });
  const notes = state.grammarSaved.map((item) =>
    h("li", { class: "row" }, [h("strong", {}, item.title), h("span", {}, item.sentence), h("span", {}, item.explanation)])
  );
  return h("div", {}, [
    h("h1", {}, "知识库"),
    h("h2", {}, `生词 · ${state.words.length}`),
    state.words.length
      ? h("ul", { class: "list" }, wordRows)
      : h("p", { class: "empty muted" }, "点开文章里的单词，再加入生词。"),
    h("h2", {}, `语法 · ${state.grammarSaved.length}`),
    state.grammarSaved.length
      ? h("ul", { class: "list" }, notes)
      : h("p", { class: "empty muted" }, "在阅读器里点「没看懂」，再收入知识库。"),
  ]);
}

function renderReview() {
  const lemmas = dueLemmas();
  if (!lemmas.length) {
    return h("div", {}, [
      h("h1", {}, "复习"),
      h("p", { class: "empty muted" }, "今天没有到期的卡片。记住了的词会在两天或五天后再出现。"),
    ]);
  }
  const lemma = lemmas[0];
  const entry = state.words.find((item) => item.lemma === lemma);
  const translation = dictionary()?.e?.[lemma]?.[1] || "词典未收录";
  const front = entry?.surface || lemma;
  return h("div", {}, [
    h("p", { class: "kicker" }, `第 1 / ${lemmas.length} 张今天到期`),
    h(
      "button",
      {
        type: "button",
        class: state.flipped ? "review-card is-back" : "review-card",
        "data-action": "flip",
        onClick: () => {
          state.flipped = !state.flipped;
          draw();
        },
      },
      state.flipped
        ? [h("strong", {}, translation), h("em", {}, "原形 " + lemma)]
        : [h("strong", {}, front), h("em", {}, "点击卡片看释义")]
    ),
    h("div", { class: "two" }, [
      h("button", { type: "button", class: "ghost", "data-action": "again", onClick: () => grade(lemma, false) }, "还不会"),
      h("button", { type: "button", class: "primary", "data-action": "good", onClick: () => grade(lemma, true) }, "记住了"),
    ]),
    h("p", { class: "small muted" }, "还不会：明天再出现。记住了：第一次隔 2 天，之后隔 5 天。这是演示用的间隔，不是某一种记忆算法的完整参数。"),
  ]);
}

function renderMe() {
  const loggedIn = Boolean(state.user?.email);
  return h("div", { class: "stack" }, [
    h("h1", {}, "我的"),
    h("section", { class: "panel stack" }, [
      h("h2", { style: "margin:0" }, "外观"),
      h("div", { class: "two" }, [
        h(
          "button",
          {
            type: "button",
            class: state.theme !== "dark" ? "primary" : "ghost",
            onClick: () => {
              state.theme = "light";
              persist();
              draw();
            },
          },
          "浅色"
        ),
        h(
          "button",
          {
            type: "button",
            class: state.theme === "dark" ? "primary" : "ghost",
            "data-action": "theme-dark",
            onClick: () => {
              state.theme = "dark";
              persist();
              draw();
            },
          },
          "深色"
        ),
      ]),
    ]),
    h("section", { class: "panel stack" }, [
      h("h2", { style: "margin:0" }, "登录"),
      h("p", { class: "small muted" }, "只用邮箱验证码。演示不发真邮件，验证码是 " + DEMO_CODE + "。"),
      loggedIn
        ? h("div", { class: "stack" }, [
            h("p", {}, "已登录 " + state.user.email),
            h(
              "button",
              {
                type: "button",
                class: "ghost",
                onClick: () => {
                  state.user = null;
                  state.codeSent = false;
                  state.pendingEmail = "";
                  persist();
                  draw();
                },
              },
              "退出"
            ),
          ])
        : loginForm(),
      h("p", { class: "err", id: "login-msg" }, state.loginMessage || ""),
    ]),
    h("section", { class: "panel stack", id: "push-settings" }, [
      h("h2", { style: "margin:0" }, "推送"),
      h("p", { class: "small muted" }, "只有两处：邮件，以及站内「今日」页。没有应用通知，也没有微信。"),
      h("label", { class: "switch" }, [
        "邮件提醒",
        h("input", {
          type: "checkbox",
          id: "push-email",
          ...(state.push.emailEnabled ? { checked: true } : {}),
          onClick: (event) => {
            state.push.emailEnabled = event.currentTarget.checked;
            persist();
          },
        }),
      ]),
      h("label", {}, [
        "希望发送的时间",
        h(
          "select",
          {
            id: "push-hour",
            onClick: () => {},
          },
          [7, 8, 12, 18, 21, 22].map((hour) =>
            h("option", { value: String(hour), ...(state.push.hour === hour ? { selected: true } : {}) }, `${hour}:00`)
          )
        ),
      ]),
      h("p", { class: "small muted" }, "选择会留在这台浏览器。正式发信要等后端获批，这次不会发。"),
    ]),
    h("section", { class: "panel" }, [
      h("h2", { style: "margin-top:0" }, "词典与文章"),
      h(
        "p",
        { class: "small muted" },
        "释义来自 ECDICT（MIT，Copyright (c) 2025 Linwei），已裁成考试词和这 150 篇里出现的词。文章是 George Fyler Townsend 翻译的《伊索寓言》，Project Gutenberg 第 21 号，公有领域。"
      ),
    ]),
  ]);
}

function loginForm() {
  const box = h("div", { class: "stack" }, [
    h("label", {}, ["邮箱", h("input", { type: "email", id: "email", placeholder: "you@example.com", value: state.pendingEmail || "" })]),
    h(
      "button",
      {
        type: "button",
        class: "ghost",
        "data-action": "send-code",
        onClick: () => {
          const email = box.querySelector("#email").value.trim();
          state.pendingEmail = email;
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            state.loginMessage = "请填写有效邮箱。";
            draw();
            return;
          }
          state.pendingEmail = email;
          state.codeSent = true;
          state.loginMessage = "演示验证码是 " + DEMO_CODE + "。没有发送邮件。";
          persist();
          draw();
        },
      },
      "发送验证码"
    ),
  ]);
  if (state.codeSent) {
    box.append(
      h("label", {}, ["验证码", h("input", { type: "text", id: "code", inputmode: "numeric", placeholder: "6 位数字" })]),
      h(
        "button",
        {
          type: "button",
          class: "primary",
          "data-action": "verify-code",
          onClick: () => {
            const code = box.querySelector("#code").value.trim();
            if (code !== DEMO_CODE) {
              state.loginMessage = "验证码不对。演示请填 " + DEMO_CODE + "。";
              draw();
              return;
            }
            state.user = { email: state.pendingEmail };
            state.loginMessage = "";
            state.codeSent = false;
            persist();
            draw();
          },
        },
        "登录"
      )
    );
  }
  return box;
}

function formatDate(date) {
  const weeks = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${weeks[date.getDay()]}`;
}

function paintSheet() {
  if (!sheet) {
    sheetEl.hidden = true;
    sheetEl.classList.remove("tall");
    sheetEl.replaceChildren();
    return;
  }
  sheetEl.hidden = false;
  sheetEl.classList.toggle("tall", sheet.kind === "grammar");
  if (sheet.kind === "word") paintWord();
  else paintGrammar();
}

function paintWord() {
  const info = lookup(sheet.surface) || {
    word: sheet.surface.toLowerCase(),
    lemma: sheet.surface.toLowerCase(),
    rel: "",
    via: "surface",
    phonetic: "",
    translation: "",
  };
  const relation =
    info.lemma && info.lemma !== info.word ? `${relLabel(info.rel) || "原形"} · ${info.lemma}` : info.via === "headword" ? "词典词头" : "";
  const saved = hasWord(info);
  sheetEl.replaceChildren(
    h("header", {}, [
      h("h3", {}, info.word),
      h("button", { type: "button", class: "ghost", onClick: closeSheet }, "关闭"),
    ]),
    relation ? h("p", { class: "tag" }, relation) : null,
    h("p", { class: "phonetic" }, info.phonetic ? "音标 " + info.phonetic : "没有音标"),
    h("p", { class: "trans" }, info.translation || "词典未收录。仍可加入生词。"),
    h("div", { class: "actions" }, [
      h(
        "button",
        {
          type: "button",
          class: "ghost",
          "data-action": "speak",
          onClick: async (event) => {
            const status = sheetEl.querySelector("#speak-status");
            status.textContent = "正在找本机语音…";
            status.textContent = await speak(info.word);
            event.currentTarget?.focus?.();
          },
        },
        "发音"
      ),
      h(
        "button",
        {
          type: "button",
          class: "primary",
          "data-action": "save-word",
          onClick: () => addWord(info, sheet.paragraph, sheet.articleId),
        },
        saved ? "已在生词本" : "加入生词"
      ),
    ]),
    h("p", { class: "small muted", id: "speak-status" }, "")
  );
}

function paintGrammar() {
  const note = noteFor(sheet.articleId, sheet.key);
  const sentence = firstSentence(sheet.paragraph);
  const id = sheet.articleId + ":" + sheet.key;
  const saved = state.grammarSaved.some((item) => item.id === id);
  const fallback = {
    tense: "未写",
    structure: "这一段还没有预生成讲解",
    explanation: "演示数据只给精选篇写了讲解。正式环境才会把句子交给国内模型，这次不连接任何密钥。",
    points: [],
  };
  const body = note || fallback;
  sheetEl.replaceChildren(
    h("header", {}, [
      h("div", {}, [h("p", { class: "tag" }, "语法 · 预生成，未调用模型"), h("h3", {}, "没看懂")]),
      h("button", { type: "button", class: "ghost", onClick: closeSheet }, "关闭"),
    ]),
    h("p", { class: "sentence" }, sentence),
    h("p", {}, [h("strong", {}, "时态 "), body.tense]),
    h("p", {}, [h("strong", {}, "结构 "), body.structure]),
    h("p", { class: "trans" }, body.explanation),
    body.points?.length ? h("ul", { class: "points" }, body.points.map((point) => h("li", {}, point))) : null,
    h(
      "button",
      {
        type: "button",
        class: "primary",
        "data-action": "save-grammar",
        onClick: () =>
          saveGrammar({
            id,
            articleId: sheet.articleId,
            title: sheet.title,
            sentence,
            explanation: body.explanation,
          }),
      },
      saved ? "已收入知识库" : "收入知识库"
    )
  );
}

function draw() {
  applyTheme();
  const route = parseRoute();
  const pages = {
    today: renderToday,
    catalog: renderCatalog,
    read: () => renderRead(route),
    library: renderLibrary,
    review: renderReview,
    me: renderMe,
  };
  const page = (pages[route.name] || renderToday)();
  page.dataset.page = route.name;
  app.replaceChildren(h("div", { class: "shell" }, [topbar(route), nav(route.name), h("main", { class: "main" }, page)]));
  const hour = app.querySelector("#push-hour");
  if (hour) {
    hour.value = String(state.push.hour);
    hour.addEventListener("change", () => {
      state.push.hour = Number(hour.value);
      persist();
    });
  }
  paintSheet();
}

window.addEventListener("hashchange", () => {
  sheet = null;
  state.flipped = false;
  draw();
});

loadDict()
  .then(() => draw())
  .catch(() => {
    app.replaceChildren(h("p", { class: "main" }, "词典没有加载。请确认 public/dict.json 在。"));
  });

if (!location.hash) location.hash = "#/today";
