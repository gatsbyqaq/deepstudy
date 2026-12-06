export function glossText(text) {
  return String(text || "")
    .replace(/,(?=\s*[\u4e00-\u9fff])/g, "、")
    .replace(/、\s+/g, "、");
}

export function splitSenses(translation) {
  if (!translation) return [];
  return glossText(translation).split(/；|\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const match = line.match(/^([a-z]+\.)\s*(.*)$/i);
    return match ? { pos: match[1], zh: match[2] } : { pos: "", zh: line };
  });
}

export function orderSenses(translation, pos = "") {
  const senses = splitSenses(translation);
  if (!senses.length) return { primary: null, rest: [] };
  const want = pos === "n" || pos === "v" ? pos : "";
  let index = 0;
  if (want) {
    const found = senses.findIndex((sense) => sense.pos.toLowerCase().startsWith(want));
    if (found >= 0) index = found;
  }
  return { primary: senses[index], rest: senses.filter((_, item) => item !== index) };
}
