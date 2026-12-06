# 选型

本环境不在中国大陆，没有从防火墙内实测各域名。下面「国内能否访问」分开写：协议本身要不要联网，以及服务是不是面向国内用户。价格和授权以页面当时的文字为准。

## 1. 词典：ECDICT

- 仓库：https://github.com/skywind3000/ECDICT
- 许可证原文：https://github.com/skywind3000/ECDICT/blob/master/LICENSE
- 许可：MIT。Copyright (c) 2025 Linwei。允许复制、修改、再发布和商用，条件是保留版权声明和许可全文。应用内「我的」和 `THIRD-PARTY-NOTICES.md` 写了这句。
- 数据是作者汇编的（README 提到词典、WordNet、BNC 等来源）。仓库用 MIT 整体授权，但上游条目没有逐条再授权记录。按 MIT 使用、商用可以，不宜说成「每一条的上游权属都单独核过」。
- 基础版 `ecdict.csv` 本机下载为 66,009,548 字节，770,611 行。字段见 README：https://github.com/skywind3000/ECDICT#数据格式
- 裁剪（`scripts/build_dict.py`）后 `public/dict.json` 约 936KB：
  - 保留 tag 含 `zk` / `gk` / `cet4` / `cet6` 的词头（四级读者会碰到的中学词和四六级词）。只留 cet4 会丢掉 `give` 这种只有 zk/gk 标签的常用词。
  - 再保留 150 篇文章里出现的词，以及这些词在 exchange 字段 `0:` 指向、但自己没有考试标签的原形。
  - 丢掉英文 definition、词频、detail、audio。中文释义只留前两行、最多 96 字。
  - exchange 不原样进包，编成 `l` 表：变形 → `[原形, 关系字母]`。
  - 结果：8,567 个词条，12,423 条变形。浏览器一次拉这个 JSON，不再为查词访问外网。

## 2. 发音

| 方案 | 国内可用性 | 授权和费用 | 决定 |
| --- | --- | --- | --- |
| `speechSynthesis`，只要 `localService === true` 且名字不含 Google | 不联网，防火墙不影响。Windows 的 Microsoft 语音、苹果系统语音属于这一类。 | Web API，不另收费，不把单词发到第三方。 | 采用 |
| Chrome 的 Google 在线英语语音 | 要连 Google，大陆经常失败，也违反「不用 Google 服务」。 | 系统附带的在线语音，不适合当产品依赖。 | 代码里明确不用 |
| `dict.youdao.com/dictvoice` | 有道站点面向国内用户，通常可访问。本环境未从大陆实测。 | 词典服务条款写明仅供非商业用途，商业使用须事先书面授权，也不得把服务或数据再许可给第三方。https://c.youdao.com/dict/law/youdao_dict_service.html 第 5 条、第 6 条。这个地址不是公开的商用 API。 | 不用 |
| 有道智云 TTS `https://openapi.youdao.com/ttsapi` | 国内接口。 | 要应用 ID 和应用密钥。文档写每个账户赠送 50 元体验金，之后按报价。https://ai.youdao.com/DOCSIRMA/html/tts/api/yyhc/ | 不做。要密钥和费用。 |

没有本地英语语音时，界面说明原因，不回落到 Google 或有道。

## 3. 语法讲解

MVP 用 `src/data/grammar.js` 里写好的讲解。界面标明「预生成，未调用模型」。仓库里没有密钥，代码也不发起模型请求。

正式环境二选一，都要在获批后单独开通，不要把密钥写进仓库：

- DeepSeek。文档：https://api-docs.deepseek.com/quick_start/pricing  
  地址：`https://api.deepseek.com`（另有 `/anthropic`）。  
  密钥：`DEEPSEEK_API_KEY`。模型名可用 `deepseek-flash`。  
  价格按百万 token，高峰约 01:00–04:00 与 06:00–10:00 UTC 工作日。页面列出的 `deepseek-flash` 未命中缓存输入，高峰 0.30 美元 / 百万，低谷 0.15 美元；输出高峰 1.20 美元，低谷 0.60 美元。需要充值，页面没有把它写成永久免费。
- 通义千问，阿里云百炼，北京地域。  
  地址：`https://dashscope.aliyuncs.com/compatible-mode/v1`。  
  密钥：`DASHSCOPE_API_KEY`。模型可用 `qwen-flash`。  
  价目：https://help.aliyun.com/zh/model-studio/model-pricing 北京地域 `qwen-flash`，输入 0–128K 为 0.15 元 / 百万 token，输出 1.5 元 / 百万 token。该行免费额度栏写的是「无」。  
  新人额度说明：https://help.aliyun.com/zh/model-studio/new-free-quota 首次开通且实名后，北京地域多数模型有额度，通常 90 天、约 100 万 token，用完转按量。以控制台为准。开通即可能进入计费，所以这次不开通。

公司在国内，接口按国内用户提供。本环境没有从大陆实测这两个域名。

## 4. 词形还原

按 SPEC §7，用 ECDICT 的 exchange 当不规则表。

https://github.com/skywind3000/ECDICT#词形变化

顺序：

1. 不规则表：`ran` → `run`，`went` → `go`，`better` → `good`，`wolves` → `wolf`。
2. 词性：`saw` 前有限定词时保持名词，否则 `see`；`leaves` 名词 → `leaf`，动词 → `leave`。
3. 词尾 `-s -es -ies -ed -ing -er -est`，词干必须在词典里。词本身已是词头、且不在不规则表里时保持原词，所以 `teacher` 不会收成 `teach`。
4. `don't` 拆成 `do` 和 `n't`（`not`）。所有格 `'s` 不查词。
5. 阅读用文章里写好的 `token.lemma`，不在点击时再还原。搜索走同一个函数。

测试：`node scripts/test-lemma.mjs`。

## 5. 文章

设计稿要求当代说明文，A2–B2，每篇 250–450 词，12 个主题。伊索寓言太短、语言也旧，已换掉。

现在的正文是 Simple English Wikipedia 的句界摘录，作者 Wikipedia contributors，**CC BY-SA 4.0**。

- 许可：https://creativecommons.org/licenses/by-sa/4.0/
- 站点：https://simple.wikipedia.org/
- 说明：`content/LICENSE.md`
- 已入库 150 篇。词数都在 250–450，等级 A2/B1/B2。12 个主题各 12 或 13 篇。清单 `content/manifest-150.json`。
- 补齐时按 Wikimedia 的限流：带 User-Agent，成功请求间隔 5 秒，429/503 按 Retry-After 或 8 秒起指数退避。脚本是 `node scripts/build_articles.mjs`。

没有抓 NYT、BBC 或其他有版权的新闻正文。
