import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { seedDemo, KEY } from "../src/store.js";
import corpus from "../src/data/articles.json" with { type: "json" };

const base = process.env.BASE_URL || "http://127.0.0.1:5173";
const chrome = process.env.CHROME || "/opt/google/chrome/chrome";
const outDir = "/opt/cursor/artifacts/r3b";
fs.mkdirSync(outDir, { recursive: true });
const state = seedDemo(corpus.articles);
const articleId = state.delivered[0].articleId;
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const STEP = 1000 / 30;

function encode(frames, file) {
  const dir = path.join(outDir, ".frames-" + path.basename(file, ".mp4"));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  frames.forEach((buf, index) => fs.writeFileSync(path.join(dir, `f${String(index).padStart(4, "0")}.png`), buf));
  const ffmpeg = spawnSync("ffmpeg", ["-y", "-framerate", "30", "-i", path.join(dir, "f%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(outDir, file)], { stdio: "inherit" });
  fs.rmSync(dir, { recursive: true, force: true });
  if (ffmpeg.status) process.exit(ffmpeg.status);
  const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate,nb_frames,width", "-of", "csv=p=0", path.join(outDir, file)], { encoding: "utf8" });
  console.log(file, probe.stdout.trim(), "frames", frames.length);
}

async function openPage(theme, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 1, timezoneId: "Asia/Shanghai" });
  const saved = structuredClone(state);
  saved.settings.theme = theme;
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(saved)]);
  page.on("pageerror", (error) => console.error(error.message));
  await page.goto(base + "/today", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

function times(duration) {
  const list = [];
  for (let ms = 0; ms < duration; ms += STEP) list.push(Math.round(ms));
  if (list.at(-1) !== duration) list.push(duration);
  return list;
}

async function shotFooter(theme, width, file) {
  const page = await openPage(theme, width);
  await page.goto(base + `/read/${articleId}`);
  const foot = page.locator(".article-foot");
  await foot.scrollIntoViewIfNeeded();
  const info = await page.evaluate(() => {
    const bits = [...document.querySelectorAll(".article-foot .foot-bit")].map((bit) => ({
      top: Math.round(bit.getClientRects()[0].top),
      text: bit.innerText.replace(/\s+/g, ""),
      rects: bit.getClientRects().length,
    }));
    const sep = document.querySelectorAll(".article-foot .sep")[1];
    const prev = sep.previousElementSibling.getBoundingClientRect();
    const next = sep.nextElementSibling.getBoundingClientRect();
    const box = sep.getBoundingClientRect();
    return { bits, gapL: Math.round(box.left - prev.right), gapR: Math.round(next.left - box.right) };
  });
  if (info.bits[1].rects !== 1) throw new Error("footer unit wrapped " + JSON.stringify(info));
  if (!info.bits[1].text.includes("许可") || !info.bits[1].text.includes("原文")) throw new Error("footer text " + JSON.stringify(info));
  if (info.bits[1].top <= info.bits[0].top) throw new Error("footer did not wrap " + JSON.stringify(info));
  if (Math.abs(info.gapL - info.gapR) > 2) throw new Error("middot spacing " + JSON.stringify(info));
  console.log(width, theme, info.bits.map((bit) => bit.text).join(" || "), "gaps", info.gapL, info.gapR);
  await page.screenshot({ path: path.join(outDir, file) });
  await page.close();
}

for (const theme of ["light", "dark"]) {
  await shotFooter(theme, 390, `reader-footer-${theme}.png`);
  await shotFooter(theme, 360, `reader-footer-360-${theme}.png`);
}

async function seek(page, predicate, ms) {
  return page.evaluate(({ predicateSource, ms }) => {
    const match = eval(predicateSource);
    let found = 0;
    for (const anim of document.getAnimations()) {
      if (!match(anim)) continue;
      anim.pause();
      anim.currentTime = ms;
      found += 1;
    }
    document.body.getBoundingClientRect();
    const sheet = document.querySelector(".sheet");
    const scrim = document.querySelector(".scrim");
    return {
      found,
      ty: sheet ? Math.round(new DOMMatrix(getComputedStyle(sheet).transform).m42) : null,
      op: scrim ? Number(Number(getComputedStyle(scrim).opacity).toFixed(3)) : null,
    };
  }, { predicateSource: predicate, ms });
}

const reader = await openPage("light", 390);
await reader.goto(base + `/read/${articleId}`, { waitUntil: "networkidle" });
const sentence = reader.locator(".sentence").nth(1);
const sentenceBox = await sentence.boundingBox();
await reader.mouse.move(sentenceBox.x + 80, sentenceBox.y + 16);
await reader.mouse.down();
await reader.waitForTimeout(480);
await reader.mouse.up();
await reader.waitForSelector("text=没看懂");
const before = await reader.screenshot();
await reader.evaluate(() => {
  window.__holdSheet = true;
  document.addEventListener("animationend", (event) => {
    if (window.__holdSheet) event.stopPropagation();
  }, true);
  document.querySelector("button").click;
  [...document.querySelectorAll("button")].find((button) => button.textContent.includes("没看懂")).click();
  document.body.getBoundingClientRect();
  for (const anim of document.getAnimations()) {
    if (anim.animationName === "sheet-in" || anim.animationName === "fade-in") {
      anim.pause();
      anim.currentTime = 0;
    }
  }
});
const openTimes = times(320);
const openShots = [before];
const openLog = [];
for (const ms of openTimes) {
  const sample = await seek(reader, `(anim) => anim.animationName === "sheet-in" || anim.animationName === "fade-in"`, ms);
  openLog.push({ ms, ...sample });
  openShots.push(await reader.screenshot());
}
const openTravel = Math.max(...openLog.map((row) => row.ty)) - Math.min(...openLog.map((row) => row.ty));
if (openShots.length < 11 || openTravel < 500) throw new Error("open frames " + JSON.stringify(openLog));
await reader.evaluate(() => {
  document.querySelector(".sheet button[aria-label='关闭']").click();
  document.body.getBoundingClientRect();
  for (const anim of document.getAnimations()) {
    if (anim.animationName === "sheet-out" || anim.animationName === "fade-out") {
      anim.pause();
      anim.currentTime = 0;
    }
  }
});
const closeTimes = times(200);
const closeLog = [];
const closeShots = [];
for (const ms of closeTimes) {
  const sample = await seek(reader, `(anim) => anim.animationName === "sheet-out" || anim.animationName === "fade-out"`, ms);
  closeLog.push({ ms, ...sample });
  closeShots.push(await reader.screenshot());
}
const closeTravel = Math.max(...closeLog.map((row) => row.ty)) - Math.min(...closeLog.map((row) => row.ty));
if (closeShots.length < 7 || closeTravel < 500) throw new Error("close frames " + JSON.stringify(closeLog));
const hold = openShots.at(-1);
encode([...openShots, hold, hold, ...closeShots], "grammar-sheet.mp4");
console.log("open", openLog.map((row) => row.ty).join(","));
console.log("close", closeLog.map((row) => `${row.ms}:${row.ty}/${row.op}`).join(" "));
fs.writeFileSync(path.join(outDir, "sheet-samples.json"), JSON.stringify({ open: openLog, close: closeLog }, null, 2));
await reader.close();

const pressPage = await openPage("light", 390);
await pressPage.goto(base + `/read/${articleId}`, { waitUntil: "networkidle" });
const word = pressPage.locator("button.w", { hasText: /^comedy$/ }).first();
const wordBox = await word.boundingBox();
const point = { x: wordBox.x + wordBox.width / 2, y: wordBox.y + wordBox.height / 2 };
await pressPage.mouse.move(point.x, point.y);
const idle = await pressPage.screenshot();
await pressPage.mouse.down();
const pressShots = [idle];
for (const ms of times(100)) {
  await pressPage.evaluate((ms) => {
    for (const anim of document.getAnimations()) {
      if (anim.transitionProperty === "transform") {
        anim.pause();
        anim.currentTime = ms;
      }
    }
  }, ms);
  pressShots.push(await pressPage.screenshot());
}
const held = pressShots.at(-1);
await pressPage.mouse.up();
await pressPage.evaluate(() => {
  for (const anim of document.getAnimations()) anim.pause();
});
const releaseShots = [];
for (const ms of times(100)) {
  await pressPage.evaluate((ms) => {
    for (const anim of document.getAnimations()) {
      if (anim.transitionProperty === "transform") anim.currentTime = ms;
      else anim.currentTime = 0;
      anim.pause();
    }
  }, ms);
  releaseShots.push(await pressPage.screenshot());
}
encode([...pressShots, held, ...releaseShots], "press-release.mp4");
await pressPage.close();

const review = await openPage("light", 390);
await review.goto(base + "/review", { waitUntil: "networkidle" });
await review.getByRole("button", { name: "开始" }).click();
await review.waitForSelector("text=显示答案");
await review.waitForTimeout(250);
const front = await review.screenshot();
await review.evaluate(() => {
  document.querySelector("[data-action='show']").click();
  document.body.getBoundingClientRect();
  for (const anim of document.getAnimations()) {
    if (anim.animationName === "fade-in") {
      anim.pause();
      anim.currentTime = 0;
    }
  }
});
const answerShots = [front];
const answerLog = [];
for (const ms of times(200)) {
  const sample = await seek(review, `(anim) => anim.animationName === "fade-in"`, ms);
  answerLog.push({ ms, ...sample });
  answerShots.push(await review.screenshot());
}
if (answerShots.length < 7) throw new Error("answer frames " + answerShots.length);
encode(answerShots, "show-answer.mp4");
console.log("answer", answerLog);
await review.close();
await browser.close();
console.log("r3b captured");
