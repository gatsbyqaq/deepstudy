# DeepStudy

给中国用户用的英语阅读练习。起点 CET-4。界面按设计稿：今日、阅读器、知识库、复习、推送设置。文章是 Simple English Wikipedia 的 CC BY-SA 4.0 摘录（目前 31 篇，250–450 词，A2–B2）。不抓有版权的正文，不接模型密钥，也不开通线上 Supabase。

仍不清楚的地方在 [docs/OPEN-QUESTIONS.md](docs/OPEN-QUESTIONS.md)。选型在 [docs/SELECTION.md](docs/SELECTION.md)。文章许可在 [content/LICENSE.md](content/LICENSE.md)。

## 本地运行

```bash
npm install
npm test
npm run dev
```

浏览器打开 http://127.0.0.1:5173 。首次是四步引导。演示验证码 `246810`，不会发邮件。数据在 `localStorage` 的 `deepstudy.v2`。

重新生成文章或词典：

```bash
node scripts/build_articles.mjs
python3 scripts/build_dict.py
```

构建静态文件：`npm run build`，然后 `npm run preview`。

## 页面

- 今日：`/today`
- 阅读器：`/read/:id`（点词；长按句子后点「没看懂」）
- 知识库：`/kb`
- 复习：`/review`
- 推送：`/me/schedule`
- 我的：`/me`
