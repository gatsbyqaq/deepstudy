import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { seedDemo, KEY } from "../src/store.js";
import corpus from "../src/data/articles.json" with { type: "json" };

const base = process.env.BASE_URL || "http://127.0.0.1:5173";
const chrome = process.env.CHROME || "/opt/google/chrome/chrome";
const outDir = path.resolve("docs/screenshots");
const videoDir = path.resolve("docs/video-raw");
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(videoDir, { recursive: true });
const state = seedDemo(corpus.articles);
const articleId = state.delivered[0].articleId;

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

async function pageFor(theme) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    timezoneId: "Asia/Shanghai",
  });
  const saved = structuredClone(state);
  saved.settings.theme = theme;
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(saved)]);
  page.on("pageerror", (error) => console.error(theme, error.message));
  return page;
}

async function shot(theme, file, prepare, { fullPage = false } = {}) {
  const page = await pageFor(theme);
  await page.goto(base + "/today", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  if (prepare) await prepare(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, file), fullPage });
  await page.close();
}

function assertBox(name, box, width, height) {
  if (!box) throw new Error(name + " missing");
  if (Math.abs(box.width - width) > 1 || Math.abs(box.height - height) > 1) {
    throw new Error(`${name} ${box.width}x${box.height} expected ${width}x${height}`);
  }
}

for (const theme of ["light", "dark"]) {
  await shot(theme, `today-${theme}.png`, async (page) => {
    await page.waitForSelector("text=今日文章");
  });
  await shot(theme, `reader-${theme}.png`, async (page) => {
    await page.goto(base + "/read/" + articleId);
    const city = await page.locator(".tok", { hasText: "City" }).first().innerText();
    if (!city.includes(".")) throw new Error("period left the word: " + JSON.stringify(city));
    if (await page.locator("button.w", { hasText: /^Queens$/ }).count()) throw new Error("Queens is clickable");
    if (await page.locator("button.w", { hasText: /^York$/ }).count()) throw new Error("York is clickable");
    await page.locator("button.w", { hasText: /^comedy$/ }).first().click();
    await page.waitForSelector(".popover");
    if (theme === "light") {
      const color = await page.locator(".popover .is-saved").evaluate((node) => getComputedStyle(node).color);
      if (color !== "rgb(51, 64, 200)") throw new Error("bookmark " + color);
      await page.locator(".popover button[aria-label='关闭']").click();
      await page.locator("button.w", { hasText: /^class$/ }).first().click();
      await page.waitForSelector(".popover button.more");
      await page.locator(".popover button[aria-label='关闭']").click();
      await page.locator("button.w", { hasText: /^comedy$/ }).first().click();
      await page.waitForSelector(".popover .is-saved");
    }
  });
  await shot(theme, `reader-footer-${theme}.png`, async (page) => {
    await page.goto(base + "/read/" + articleId);
    const foot = page.locator(".article-foot");
    await foot.scrollIntoViewIfNeeded();
    const links = await foot.locator("a").allInnerTexts();
    if (!links.some((text) => text.includes("原文"))) throw new Error("footer links " + links.join(","));
  });
  await shot(theme, `grammar-${theme}.png`, async (page) => {
    await page.goto(base + "/read/" + articleId);
    const sentence = page.locator(".sentence").nth(1);
    const box = await sentence.boundingBox();
    await page.mouse.move(box.x + 40, box.y + 20);
    await page.mouse.down();
    await page.waitForTimeout(500);
    await page.mouse.up();
    await page.getByRole("button", { name: "没看懂" }).click();
    await page.waitForSelector(".sheet");
    const badge = await page.locator(".sheet .badge-learned").innerText();
    if (!badge.includes("11月28日")) throw new Error("grammar badge " + badge);
  });
  await shot(theme, `library-${theme}.png`, async (page) => {
    await page.goto(base + "/kb");
    await page.waitForSelector("text=知识库");
    const group = await page.locator(".group").first().innerText();
    if (group !== "今天") throw new Error("group " + group);
    if (await page.locator(".w1", { hasText: /^queen$/ }).count()) throw new Error("queen saved");
    if (await page.locator(".w1", { hasText: /^york$/ }).count()) throw new Error("york saved");
    const gloss = await page.locator(".gl").first().innerText();
    if (gloss.includes(",")) throw new Error("comma gloss " + gloss);
  });
  await shot(theme, `review-entry-${theme}.png`, async (page) => {
    await page.goto(base + "/review");
    await page.waitForSelector(".bars b");
    const dates = await page.locator(".bars b").count();
    if (dates !== 7) throw new Error("bar dates " + dates);
    const start = await page.getByRole("button", { name: "开始" }).boundingBox();
    assertBox("start", start, 200, 48);
  });
  await shot(theme, `review-${theme}.png`, async (page) => {
    await page.goto(base + "/review");
    await page.getByRole("button", { name: "开始" }).click();
    await page.getByRole("button", { name: "显示答案" }).click();
    await page.waitForSelector("text=记得");
    if (await page.locator(".stages i").count() !== 5) throw new Error("stage dots");
    if (!(await page.locator(".src mark").count())) throw new Error("source highlight");
    const cite = await page.locator(".cite").innerText();
    if (!cite.includes("《") || !cite.includes("·")) throw new Error("cite " + cite);
    const hint = await page.locator(".ops small").first().boundingBox();
    const gap = 844 - (hint.y + hint.height);
    if (gap < 28 || gap > 40) throw new Error("ops gap " + gap);
  });
  await shot(theme, `schedule-${theme}.png`, async (page) => {
    await page.goto(base + "/me/schedule");
    await page.waitForSelector("text=推送设置");
    const sw = await page.locator(".switch").first().boundingBox();
    assertBox("switch", sw, 50, 30);
    const muted = await page.locator(".setrow.is-muted").evaluate((node) => getComputedStyle(node).color);
    if (theme === "light" && muted !== "rgb(107, 107, 114)") throw new Error("muted " + muted);
    const saved = await page.locator(".save-ind").evaluate((node) => getComputedStyle(node).color);
    if (theme === "light" && saved !== "rgb(107, 107, 114)") throw new Error("check " + saved);
    if (!(await page.locator(".setrow.split").count())) throw new Error("pause not separated");
  });
  await shot(theme, `me-${theme}.png`, async (page) => {
    await page.goto(base + "/me");
    await page.waitForSelector("text=字号");
    const text = await page.locator("body").innerText();
    for (const need of ["周三、周日 08:00", "字号", "发音默认", "每次上限", "导出知识库", "删除账号", "隐私政策"]) {
      if (!text.includes(need)) throw new Error("me missing " + need);
    }
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: 390, height });
  });
}

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  timezoneId: "Asia/Shanghai",
});
await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(state)]);
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const frames = [];
let t0 = 0;
cdp.on("Page.screencastFrame", async (event) => {
  if (!t0) t0 = Date.now();
  frames.push({ t: Date.now() - t0, data: Buffer.from(event.data, "base64") });
  await cdp.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
});
await page.goto(base + "/read/" + articleId, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 70, everyNthFrame: 1, maxWidth: 390, maxHeight: 844 });
await page.waitForTimeout(200);

