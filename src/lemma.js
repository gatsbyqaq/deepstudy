const REL_LABELS = {
  p: "过去式",
  d: "过去分词",
  i: "现在分词",
  3: "第三人称单数",
  r: "比较级",
  t: "最高级",
  s: "复数",
};

const DET = new Set([
  "a", "an", "the", "this", "that", "these", "those", "my", "your", "his", "her",
  "its", "our", "their", "some", "any", "no", "every", "each",
]);

const PRONOUNS = new Set([
  "i", "you", "he", "she", "it", "we", "they", "who", "what", "that", "there",
]);

export function relLabel(code) {
  if (!code) return "";
  const parts = [...code].map((char) => REL_LABELS[char]).filter(Boolean);
  return parts.join(" / ");
}

export function normalize(surface) {
  return String(surface || "")
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[^a-z']/g, "");
}

export function suffixCandidates(word) {
  const out = [];
  const push = (value) => {
    if (value && value !== word && value.length >= 2 && !out.includes(value)) out.push(value);
  };
  if (word.length < 4) return out;
  if (word.endsWith("ies") && word.length > 4) push(word.slice(0, -3) + "y");
  if (word.endsWith("ves") && word.length > 4) {
    push(word.slice(0, -3) + "f");
    push(word.slice(0, -3) + "fe");
  }
  if (/(ches|shes|sses|xes|zes|oes)$/.test(word)) push(word.slice(0, -2));
  if (word.endsWith("s") && !word.endsWith("ss")) push(word.slice(0, -1));
  if (word.endsWith("ied") && word.length > 4) push(word.slice(0, -3) + "y");
  if (word.endsWith("ed") && word.length > 4) {
    push(word.slice(0, -2));
    push(word.slice(0, -1));
    const stem = word.slice(0, -2);
    if (stem.length >= 3 && stem.at(-1) === stem.at(-2)) push(stem.slice(0, -1));
  }
  if (word.endsWith("ing") && word.length > 5) {
    const stem = word.slice(0, -3);
    push(stem);
    push(stem + "e");
    if (stem.length >= 3 && stem.at(-1) === stem.at(-2)) push(stem.slice(0, -1));
  }
  if (word.endsWith("est") && word.length > 5) {
    push(word.slice(0, -3));
    push(word.slice(0, -2));
    const stem = word.slice(0, -3);
    if (stem.length >= 3 && stem.at(-1) === stem.at(-2)) push(stem.slice(0, -1));
  }
  if (word.endsWith("er") && word.length > 4) {
    push(word.slice(0, -2));
    push(word.slice(0, -1));
    const stem = word.slice(0, -2);
    if (stem.length >= 3 && stem.at(-1) === stem.at(-2)) push(stem.slice(0, -1));
  }
  return out;
}

function ambiguous(word, pos, entries) {
  if (word === "saw") {
    if (pos === "n") return "saw";
    return entries?.see ? "see" : "saw";
  }
  if (word === "leaves") {
    if (pos === "n") return entries?.leaf ? "leaf" : "leaves";
    if (pos === "v") return entries?.leave ? "leave" : "leaves";
    return entries?.leave ? "leave" : "leaves";
  }
  return null;
}

// SPEC §7: irregular map, then part-of-speech, then suffix, and only if the
// candidate is in the dictionary. A surface that is itself a headword is kept
// when it is not in the irregular map, so "teacher" is not cut to "teach".
export function lemmatizeToken(surface, { entries = {}, lemmas = {}, pos = "" } = {}) {
  const word = normalize(surface).replace(/'/g, "");
  if (!word) return word;
  if (word.length === 1 && word !== "a" && word !== "i") return word;
  const special = ambiguous(word, pos, entries);
  if (special && (word === "saw" || word === "leaves")) return special;
  const mapped = lemmas[word];
  if (mapped) return mapped[0];
  if (entries[word]) return word;
  for (const candidate of suffixCandidates(word)) {
    if (entries[candidate]) return candidate;
  }
  return word;
}

export function analyze(surface, entries, lemmas, pos = "") {
  const word = normalize(surface).replace(/'/g, "");
  const lemma = lemmatizeToken(surface, { entries, lemmas, pos });
  const mapped = lemmas[word];
  const rel = mapped && mapped[0] === lemma ? mapped[1] || "" : lemma !== word ? "suffix" : "";
  const base = entries[lemma];
  const own = entries[word];
  return {
    word,
    lemma,
    rel,
    via: mapped ? "exchange" : entries[word] && lemma === word ? "headword" : lemma !== word ? "suffix" : "surface",
    phonetic: (base && base[0]) || (own && own[0]) || "",
    translation: (base && base[1]) || (own && own[1]) || "",
  };
}

function contractionParts(raw) {
  const word = raw.toLowerCase().replace(/’/g, "'");
  const table = {
    "don't": ["do", "n't"],
    "doesn't": ["does", "n't"],
    "didn't": ["did", "n't"],
    "can't": ["can", "n't"],
    "won't": ["will", "n't"],
    "isn't": ["is", "n't"],
    "aren't": ["are", "n't"],
    "wasn't": ["was", "n't"],
    "weren't": ["were", "n't"],
    "haven't": ["have", "n't"],
    "hasn't": ["has", "n't"],
    "hadn't": ["had", "n't"],
    "i'm": ["i", "'m"],
    "you're": ["you", "'re"],
    "we're": ["we", "'re"],
    "they're": ["they", "'re"],
    "i've": ["i", "'ve"],
    "you've": ["you", "'ve"],
    "we've": ["we", "'ve"],
    "they've": ["they", "'ve"],
    "i'll": ["i", "'ll"],
    "you'll": ["you", "'ll"],
    "he'll": ["he", "'ll"],
    "she'll": ["she", "'ll"],
    "we'll": ["we", "'ll"],
    "they'll": ["they", "'ll"],
    "it's": ["it", "'s"],
    "he's": ["he", "'s"],
    "she's": ["she", "'s"],
    "that's": ["that", "'s"],
    "there's": ["there", "'s"],
    "what's": ["what", "'s"],
    "who's": ["who", "'s"],
  };
  return table[word] || null;
}

function clickable(text) {
  const bare = text.replace(/[^A-Za-z]/g, "");
  if (!bare) return false;
  if (bare.length === 1 && !/^[aAiI]$/.test(bare)) return false;
  if (/^\d+$/.test(text)) return false;
  return true;
}

// Mid-sentence capitals (Queens, York, City) are proper names: no lookup, no lemma.
export function isProperNoun(token) {
  if (!token || token.pos === "punct" || token.pos === "gap" || token.pos === "poss") return false;
  if (token.proper) return true;
  if (token.sentenceStart) return false;
  const text = String(token.t || "");
  if (text === "I") return false;
  return /^[A-Z]/.test(text);
}

export function tokenize(text, dict = {}) {
  const entries = dict.entries || dict.e || {};
  const lemmas = dict.lemmas || dict.l || {};
  const re = /[A-Za-z]+(?:['’][A-Za-z]+)?|[—–]|[.,;:!?()“”"']/g;
  const tokens = [];
  let last = 0;
  let sentenceStart = true;
  const raw = String(text);
  const pushGap = (gap) => {
    if (gap) tokens.push({ t: gap, lemma: "", pos: "gap", sp: false, click: false });
  };
  for (const match of raw.matchAll(re)) {
    pushGap(raw.slice(last, match.index));
    const piece = match[0];
    if (/^[—–.,;:!?()“”"']$/.test(piece)) {
      tokens.push({ t: piece, lemma: "", pos: "punct", sp: false, click: false });
      if (/[.!?]/.test(piece)) sentenceStart = true;
      last = match.index + piece.length;
      continue;
    }
    const parts = contractionParts(piece) || splitApostrophe(piece);
    parts.forEach((part, index) => {
      const lower = part.toLowerCase().replace(/’/g, "'");
      const prev = [...tokens].reverse().find((token) => token.click || token.proper);
      let pos = "";
      if ((lower === "saw" || lower === "leaves") && prev && DET.has(prev.lemma)) pos = "n";
      else if (lower === "saw" || lower === "leaves") pos = "v";
      const surface = index === 0 ? matchCase(piece, part) : part;
      const proper = !sentenceStart && surface !== "I" && /^[A-Z]/.test(surface);
      const possessive = lower === "'s" && prev && !PRONOUNS.has(prev.lemma);
      const lemma = possessive || proper ? "" : lower === "n't" ? "not" : lemmatizeToken(part, { entries, lemmas, pos });
      tokens.push({
        t: surface,
        lemma: possessive || proper ? (proper ? lower.replace(/'/g, "") : "") : lemma,
        pos: possessive ? "poss" : pos || "x",
        sp: false,
        click: !proper && !possessive && clickable(part),
        proper,
        sentenceStart,
      });
      sentenceStart = false;
    });
    last = match.index + piece.length;
  }
  pushGap(raw.slice(last));
  return tokens.filter((token) => token.t !== "");
}

function matchCase(original, part) {
  if (original[0] === original[0].toUpperCase()) return part[0].toUpperCase() + part.slice(1);
  return part;
}

function splitApostrophe(piece) {
  const word = piece.replace(/’/g, "'");
  const found = word.match(/^(.*?)('s|'re|'ve|'ll|'d|'m)$/i);
  if (!found) return [piece];
  return [found[1], found[2].toLowerCase()];
}

function retouchSpaces(raw, tokens) {
  let cursor = 0;
  const lower = raw;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const at = lower.indexOf(token.t, cursor);
    if (at < 0) continue;
    if (i > 0) tokens[i - 1].sp = /\s/.test(lower.slice(cursor, at)) || tokens[i - 1].sp;
    cursor = at + token.t.length;
  }
  return tokens.filter((token) => token.t !== "");
}

function quoteKind(text, open) {
  if (text === "“" || text === "‘") return "open";
  if (text === "”" || text === "’") return "close";
  if (text === '"') return open ? "close" : "open";
  return "";
}

// Closing punctuation stays with the previous word. An opening quote stays with the next word.
export function groupTokens(tokens) {
  const groups = [];
  let quoteOpen = false;
  let pending = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.pos === "gap") {
      if (pending.length) groups.push({ kind: "word", parts: pending.splice(0) });
      groups.push({ kind: "gap", parts: [token] });
      continue;
    }
    if (token.pos === "punct") {
      const kind = quoteKind(token.t, quoteOpen);
      if (kind === "open") {
        pending.push(token);
        quoteOpen = true;
        continue;
      }
      if (kind === "close") quoteOpen = false;
      const prev = groups[groups.length - 1];
      if (prev?.kind === "word" && !pending.length) prev.parts.push(token);
      else pending.push(token);
      continue;
    }
    const parts = pending.splice(0);
    parts.push(token);
    while (tokens[index + 1]?.pos === "punct" && quoteKind(tokens[index + 1].t, quoteOpen) !== "open") {
      index += 1;
      if (quoteKind(tokens[index].t, quoteOpen) === "close") quoteOpen = false;
      parts.push(tokens[index]);
    }
    groups.push({ kind: "word", parts });
  }
  if (pending.length) groups.push({ kind: "word", parts: pending });
  return groups;
}

export { DET };
