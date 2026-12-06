import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { seedDemo, KEY } from "../src/store.js";
import corpus from "../src/data/articles.json" with { type: "json" };

const base = process.env.BASE_URL || "http://127.0.0.1:5173";
const chrome = process.env.CHROME || "/opt/google/chrome/chrome";
const outDir = "/opt/cursor/artifacts/r3";
fs.mkdirSync(outDir, { recursive: true });
const state = seedDemo(corpus.articles);
const articleId = state.delivered[0].articleId;
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

async function openPage(theme, width) {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    deviceScaleFactor: 1,
    timezoneId: "Asia/Shanghai",
  });
  const saved = structuredClone(state);
  saved.settings.theme = theme;
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(saved)]);
  page.on("pageerror", (error) => console.error(theme, width, error.message));
  await page.goto(base + "/today", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

function encode(frames, file) {
  const dir = path.join(outDir, "." + path.basename(file, ".mp4") + "-frames");
  fs.mkdirSync(dir, { recursive: true });
  const step = 1000 / 30;
  const last = frames.at(-1)?.t || 0;
  let cursor = 0;
  let written = 0;
  for (let tick = 0; tick * step <= last; tick += 1) {
    const target = tick * step;
    while (cursor + 1 < frames.length && Math.abs(frames[cursor + 1].t - target) <= Math.abs(frames[cursor].t - target)) cursor += 1;
    fs.writeFileSync(path.join(dir, `f${String(written).padStart(4, "0")}.jpg`), frames[cursor].data);
    written += 1;
  }
  const ffmpeg = spawnSync("ffmpeg", ["-y", "-framerate", "30", "-i", path.join(dir, "f%04d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(outDir, file)], { stdio: "inherit" });
  fs.rmSync(dir, { recursive: true, force: true });
  if (ffmpeg.status) process.exit(ffmpeg.status);
  const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate,nb_frames,width", "-of", "csv=p=0", path.join(outDir, file)], { encoding: "utf8" });
  console.log(file, probe.stdout.trim(), "source", frames.length, "written", written);
}

async function record(page, file, action) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let t0 = 0;
  cdp.on("Page.screencastFrame", async (event) => {
    if (!t0) t0 = Date.now();
    frames.push({ t: Date.now() - t0, data: Buffer.from(event.data, "base64") });
    await cdp.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 72, everyNthFrame: 1, maxWidth: 390, maxHeight: 844 });
  await page.waitForTimeout(80);
  await action();
  await page.waitForTimeout(80);
  await cdp.send("Page.stopScreencast").catch(() => {});
  await page.waitForTimeout(120);
  encode(frames, file);
}

async function shot(theme, width, file, prepare) {
  const page = await openPage(theme, width);
  if (prepare) await prepare(page);
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(outDir, file) });
  await page.close();
}

for (const theme of ["light", "dark"]) {
  for (const width of [390, 360]) {
    await shot(theme, width, `library-${width}-${theme}.png`, async (page) => {
      await page.goto(base + "/kb");
      await page.waitForSelector("text=deal");
      const row = page.locator(".krow", { hasText: /^deal/ });
      const clipped = await row.locator(".gl").evaluate((node) => node.scrollWidth > node.clientWidth + 1);
      if (!clipped) throw new Error(`deal gloss not ellipsized at ${width}`);
      const label = await row.locator(":scope > :last-child").boundingBox();
      if (!label || label.x + label.width > width - 8) throw new Error(`due label offscreen ${width} ${JSON.stringify(label)}`);
      const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (scroll > 1) throw new Error(`horizontal scroll ${width} ${scroll}`);
    });
  }
  await shot(theme, 390, `reader-footer-${theme}.png`, async (page) => {
    await page.goto(base + `/read/${articleId}`);
    const bit = page.locator(".foot-bit", { hasText: "原文" });
    await bit.scrollIntoViewIfNeeded();
    const text = await bit.innerText();
    if (!text.includes("·") || !text.includes("原文")) throw new Error("footer segment " + text);
    const rects = await bit.evaluate((node) => node.getClientRects().length);
    if (rects !== 1) throw new Error("footer segment wraps internally " + rects);
  });
  await shot(theme, 390, `reader-quote-${theme}.png`, async (page) => {
    await page.goto(base + `/read/${articleId}`);
    const tok = page.locator(".tok", { hasText: "Meathead" });
    await tok.scrollIntoViewIfNeeded();
    const text = await tok.innerText();
    if (!text.startsWith('"') || !text.includes("Meathead")) throw new Error("quote split " + JSON.stringify(text));
  });
  await shot(theme, 390, `class-more-${theme}.png`, async (page) => {
    await page.goto(base + `/read/${articleId}`);
    await page.locator("button.w", { hasText: /^class$/ }).first().click();
    await page.waitForSelector(".popover button.more");
    await page.locator(".popover button.more").click();
    await page.waitForSelector("text=分类");
  });
  await shot(theme, 390, `comedy-${theme}.png`, async (page) => {
    await page.goto(base + `/read/${articleId}`);
    await page.locator("button.w", { hasText: /^comedy$/ }).first().click();
    await page.waitForSelector(".popover .is-saved");
    const text = await page.locator(".popover").innerText();
    if (text.includes("之前学过")) throw new Error("comedy still shows 之前学过: " + text);
  });
}

const videoPage = await openPage("light", 390);

await record(videoPage, "press-release.mp4", async () => {
  await videoPage.goto(base + `/read/${articleId}`, { waitUntil: "networkidle" });
  const word = videoPage.locator("button.w", { hasText: /^comedy$/ }).first();
  const box = await word.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const readScale = () => videoPage.evaluate(({ x, y }) => {
    const value = getComputedStyle(document.elementFromPoint(x, y)).transform;
    const match = String(value).match(/matrix\(([-0-9.]+)/);
    return match ? Number(match[1]) : 1;
  }, { x, y });
  await videoPage.mouse.move(x, y);
  await videoPage.mouse.down();
  await videoPage.waitForTimeout(160);
  const down = await readScale();
  await videoPage.mouse.up();
  await videoPage.waitForTimeout(40);
  const releasing = await readScale();
  await videoPage.waitForTimeout(140);
  if (!(down < 0.99)) throw new Error("press not scaled " + down);
  if (!(releasing > down + 0.004 && releasing < 0.999)) throw new Error(`release did not ease ${down} -> ${releasing}`);
});

await record(videoPage, "grammar-sheet.mp4", async () => {
  await videoPage.goto(base + `/read/${articleId}`, { waitUntil: "networkidle" });
  await videoPage.evaluate(() => {
    window.__samples = [];
    const loop = () => {
      const sheet = document.querySelector(".sheet");
      const scrim = document.querySelector(".scrim");
      if (sheet) {
        const matrix = new DOMMatrix(getComputedStyle(sheet).transform);
        window.__samples.push({
          t: performance.now(),
          ty: matrix.m42,
          op: scrim ? Number(getComputedStyle(scrim).opacity) : null,
          closing: sheet.classList.contains("is-closing"),
        });
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const sentence = videoPage.locator(".sentence").nth(1);
  const box = await sentence.boundingBox();
  await videoPage.mouse.move(box.x + 80, box.y + 16);
  await videoPage.mouse.down();
  await videoPage.waitForTimeout(480);
  await videoPage.mouse.up();
  await videoPage.waitForSelector("text=没看懂");
  await videoPage.getByRole("button", { name: "没看懂" }).click();
  await videoPage.waitForTimeout(420);
  await videoPage.locator(".sheet button[aria-label='关闭']").click();
  await videoPage.waitForTimeout(280);
  const samples = await videoPage.evaluate(() => window.__samples);
  const open = samples.filter((item) => !item.closing);
  const close = samples.filter((item) => item.closing);
  const openTravel = Math.max(...open.map((item) => item.ty)) - Math.min(...open.map((item) => item.ty));
  const closeTravel = Math.max(...close.map((item) => item.ty)) - Math.min(...close.map((item) => item.ty));
  if (openTravel < 250) throw new Error("sheet open travel " + openTravel);
  if (closeTravel < 250) throw new Error("sheet close travel " + closeTravel);
  const closeSpan = close.at(-1).t - close[0].t;
  const last = close.at(-1);
  if (closeSpan < 160 || closeSpan > 280) throw new Error("close span " + closeSpan);
  if (last.ty < 200 || last.op > 0.2) throw new Error("close end " + JSON.stringify(last));
  const sheetAt = close.find((item) => item.ty > closeTravel * 0.5).t - close[0].t;
  const scrimAt = close.find((item) => item.op < 0.5).t - close[0].t;
  if (Math.abs(sheetAt - scrimAt) > 40) throw new Error(`close sync sheet ${sheetAt} scrim ${scrimAt}`);
  console.log("sheet open travel", Math.round(openTravel), "close span", Math.round(closeSpan), "sync", Math.round(sheetAt), Math.round(scrimAt));
});

await record(videoPage, "show-answer.mp4", async () => {
  await videoPage.goto(base + "/review", { waitUntil: "networkidle" });
  await videoPage.getByRole("button", { name: "开始" }).click();
  await videoPage.waitForTimeout(280);
  const answer = videoPage.getByRole("button", { name: "显示答案" });
  const box = await answer.boundingBox();
  await videoPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await videoPage.mouse.down();
  await videoPage.waitForTimeout(140);
  await videoPage.mouse.up();
  await videoPage.waitForTimeout(360);
});

await videoPage.close();
await browser.close();
console.log("r3 captured");
