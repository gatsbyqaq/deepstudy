# DeepStudy

给中国用户用的英语阅读练习。起点按 CET-4。这一期是 150 篇公有领域寓言、点词、预生成语法讲解和复习卡片。不抓有版权的正文，不接模型密钥，也不开通线上 Supabase。

设计稿 `SPEC.md` 没有随任务展开。和稿子可能不一致的地方写在 [docs/OPEN-QUESTIONS.md](docs/OPEN-QUESTIONS.md)。选型写在 [docs/SELECTION.md](docs/SELECTION.md)。

## 本地运行

```bash
npm install
npm test
npm run dev
```

浏览器打开 http://127.0.0.1:5173 。不登录也能走完流程，数据在这台浏览器的 `localStorage`（`deepstudy.v1`）。

演示登录：任意邮箱，验证码 `246810`。不会发邮件。

重新生成文章或词典（需要能访问 gutenberg.org 和 GitHub）：

```bash
python3 scripts/build_articles.py
python3 scripts/build_dict.py
```

构建静态文件：`npm run build`，然后 `npm run preview`。

## 页面

- 今日：`#/today`
- 文库：`#/catalog`
- 阅读器：`#/read/the-hare-and-the-tortoise`（点词，段末「没看懂」）
- 知识库：`#/library`
- 复习：`#/review`
- 我的和推送：`#/me`

浅色 / 深色在「我的」里切换。
