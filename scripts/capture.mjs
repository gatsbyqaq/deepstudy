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

async function shot(theme, file, prepare) {
  const page = await pageFor(theme);
  await page.goto(base + "/today", { waitUntil: "networkidle" });
  if (prepare) await prepare(page);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outDir, file) });
  await page.close();
}

for (const theme of ["light", "dark"]) {
  await shot(theme, `today-${theme}.png`, async (page) => {
    await page.waitForSelector("text=今日文章");
  });
  await shot(theme, `reader-${theme}.png`, async (page) => {
    await page.goto(base + "/read/" + articleId);
    await page.locator("button.w", { hasText: /^comedy$/ }).first().click();
    await page.waitForSelector(".popover");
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
  });
  await shot(theme, `library-${theme}.png`, async (page) => {
    await page.goto(base + "/kb");
    await page.waitForSelector("text=知识库");
  });
  await shot(theme, `review-${theme}.png`, async (page) => {
    await page.goto(base + "/review");
    await page.getByRole("button", { name: "开始" }).click();
    await page.getByRole("button", { name: "显示答案" }).click();
    await page.waitForSelector("text=记得");
  });
  await shot(theme, `schedule-${theme}.png`, async (page) => {
    await page.goto(base + "/me/schedule");
    await page.waitForSelector("text=推送设置");
  });
  await shot(theme, `me-${theme}.png`, async (page) => {
    await page.goto(base + "/me");
    await page.waitForSelector("text=推送设置");
  });
}

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  timezoneId: "Asia/Shanghai",
  recordVideo: { dir: videoDir, size: { width: 390, height: 844 } },
});
await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(state)]);
const page = await context.newPage();
await page.goto(base + "/read/" + articleId, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
await page.locator("button.w", { hasText: /^comedy$/ }).first().click();
await page.waitForSelector(".popover");
await page.waitForTimeout(800);
const sentence = page.locator(".sentence").nth(1);
const box = await sentence.boundingBox();
await page.mouse.move(box.x + 40, box.y + 20);
await page.mouse.down();
await page.waitForTimeout(550);
await page.mouse.up();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "没看懂" }).click();
await page.waitForSelector(".sheet");
await page.waitForTimeout(900);
await page.goto(base + "/review");
await page.waitForTimeout(400);
await page.getByRole("button", { name: "开始" }).click();
await page.waitForTimeout(500);
await page.getByRole("button", { name: "显示答案" }).click();
await page.waitForTimeout(700);
await page.getByRole("button", { name: "记得" }).click();
await page.waitForTimeout(800);
const video = page.video();
await context.close();
const webm = await video.path();
const mp4 = path.resolve("docs/video/tap-mark-review.mp4");
fs.mkdirSync(path.dirname(mp4), { recursive: true });
const ffmpeg = spawnSync("ffmpeg", ["-y", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4], { stdio: "inherit" });
if (ffmpeg.status) process.exit(ffmpeg.status);
await browser.close();
console.log("captured", outDir);
