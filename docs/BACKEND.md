# 后端（未开通）

演示模式把进度、生词、语法笔记、复习到期日和推送选择写在浏览器 `localStorage` 键 `deepstudy.v1`。不登录也能走完阅读、点词、没看懂和复习。

没有创建或修改任何线上 Supabase 项目，没有执行迁移，没有开通邮件或模型的付费服务。

获批之后才做这些事：

1. 新建 Supabase 项目。
2. 审过 `supabase/migrations/001_learning.sql` 再执行。表都开了 RLS，并且 `force`。策略只给 `authenticated`，条件是 `(select auth.uid())` 等于该行的用户。`anon` 被收回权限。
3. 登录只用邮箱验证码：Supabase Auth 的 email OTP，不设密码。需要项目的 URL、anon key，以及邮件发送配置。演示里的验证码 `246810` 不能用于正式环境。
4. 推送只有两路。站内就是「今日」页，不需要推送证书。邮件由以后的定时任务读取 `push_settings`，在 `send_hour` 发出今日标题和链接。这次不接邮件服务商。
5. 语法生成读 `.env.example` 里的 DeepSeek 或通义变量。服务端调用，密钥不进前端。

文章正文和词典继续放在仓库里的静态文件，不放进数据库。
