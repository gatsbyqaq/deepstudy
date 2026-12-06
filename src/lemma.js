const CONTRACTIONS = {
  "can't": "can",
  "won't": "will",
  "shan't": "shall",
};

const REL_LABELS = {
  p: "过去式",
  d: "过去分词",
  i: "现在分词",
  3: "第三人称单数",
  r: "比较级",
  t: "最高级",
  s: "复数",
};

export function normalize(surface) {
  let word = String(surface || "")
    .toLowerCase()
    .replace(/’/g, "'");
  if (CONTRACTIONS[word]) return CONTRACTIONS[word];
  word = word.replace(/n't$/, "");
  word = word.replace(/'(s|ve|re|ll|d|m)$/, "");
  word = word.replace(/[^a-z]/g, "");
  return word;
}

export function suffixCandidates(word) {
  const out = [];
  const push = (value) => {
    if (value && value !== word && value.length >= 2 && !out.includes(value)) {
      out.push(value);
    }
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
  return out;
}

export function relLabel(code) {
  if (!code || code === "suffix") return code === "suffix" ? "按词尾推测的原形" : "";
  const parts = [...code].map((char) => REL_LABELS[char]).filter(Boolean);
  return parts.join(" / ");
}

// Lookup order, following ECDICT's own guidance (database first, suffix second):
// 1. exchange map (0: lemma, or p/d/i/3/r/t/s on the headword)
// 2. the word itself, when it is a headword
// 3. suffix candidates, and only when the candidate is a headword
// Comparative -er/-est are left to the exchange map so "teacher" is not cut to "teach".
export function analyze(surface, entries, lemmas) {
  const word = normalize(surface);
  const mapped = lemmas[word];
  let lemma = word;
  let rel = "";
  let via = "surface";
  if (mapped) {
    lemma = mapped[0];
    rel = mapped[1] || "";
    via = "exchange";
  } else if (entries[word]) {
    lemma = word;
    via = "headword";
  } else {
    for (const candidate of suffixCandidates(word)) {
      if (entries[candidate]) {
        lemma = candidate;
        via = "suffix";
        rel = "suffix";
        break;
      }
    }
  }
  const base = entries[lemma];
  const own = entries[word];
  return {
    word,
    lemma,
    rel,
    via,
    phonetic: (base && base[0]) || (own && own[0]) || "",
    translation: (base && base[1]) || (own && own[1]) || "",
  };
}
