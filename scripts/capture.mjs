import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const base = process.env.BASE_URL || "http://127.0.0.1:5173";
const chrome = process.env.CHROME || "/opt/google/chrome/chrome";
const outDir = path.resolve("docs/screenshots");
const videoDir = path.resolve("docs/video-raw");
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(videoDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function shoot(theme, file, prepare, options = {}) {
  const page = await browser.newPage({
    viewport: { width: 390, height: options.height || 844 },
    deviceScaleFactor: 2,
  });
  await page.addInitScript((value) => {
    const prev = JSON.parse(localStorage.getItem("deepstudy.v1") || "{}");
    prev.theme = value;
    localStorage.setItem("deepstudy.v1", JSON.stringify(prev));
  }, theme);
  await page.goto(base + "/#/today", { waitUntil: "networkidle" });
  await page.waitForSelector("[data-page]");
  if (prepare) await prepare(page);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, file), fullPage: false });
  await page.close();
}

await shoot("light", "today-light.png", async (page) => {
  await page.waitForSelector("text=开始阅读");
});
await shoot("dark", "today-dark.png", async (page) => {
  await page.waitForSelector("text=开始阅读");
});

await shoot("light", "reader-light.png", async (page) => {
  await page.goto(base + "/#/read/the-hare-and-the-tortoise");
  await page.waitForSelector('[data-w="ridiculed"]');
  await page.click('[data-w="ridiculed"]');
  await page.waitForSelector("#sheet h3");
});
await shoot("dark", "reader-dark.png", async (page) => {
  await page.goto(base + "/#/read/the-hare-and-the-tortoise");
  await page.waitForSelector('[data-w="ridiculed"]');
  await page.click('[data-w="ridiculed"]');
  await page.waitForSelector("#sheet h3");
});

await shoot("light", "grammar-light.png", async (page) => {
  await page.goto(base + "/#/read/the-hare-and-the-tortoise");
  await page.click("[data-action=grammar]");
  await page.waitForSelector("text=收入知识库");
});
await shoot("dark", "grammar-dark.png", async (page) => {
  await page.goto(base + "/#/read/the-hare-and-the-tortoise");
  await page.click("[data-action=grammar]");
  await page.waitForSelector("text=收入知识库");
});

await shoot("light", "library-light.png", async (page) => {
  await page.goto(base + "/#/library");
  await page.waitForSelector("text=生词");
});
await shoot("dark", "library-dark.png", async (page) => {
  await page.goto(base + "/#/library");
  await page.waitForSelector("text=生词");
});

await shoot("light", "review-light.png", async (page) => {
  await page.goto(base + "/#/review");
  await page.waitForSelector("[data-action=flip]");
});
await shoot("dark", "review-dark.png", async (page) => {
  await page.goto(base + "/#/review");
  await page.waitForSelector("[data-action=flip]");
});

await shoot("light", "me-light.png", async (page) => {
  await page.goto(base + "/#/me");
  await page.waitForSelector("#push-settings");
}, { height: 1180 });
await shoot("dark", "me-dark.png", async (page) => {
  await page.goto(base + "/#/me");
  await page.waitForSelector("#push-settings");
}, { height: 1180 });

const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  recordVideo: { dir: videoDir, size: { width: 390, height: 844 } },
});
const page = await context.newPage();
await page.goto(base + "/#/read/the-hare-and-the-tortoise", { waitUntil: "networkidle" });
await page.waitForSelector('[data-w="ridiculed"]');
await page.waitForTimeout(600);
await page.click('[data-w="ridiculed"]');
await page.waitForSelector("text=加入生词");
await page.waitForTimeout(900);
await page.click("[data-action=save-word]");
await page.waitForTimeout(700);
await page.getByRole("button", { name: "关闭" }).click();
await page.waitForTimeout(300);
const mark = page.locator("[data-action=grammar]").first();
await mark.evaluate((element) => element.scrollIntoView({ block: "center" }));
await page.waitForTimeout(300);
await mark.click();
await page.waitForSelector("text=收入知识库");
await page.waitForTimeout(900);
await page.click("[data-action=save-grammar]");
await page.waitForTimeout(700);
await page.goto(base + "/#/review");
await page.waitForSelector("[data-action=flip]");
await page.waitForTimeout(600);
await page.click("[data-action=flip]");
await page.waitForTimeout(800);
await page.click("[data-action=good]");
await page.waitForTimeout(900);
const video = page.video();
await context.close();
const webm = await video.path();
const mp4 = path.resolve("docs/video/tap-mark-review.mp4");
fs.mkdirSync(path.dirname(mp4), { recursive: true });
const { spawnSync } = await import("node:child_process");
const ffmpeg = spawnSync("ffmpeg", ["-y", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4], {
  stdio: "inherit",
});
if (ffmpeg.status !== 0) process.exit(ffmpeg.status || 1);
await browser.close();
console.log("wrote", outDir, mp4);