async function press(locator, hold = 180) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("missing press target");
  const x = box.x + Math.min(24, box.width / 2);
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(hold);
  await page.mouse.up();
}

const word = page.locator("button.w", { hasText: /^comedy$/ }).first();
const wordBox = await word.boundingBox();
await page.mouse.move(wordBox.x + wordBox.width / 2, wordBox.y + wordBox.height / 2);
await page.mouse.down();
await page.waitForTimeout(40);
const pressed = await page.evaluate(({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)).transform, { x: wordBox.x + wordBox.width / 2, y: wordBox.y + wordBox.height / 2 });
if (!pressed || pressed === "none") throw new Error("press scale missing " + pressed);
await page.waitForTimeout(140);
await page.mouse.up();
await page.waitForSelector(".popover");
await page.waitForTimeout(420);
await press(page.locator(".popover button[aria-label='关闭']"), 120);
await page.waitForTimeout(420);

const sentence = page.locator(".sentence").nth(1);
const box = await sentence.boundingBox();
await page.mouse.move(box.x + 80, box.y + 16);
await page.mouse.down();
await page.waitForTimeout(520);
await page.mouse.up();
await page.waitForSelector("text=没看懂");
const picked = await page.locator(".sentence.picked").innerText();
if (!picked.trim().endsWith(".")) throw new Error("selection missed period: " + picked.slice(-12));
await page.waitForTimeout(200);
await press(page.getByRole("button", { name: "没看懂" }), 140);
await page.waitForSelector(".sheet");
await page.waitForTimeout(420);
await press(page.locator(".sheet button[aria-label='关闭']"), 120);
await page.waitForTimeout(420);

await page.goto(base + "/review", { waitUntil: "networkidle" });
await page.waitForTimeout(250);
await press(page.getByRole("button", { name: "开始" }), 140);
await page.waitForTimeout(350);
await press(page.getByRole("button", { name: "显示答案" }), 160);
await page.waitForTimeout(360);
await press(page.getByRole("button", { name: "记得" }), 160);
await page.waitForTimeout(520);
await cdp.send("Page.stopScreencast").catch(() => {});
await page.waitForTimeout(200);

const frameDir = path.resolve("docs/video-frames");
fs.mkdirSync(frameDir, { recursive: true });
for (const old of fs.readdirSync(frameDir)) fs.unlinkSync(path.join(frameDir, old));
const step = 1000 / 30;
const last = frames.at(-1)?.t || 0;
let cursor = 0;
let written = 0;
for (let tick = 0; tick * step <= last; tick += 1) {
  const target = tick * step;
  while (cursor + 1 < frames.length && Math.abs(frames[cursor + 1].t - target) <= Math.abs(frames[cursor].t - target)) cursor += 1;
  fs.writeFileSync(path.join(frameDir, `f${String(written).padStart(4, "0")}.jpg`), frames[cursor].data);
  written += 1;
}
const mp4 = path.resolve("docs/video/tap-mark-review.mp4");
fs.mkdirSync(path.dirname(mp4), { recursive: true });
const ffmpeg = spawnSync("ffmpeg", ["-y", "-framerate", "30", "-i", path.join(frameDir, "f%04d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4], { stdio: "inherit" });
if (ffmpeg.status) process.exit(ffmpeg.status);
const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate,nb_frames,width,height", "-of", "csv=p=0", mp4], { encoding: "utf8" });
console.log("video", probe.stdout.trim(), "sourceFrames", frames.length, "written", written);

const reduced = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Shanghai", reducedMotion: "reduce" });
await reduced.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(state)]);
const quiet = await reduced.newPage();
await quiet.goto(base + "/read/" + articleId, { waitUntil: "networkidle" });
await quiet.locator("button.w", { hasText: /^comedy$/ }).first().click();
await quiet.waitForSelector(".popover");
const anim = await quiet.locator(".popover").evaluate((node) => getComputedStyle(node).animationName);
if (anim !== "fade-in") throw new Error("reduced motion animation " + anim);
await reduced.close();
await context.close();
await browser.close();
console.log("captured", outDir);
