const KEY = "deepstudy.v1";

function pad(value) {
  return String(value).padStart(2, "0");
}

export function todayISO(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return todayISO(date);
}

function seed() {
  const today = todayISO();
  return {
    version: 1,
    theme: "light",
    user: null,
    pendingEmail: "",
    codeSent: false,
    push: { emailEnabled: false, hour: 8 },
    progress: {},
    words: [
      {
        lemma: "tortoise",
        surface: "Tortoise",
        articleId: "the-hare-and-the-tortoise",
        context: "the short feet and slow pace of the Tortoise",
      },
      {
        lemma: "hare",
        surface: "hare",
        articleId: "the-hare-and-the-tortoise",
        context: "A hare one day ridiculed the short feet and slow pace",
      },
      {
        lemma: "steady",
        surface: "steady",
        articleId: "the-hare-and-the-tortoise",
        context: "a slow but steady pace straight to the end",
      },
      {
        lemma: "pace",
        surface: "pace",
        articleId: "the-hare-and-the-tortoise",
        context: "the short feet and slow pace of the Tortoise",
      },
    ],
    grammarSaved: [
      {
        id: "the-fox-and-the-grapes:0",
        articleId: "the-fox-and-the-grapes",
        title: "The Fox and the Grapes",
        sentence: "A famished fox saw some clusters of ripe black grapes hanging from a trellised vine.",
        explanation: "saw 是 see 的过去式。狐狸看见的东西直接放在 saw 后面，不需要介词。",
      },
    ],
    review: {
      tortoise: { due: today, box: 0 },
      hare: { due: today, box: 0 },
      steady: { due: today, box: 1 },
      pace: { due: today, box: 0 },
    },
    flipped: false,
  };
}

export function loadState() {
  const base = seed();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      localStorage.setItem(KEY, JSON.stringify(base));
      return base;
    }
    const saved = JSON.parse(raw);
    return {
      ...base,
      ...saved,
      push: { ...base.push, ...(saved.push || {}) },
      progress: saved.progress || {},
      words: Array.isArray(saved.words) ? saved.words : base.words,
      grammarSaved: Array.isArray(saved.grammarSaved) ? saved.grammarSaved : base.grammarSaved,
      review: saved.review && typeof saved.review === "object" ? saved.review : base.review,
    };
  } catch {
    return base;
  }
}

export function saveState(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}
