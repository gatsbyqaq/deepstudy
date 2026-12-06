export const INTERVALS = [1, 3, 7, 14, 30];

export function studyDate(now = new Date()) {
  const date = new Date(now);
  if (date.getHours() < 4) date.setDate(date.getDate() - 1);
  return iso(date);
}

export function iso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return iso(date);
}

export function groupKey(savedAt, today = studyDate()) {
  if (!savedAt) return "更早";
  const day = studyDate(new Date(savedAt));
  if (day === today) return "今天";
  if (day === addDays(today, -1)) return "昨天";
  const start = mondayOf(today);
  if (day >= start && day < today) return "本周";
  return "更早";
}

function mondayOf(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return iso(date);
}

export function formatMonthDay(isoDate) {
  if (!isoDate) return "";
  const [, m, d] = isoDate.split("-");
  return `${Number(m)}月${Number(d)}日`;
}

export function dueLabel(dueOn, today = studyDate()) {
  if (!dueOn) return "";
  if (dueOn === today) return "今天";
  if (dueOn === addDays(today, 1)) return "明天";
  const [y1, m1, d1] = dueOn.split("-").map(Number);
  const [y2, m2, d2] = today.split("-").map(Number);
  const diff = Math.round((new Date(y1, m1 - 1, d1) - new Date(y2, m2 - 1, d2)) / 86400000);
  if (diff > 1) return `${diff} 天后`;
  if (diff < 0) return "今天";
  return formatMonthDay(dueOn);
}

export function nextInterval(stage, result) {
  if (result === "forgot") return 1;
  if (result === "vague") return INTERVALS[Math.min(stage, 4)];
  const next = stage + 1;
  if (next >= 5) return null;
  return INTERVALS[next];
}

export function applyResult(item, result, today = studyDate()) {
  const next = { ...item };
  if (result === "remember") {
    next.stage = (item.stage || 0) + 1;
    next.reps = (item.reps || 0) + 1;
    if (next.stage >= 5) {
      next.stage = 5;
      next.status = "mastered";
      next.dueOn = null;
    } else {
      next.status = "learning";
      next.dueOn = addDays(today, INTERVALS[next.stage]);
    }
  } else if (result === "vague") {
    const stage = item.stage || 0;
    next.stage = stage;
    next.reps = (item.reps || 0) + 1;
    next.status = "learning";
    next.dueOn = addDays(today, INTERVALS[stage]);
  } else {
    next.stage = 0;
    next.lapses = (item.lapses || 0) + 1;
    next.reps = (item.reps || 0) + 1;
    next.status = "learning";
    next.dueOn = addDays(today, 1);
  }
  next.lastResult = result;
  next.lastReviewedAt = new Date().toISOString();
  return next;
}

export function regressOnLookup(item, today = studyDate()) {
  const next = { ...item };
  if (item.status === "mastered") {
    next.status = "learning";
    next.stage = 4;
  } else {
    next.stage = Math.max((item.stage || 0) - 1, 0);
    next.status = "learning";
  }
  next.dueOn = addDays(today, INTERVALS[next.stage] || 1);
  return next;
}
