export const POINTS = {
  "present-perfect-continuous": {
    id: "present-perfect-continuous",
    name_zh: "现在完成进行时",
    pattern: "have / has been + doing",
    level: "B1",
    explanation_zh: "表示动作从过去开始，持续到现在，常与 since、for 连用。",
    examples: ["I have been waiting for an hour."],
  },
  "present-perfect": {
    id: "present-perfect",
    name_zh: "现在完成时",
    pattern: "have / has + past participle",
    level: "B1",
    explanation_zh: "表示过去发生、和现在有关的动作或状态。",
    examples: ["She has lived here for ten years."],
  },
  "past-simple": {
    id: "past-simple",
    name_zh: "一般过去时",
    pattern: "verb-ed / irregular past",
    level: "A2",
    explanation_zh: "表示过去某个时间发生并已结束的动作。",
    examples: ["They walked to the station."],
  },
  "passive": {
    id: "passive",
    name_zh: "被动语态",
    pattern: "be + past participle",
    level: "B1",
    explanation_zh: "主语是动作的承受者，by 后面可以写出动作的发出者。",
    examples: ["The book was written in 1920."],
  },
  "concession": {
    id: "concession",
    name_zh: "让步状语从句",
    pattern: "although / though + clause",
    level: "B1",
    explanation_zh: "although 引导让步，主句说的是相反的结果。",
    examples: ["Although it rained, they went out."],
  },
  "relative": {
    id: "relative",
    name_zh: "定语从句",
    pattern: "noun + who / which / that + clause",
    level: "B1",
    explanation_zh: "who、which、that 把从句接到名词上，用来补充说明。",
    examples: ["The city that we visited is old."],
  },
  "to-infinitive": {
    id: "to-infinitive",
    name_zh: "不定式作目的或宾语",
    pattern: "to + verb",
    level: "A2",
    explanation_zh: "to 加动词原形，可以表示目的，也可以做某些动词的宾语。",
    examples: ["She stopped to rest."],
  },
};

const VERB = /^(be|am|is|are|was|were|been|being|have|has|had|do|does|did|can|could|will|would|may|might|must|shall|should)$/;

export function analyzeSentence(sentence) {
  const text = sentence.text;
  const stored = sentence.analysis;
  if (stored) return stored;
  const ppc = text.match(/\b((?:have|has) been [a-z]+ing)\b/i);
  if (ppc) return built(text, ppc[1], "谓", POINTS["present-perfect-continuous"]);
  const pp = text.match(/\b((?:have|has) (?!been\b)[a-z]+(?:ed|en|own|ne|de))\b/i);
  if (pp) return built(text, pp[1], "谓", POINTS["present-perfect"]);
  const passive = text.match(/\b((?:is|are|was|were|be) [a-z]+ed)\b/i);
  if (passive) return built(text, passive[1], "谓", POINTS.passive);
  const although = text.match(/\b(although|though)\b/i);
  if (although) return built(text, although[1], "状", POINTS.concession);
  const rel = text.match(/\b(who|which|that)\b/i);
  if (rel) return built(text, rel[1], "定", POINTS.relative);
  return { translation: "", highlight: "", parts: heuristic(sentence), points: text.match(/\bto [a-z]+\b/i) ? [POINTS["to-infinitive"]] : [POINTS["past-simple"]] };
}

function built(text, highlight, role, point) {
  const idx = text.toLowerCase().indexOf(highlight.toLowerCase());
  const before = text.slice(0, idx).trim();
  const after = text.slice(idx + highlight.length).trim().replace(/[.?!]$/, "");
  const parts = [];
  if (before) parts.push({ text: before, role: "主" });
  parts.push({ text: highlight, role, key: true });
  if (after) parts.push({ text: after, role: role === "谓" ? "状" : "谓" });
  return { translation: "", highlight, parts, points: [point] };
}

function heuristic(sentence) {
  const words = sentence.tokens.filter((token) => token.click);
  const verbAt = words.findIndex((token) => VERB.test(token.lemma) || /ed$|ing$/.test(token.t.toLowerCase()));
  if (verbAt < 0) return [{ text: sentence.text, role: "主" }];
  const subject = words.slice(0, verbAt).map((token) => token.t).join(" ");
  const verb = words[verbAt].t;
  const rest = words.slice(verbAt + 1).map((token) => token.t).join(" ");
  return [
    subject && { text: subject, role: "主" },
    { text: verb, role: "谓", key: true },
    rest && { text: rest, role: "宾" },
  ].filter(Boolean);
}
