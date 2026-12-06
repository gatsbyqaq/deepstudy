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

设计稿原文没有读到，规则按 ECDICT README 的「词干查询」实现，不另造一套词干算法当正文。

https://github.com/skywind3000/ECDICT#词形变化

顺序：

1. 规范化：小写，弯引号拉直，`n't` / `'s` / `'ve` / `'re` / `'ll` / `'d` / `'m` 去掉。`can't` → `can`，`won't` → `will`。
2. exchange 表优先。`0:` 是原形；词头上的 `p/d/i/3/r/t/s` 指向变形。例如 `gave` → `give`，`ridiculed` → `ridicule`，`teeth` → `tooth`，`mice` → `mouse`，`didn't` → `did` → `do`。
3. 词本身是词头就用它。所以 `teacher`、`morning` 不会被切掉。
4. 还没有，才按词尾试，而且候选必须在词典里：`-ies/-ves/-es/-s`、`-ied/-ed`、`-ing`。比较级 `-er/-est` 只信 exchange，避免把 teacher 收成 teach。
5. 都没有就保留原词，界面写「词典未收录」。

测试：`node scripts/test-lemma.mjs`。

## 5. 150 篇文章

唯一正文来源：

- 书名：Three Hundred Aesop’s Fables
- 作者：Aesop
- 译者：George Fyler Townsend（1814–1900）。https://en.wikipedia.org/wiki/George_Fyler_Townsend
- Project Gutenberg eBook #21  
  https://www.gutenberg.org/ebooks/21  
  纯文本：https://www.gutenberg.org/cache/epub/21/pg21.txt
- 许可：正文为公有领域。美国：远早于 1929 年出版。中国：自然人著作财产权为作者终生加 50 年（译者 1900 年去世）。Gutenberg 对电子书包装的许可全文在 `content/GUTENBERG-LICENSE.txt`。
- 每篇保留作者、译者、来源链接和许可。脚本会删掉前言、脚注和索引，并把纯文本里代替小型大写的全大写开头改成普通句首。没有改写故事。
- 从解析出的 313 则里选 150 则：约 70–260 词，偏短、生僻旧词少。`The Æthiop` 不收。12 篇熟悉的故事标成精选，今日页固定为 The Hare and the Tortoise。
- 清单：`content/manifest-150.json`。全文：`src/data/articles.json`。
- 重做：`python3 scripts/build_articles.py`（会重新下载 Gutenberg #21）。

没有抓新闻、没有用 News in Levels、VOA 或简版维基百科。那些要么有版权，要么是 CC BY-SA，需要另作相同方式共享，这次不混进语料。
