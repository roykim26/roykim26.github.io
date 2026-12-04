# 自建访问统计：埋点与统计方案

> 阶段 7 · v0.2 设计稿 · 状态：已评审并修订，本轮不含实现代码
> 目标：用一套可验证、可复用、可迁移到其他站点的统计机制，替代"只能相信 GA 面板"的状态。

## 0. 一页结论

| 问题 | 现状 | 本方案 |
| --- | --- | --- |
| 数字准不准 | 只有一个第三方面板，没有第二个来源可比 | 采集链路每层都有对照物：边缘请求数、合成探针、GA 双轨、抽样审计 |
| 数字及不及时 | 不知道 GA 的入库延迟，实时面板不能当作事件流 | 明确延迟预算（实时 p95 ≤ 60s，小时聚合 ≤ 10 分钟，日聚合 ≤ 1 小时）并做新鲜度告警 |
| 数字有没有意义 | 没有先验区间，看到 3 个访问也不知道是否正常 | 每个核心指标附带定义、公式、首月预期区间与异常阈值 |
| 能不能复用到别的站 | 无 | 事件信封 + HTTP 契约 + SDK 三件套组成 `WSA v1` 标准，后端可替换 |

一句话概括：**客户端只负责"发生了什么"，边缘负责"有多少请求"，两者之差就是采集率；存储只存聚合所需的字段，不存可识别个人的原始数据。**

## 1. 现状与约束（已核实）

| 项 | 事实 | 对方案的影响 |
| --- | --- | --- |
| 站点形态 | Astro 静态产物，GitHub Pages 托管，`dist/` 无运行时 | 没有自己的应用服务器，采集端必须是边缘函数或独立服务 |
| 代理层 | `blog.waystoneai.online` 已接入 Cloudflare（代理生效，实测有 `cf-ray`） | 可以在该 zone 上挂 Worker Route，拿到请求级真值 |
| 安全策略 | 线上响应头 CSP 由 Cloudflare 注入，实测为 `script-src 'self' 'unsafe-inline'`、`connect-src 'self'`，**未放行任何 GA 域名**；仓库 meta CSP 额外放行了 GA，两者取交集 | 采集端走**同源路径**不需要改 CSP；走独立域名必须改 Cloudflare 规则，改仓库里的 `_headers` / `nginx.conf` 无效 |
| 边缘缓存 | HTML 响应 `cache-control: max-age=600`，边缘 `cf-cache-status: DYNAMIC` | 同一浏览器 10 分钟内复访不产生边缘请求，边缘计数只是**下界** |
| 现有分析 | GA4（`G-VGVKL7LE65`）脚本曾注入，但被上述响应头 CSP 拦截，`gtag.js` 从未加载；2026-11-23 已移除 | 双轨对账不再成立，L3 取消；搜索侧数据只用 Search Console |
| 文案冲突 | About 页 colophon 写 "no analytics by default"；`analytics-and-growth.md` 写"不装追踪脚本" | 上线自建统计时必须同步改这两处，否则对外承诺与事实不符 |
| 邮件订阅 | 表单直接 POST 到 Buttondown，无回跳页 | 只能测到"提交动作"，测不到"订阅成功"，指标命名必须区分 |

## 2. 设计原则与边界

**做**：页面浏览、会话、来源、阅读完成度、站外点击、订阅提交、404、边缘请求量、机器人占比、采集率。

**不做**（写进规范，避免以后被"顺手加上"）：

- 不做跨站访客识别，不生成长期 ID，不建用户画像。
- 不采集鼠标轨迹、逐秒滚动、剪贴板、表单内容、设备指纹。
- 不存原始 IP 与完整 UA 字符串（只存按天轮换的哈希与解析后的枚举）。
- 不采集 URL 查询串里的任何参数，只保留白名单参数（如 `utm_source`、`source`）。
- 不依赖 Cookie，也不需要同意横幅——但**这不等于自动合规**，隐私页仍需写明采集字段、用途与保留期，具体适用法律由站点所有者确认。

隐私取舍的代价要提前接受：无 Cookie 意味着 UV 只能定义为"按天去重的近似人数"，永远无法和 GA 的 UV 对齐。方案里所有 UV 相关指标都显式带 `_daily` 后缀，避免误读。

## 3. 指标体系与"参考目标"

这是本次要解决的核心：每个数字都要有**定义**、**算法**、**首月预期区间**和**异常阈值**。区间来源优先级为：边缘请求量 → Search Console 点击量 → GA 历史同期（仅在其恢复采集后可用）→ 行业经验值。表内首月区间取自经验值，**首两周只记录不下结论**，实测后替换，之后随季度重算。

| 指标 | 定义（口径） | 数据来源 | 首月预期区间 | 异常判定 |
| --- | --- | --- | --- | --- |
| `pageview` | 页面加载完成后成功送达的 `page_view` 事件数，含 bfcache 恢复不计 | 客户端 | 5–150 / 天 | 单日跌幅 > 50% 且无发布记录 |
| `edge_doc_requests` | 边缘侧人类 HTML 文档 GET 计数（不含静态资源与预取；浏览器缓存命中不产生请求，故为**下界**） | Cloudflare Worker | ≥ pageview | 为 0 持续 15 分钟 |
| `collection_rate` | `pageview / 人类文档请求`（分母已剔除机器人） | 计算 | 70%–100% | < 70% 连续 3 天；> 130% 排查重复发送 |
| `visitor_daily` | 按 `visitor_id`（每日轮换盐哈希）去重 | 客户端 | 3–120 / 天 | 突然高于 `pageview` |
| `session` | 同一 `visitor_id` 相邻事件间隔 > 30 分钟即切分，单会话上限 4 小时 | 服务端派生 | ≥ `visitor_daily`，4–150 / 天 | 会话数 < `visitor_daily` |
| `engaged_pageview` | 页面可见时长 ≥ 10 秒的 pageview | 客户端 | pageview 的 40%–75% | < 20% |
| `read_complete` | 文章页滚动覆盖 ≥ 90% 且可见时长 ≥ 正文词数/220 秒 × 0.6 | 客户端 | 文章 pageview 的 15%–40% | 单篇 < 5% 或 > 80% |
| `bounce_rate` | 仅含 1 个 pageview 的会话占比 | 服务端派生 | 55%–80%（长文站） | > 90% |
| `source_share` | direct / internal / search / social / referral 五分类占比 | 服务端派生 | direct 30%–70%，search 10%–40% | search 占比 > 70% 可疑 |
| `outbound_click_rate` | 外链点击 / pageview | 客户端 | 1%–8% | > 30% 疑似爬虫 |
| `subscribe_submit_rate` | 订阅表单提交 / `/newsletter` pageview | 客户端 | 3%–15% | 提交数 > 页面浏览数 |
| `rss_fetch` | 边缘侧 `/rss.xml` GET 数，按 UA 分类为人/聚合器/机器人 | 边缘 | 无先验 | 单日 > 20× 基线 |
| `bot_ratio` | 被边缘判定为机器人且已剔除的比例 | 边缘 | < 10% | > 40% |
| `not_found_rate` | 404 页面浏览 / 全部页面浏览 | 客户端 + 边缘 | < 2% | > 5% |

两条硬规则：

1. **所有面板数字必须能追溯到公式**，面板只做展示，不做二次计算。
2. **任何口径变更必须升版本号**并保留旧口径 90 天，否则历史曲线会无声断裂。

## 4. 埋点模型

> 可执行定义已拆成两份配套文件：[wsa-event-registry.md](wsa-event-registry.md)（事件与属性白名单、丢弃码、保留期）与 [wsa-schema-v1.json](wsa-schema-v1.json)（JSON Schema 2020-12，已用 ajv 跑过 17 条正反用例）。本节只保留设计说明，字段取值以注册表为准。

### 4.1 事件信封（所有事件共用，不允许扩展顶层字段）

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `schema_version` | int | 是 | 当前为 `1` |
| `event_id` | string(uuid v7) | 是 | 客户端生成，服务端以此去重 |
| `site_id` | string | 是 | 站点注册表里的短标识，如 `blog`、`app` |
| `event_name` | string | 是 | 见 4.2，`object_action` 形式 |
| `ts_client` | int(ms) | 是 | 客户端时钟，仅用于检测时钟偏差 |
| `ts_server` | int(ms) | 服务端填 | **唯一权威时间**，聚合只用它 |
| `session_id` | string | 服务端填 | 由服务端按 30 分钟间隔派生，客户端不发送 |
| `visitor_id` | string | 服务端填 | 由服务端用按日轮换盐哈希派生，客户端不发送 |
| `page_path` | string | 是 | 已规范化的路径，不含查询串与尾巴斜杠 |
| `page_template` | enum | 是 | `home` / `list` / `article` / `tag` / `about` / `newsletter` / `404` |
| `referrer` | string | 否 | 客户端**每次都发**，服务端只为会话首个事件保留，已剥离查询串 |
| `context` | object | 是 | 仅 `viewport_bucket`（`sm/md/lg`）与 `lang` |
| `page_meta` | object | 否 | 页面级字段：`article` 带 `slug`/`tags`/`word_count_bucket`，`list` 带 `page_no`，`tag` 带 `tag`，`404` 带 `requested_path` |
| `props` | object | 否 | 事件私有字段，键名白名单校验，总大小 ≤ 1 KB |

约束：单条请求体 ≤ 8 KB；单批次 ≤ 10 条；`props` 内禁止出现邮箱、姓名、IP、URL 查询串。

`device_class`、`browser`、`os`、`country` 全部由服务端从 UA 与边缘地理信息推导，客户端不上报——客户端上报的设备信息既可伪造也没有校验价值。

**客户端不发送任何标识符**：没有 `visitor_id`、没有 Cookie、没有 localStorage ID。这样即使请求被第三方截获，也无法从载荷里关联到人。

### 4.2 事件清单

**自动采集（SDK 内置，接入即生效）**

| 事件名 | 触发时机 | 关键 props |
| --- | --- | --- |
| `page_view` | DOM ready 后首次发送，`pageshow(persisted)` 不重发 | 无 |
| `page_leave` | `visibilitychange` 转隐藏或 `pagehide`，可多次触发，每页上限 5 次 | `visible_ms`（上限 30 分钟）、`scroll_pct`；聚合按 (session, path) 取最大 `visible_ms` |
| `outbound_click` | 点击站外链接 | `href_host`、`link_text_len`（不存文本） |
| `file_download` | 点击 `pdf/zip/dmg` 等 | `ext` |
| `not_found_view` | 404 模板加载 | 无（路径见 `page_meta.requested_path`） |
| `theme_toggle` | 主题切换 | `to`（`light/dark`） |

**语义埋点（页面级，显式调用）**

| 事件名 | 触发时机 | 关键 props |
| --- | --- | --- |
| `article_read_complete` | 满足 3 节定义的完成条件，每页一次 | `word_count_bucket`、`visible_ms` |
| `article_code_copy` | 代码块复制按钮点击 | `block_index` |
| `article_toc_click` | 目录项点击 | `heading_level` |
| `internal_link_click` | 点击站内文章链接 | `target_slug` |
| `newsletter_submit` | 订阅表单提交（仅代表提交，不代表订阅成功） | `placement`（`page/footer`） |
| `rss_click` | 点击 RSS 链接 | `placement` |
| `share_click` | 点击分享入口（如有） | `network` |

命名规范：全部小写下划线，`object_action` 结构；不用 `click_xxx`、`xxx_clicked` 这类同义变体；新增事件必须在注册表里登记，未登记的事件在边缘被丢弃并计入 `dropped_unknown_event`。

### 4.3 身份与会话（无 Cookie）

- `visitor_id = base32(sha256(site_id + 日期 + 轮换盐 + IP + UA 家族)[0:16])`，在边缘计算，盐每日 UTC 00:00 轮换并保留 90 天（与 `raw_events` 保留期一致，否则超期回补无法重算）。跨天不可关联，跨站不可关联，原始 IP 与完整 UA 在写入前丢弃。
- 客户端不持有任何 ID；会话状态放 `sessionStorage`，关闭标签即失效。
- 会话由服务端派生：同 `visitor_id` 相邻事件间隔 ≤ 30 分钟归入同一会话，单会话硬上限 4 小时。多标签页可能被算作一个或两个会话，跨 UTC 零点必然切分，均属已知误差，写进文档，不试图修正。
- 尊重 `DNT: 1` 与 `Sec-GPC: 1`：命中时服务端不生成 `visitor_id`，事件只保留 `page_view` 与边缘计数，`props` 清空。判定放在服务端，客户端标记可伪造。

### 4.4 页面模板映射（本博客）

| 路由 | `page_template` | `page_meta` 必带字段 |
| --- | --- | --- |
| `/` | `home` | 无 |
| `/blog` | `list` | `page_no` |
| `/blog/<slug>` | `article` | `slug`、`tags`、`word_count_bucket` |
| `/tags`、`/tags/<tag>` | `tag` | `tag` |
| `/about` | `about` | 无 |
| `/newsletter` | `newsletter` | 无 |
| 404 | `404` | `requested_path`（去查询串） |

`slug` 必须等于 `page_path` 的最后一段，由边缘校验；不一致整条丢弃，避免面板里出现两个不同口径的文章标识。

`viewport_bucket` 断点与 CSS 对齐：`sm` < 640px、`md` 640–1023px、`lg` ≥ 1024px。

## 5. 采集链路

### 5.1 传输

- 端点：`https://blog.waystoneai.online/__stats/collect`（**同源路径**，由 Cloudflare Worker Route 接管，其余请求原样回源 GitHub Pages）。线上 CSP 以 Cloudflare 注入的响应头为准，`script-src 'self'` 与 `connect-src 'self'` 已覆盖该路径。
- 选同源而非独立统计域名的理由：CSP 的 `connect-src 'self'` 已经覆盖，无需改安全策略；不受第三方 Cookie 策略影响；也不进入常见广告拦截器的域名列表（但**仍可能被泛化规则拦截**，这正是要靠 `collection_rate` 量化而不是假设为零）。
- 发送方式：`navigator.sendBeacon`（`Content-Type: text/plain;charset=UTF-8`，避免预检），不可用时退回 `fetch(keepalive: true)`。
- 批量与重试：同一页面生命周期内合并发送；`pagehide` 时强制 flush。`event_id` 保证重复补发不重复计数，因此 v1 先不落 `sessionStorage` 补发队列（后续版本再加，不影响聚合口径）。
- 发送时机：`page_view` 立即发送（延迟会让快速跳出丢失），后续事件进入 1 秒合并窗口；SDK 单文件、无依赖，不阻塞首屏。

### 5.2 丢失语义

投递语义为**至少一次**，靠 `event_id` 唯一键做幂等，聚合层等价于恰好一次。接受并记录两类真实丢失：JS 未执行（广告拦截、无 JS、企业代理）、页面在 beacon 发出前被强制关闭。前者用边缘差值量化，后者通过 `pagehide` 优先发送压低。

### 5.3 边缘计数（真值来源）

Worker 在 `/__stats/*` 之外再做一件事：对 HTML 文档请求（`Accept` 含 `text/html` 的 GET、非预取、非已知机器人）打点计数，与客户端 beacon 分开存表。两者不混算，只做比对。

这也是 RSS 订阅量、OG 图抓取量、404 真实请求量唯一可得的地方——这些请求不执行 JS。

边缘计数只能作为**下界**：HTML 带 `max-age=600`，同一浏览器 10 分钟内复访不经过边缘。因此采集率可能超过 100%，这是缓存造成的已知现象，不是重复发送。

路由范围要显式收敛：只路由页面路径、`/rss.xml` 与 `/__stats/*`，排除 `/_astro/*`、`/og/*`、`/favicon*`。若用 `/*` 全量路由，静态资源会把 Worker 请求数放大 20–40 倍，免费额度下遇到流量高峰会直接 5xx。

## 6. 存储与聚合

### 6.1 表设计（以 Cloudflare D1 为参考实现，其他后端同构即可）

| 表 | 粒度 | 主键 | 说明 |
| --- | --- | --- | --- |
| `raw_events` | 单事件 | `event_id` | 保留 90 天，用于回补与抽样审计 |
| `edge_requests` | 小时 × 路径 × UA 类别 | 复合 | 保留 400 天 |
| `sessions` | 单会话 | `session_id` | 保留 400 天 |
| `agg_page_daily` | 日 × 站点 × 路径 | 复合 | 长期保留 |
| `agg_event_daily` | 日 × 站点 × 事件 × 来源 | 复合 | 长期保留 |
| `agg_source_daily` | 日 × 站点 × 来源类别 | 复合 | 长期保留 |
| `daily_health` | 日 | 复合 | 采集率、丢弃原因、重复率、时钟偏差 |

不建"用户表"，不建任何以人为粒度的长期表。

### 6.2 调度

| 任务 | 频率 | 时点 | 时效要求 |
| --- | --- | --- | --- |
| 会话派生与写入 | 准实时 | 事件入库触发 | p95 ≤ 60s 可查 |
| 小时聚合 | 每小时 | :05 | 10 分钟内完成 |
| 日聚合 | 每日 | UTC 00:20 | 1 小时内完成 |
| 对账与异常检测 | 每日 | UTC 01:00 | 产出 `daily_health` |
| 原始事件归档 | 每日 | UTC 02:00 | 导出到对象存储后清理过期数据 |

### 6.3 容量与保留

按单站 100 pageview/天、每 pageview 约 6 个事件估算：约 600 事件/天，22 万/年。多站点合计在百万级以内，D1 免费额度（10 万行写入/天、500 万行读取/天）足够。超过阈值时的升级路径依次为：pageview 采样（**不得采样 `newsletter_submit` 等转化事件**）→ 迁到自托管 Postgres → ClickHouse。

`raw_events` 90 天、聚合表永久、边缘表 400 天。D1 自带 30 天时间旅行；每日导出 JSONL/Parquet 到 R2 作为审计底稿，导出失败要告警——没有底稿就等于数字不可复核。

## 7. 准确性验证（本方案的重点）

没有对照物的统计系统只能叫"日志"，不能叫"统计"。四层验证，全部自动化，结果进 `daily_health`。

### L1 合成探针（验证采集管线）

每小时（cron `17 * * * *`）由 Worker 构造 1 条 `page_path=/__probe` 的 `page_view`，带 `X-WSA-Probe: <secret>` 直接走 `handleRequest` 的完整管线：体积/类型 → 校验 → 探针判定 → 限流 → 身份派生 → D1 写入。

- 通过标准：每次探针恰好落 1 行 `is_probe=1` 的记录；`daily_health` 中 `probe_received` 对比 `probe_expected=24`，缺失即链路异常。
- 失败含义：校验规则、密钥、身份派生或 D1 写入断裂。这是最先能发现问题的检查。
- 探针流量由 Worker 依据 secret 头判定（**不信任 UA**，UA 可伪造），写入时打 `is_probe=1`，对账时剔除，避免污染业务数字。
- 取舍：探针不走网络请求，因为 Worker 对同域 URL 的子请求会被路由到源站而不是重新进入采集端；公开 HTTP 入口由人工 curl 与真实流量覆盖。

### L2 边缘对账（验证采集率）

`collection_rate = 客户端 pageview / 边缘顶层导航请求`。

- 分母只统计 `edge_requests.is_nav = 1` 的请求：必须同时满足 `Sec-Fetch-Mode: navigate`、`Sec-Fetch-Dest: document`，且排除 `/rss.xml`。爬虫、RSS 阅读器、链接预览通常不发这些头，也不执行 JS；把它们算进分母会把采集率压到个位数（实测 2026-11-24 只有 3%）。
- 已知偏差：iOS 16.4 之前的 Safari 不发送 Sec-Fetch，分母会偏小，使采集率偏高；这类旧客户端占比很低，超过 130% 时才需要排查。带完整 Sec-Fetch 头的无头浏览器仍可能混入，需靠长期趋势识别。
- 2026-11-23 / 11-24 的 `daily_health` 使用旧分母（含爬虫与 RSS），仅作历史参考，不作为判断依据。
- 每天 01:10 UTC 汇总前一天，写入 `daily_health`（`edge_requests`、`page_views`、`collection_rate`、探针收发数），当前只落库、手动查询。
- 通过标准：日粒度落在 70%–100%；超出区间只记录不告警（拦截率波动是真实信息）。连续 3 天 < 70% 视为异常；> 130% 才排查重复发送或边缘漏计，100%–130% 属浏览器缓存导致的正常现象。
- 已知不可消除的差值：广告拦截、禁用 JS、beacon 前关页、浏览器缓存（使分母偏小）。

### L3 GA 双轨（已取消）

**2026-11-23 决定：移除 GA4。** 线上响应头 CSP 未放行 `googletagmanager.com`，`gtag.js` 从未加载；继续保留只会让页面发起必然失败的第三方请求。仓库内 gtag 脚本与各托管配置中的 GA 域名白名单已删除，L3 不再作为验证层，改为仅用边缘对账（L2）与 Search Console 校验方向。

### L4 抽样审计（验证字段正确性）

每周人工取 20 个会话（按 `session_id` 抽样），核对：路径是否真实存在、来源分类是否正确、`visible_ms` 是否合理、是否有明显爬虫被计入。审计结论写进运维记录，错误率 > 5% 时冻结面板并修口径。

### 数据可用性与已知口径（2026-12-05 补充）

以下口径用于回答"为什么两个数字对不上"。报告、面板与临时查询必须使用同一口径，并在结果旁标注数据截止时间。

**时区**

- `raw_events.ts_server`、`edge_requests.bucket_hour`、`daily_health.day` 均按 **UTC** 存储。按 Asia/Shanghai 出报告时，先用 `+8 小时` 再按日分组；不能直接把 UTC 日行当成本地日数据，否则 UTC 16:00 之后的访问会被拆到两个本地日。

**客户端 PV 与边缘请求不是同一集合**

- `pageview` 是执行了 `/wsa.js` 且成功送达的 `page_view` 事件数。
- `edge_requests` 是 Worker 看到的文档 GET 请求：包含不执行 JS 的爬虫、链接检查器和部分预览器，但不包含浏览器缓存命中的复访。因此它既不是 PV 的超集，也不是子集，只能作为对账对照和请求量下界。
- 预取请求已排除；非顶层导航单独标记 `is_nav = 0`，不进入 `collection_rate` 分母。
- 例：2026-12-03（CST）边缘记录到 13 次顶层导航，但客户端 PV 为 0。这些请求集中在同一小时并连续扫过全站，符合不执行 JS 的链接检查器/爬虫特征，不应解释为 13 次用户访问。

**UV 是按日近似值**

- `visitor_id` 由每日轮换盐 + IP + UA 家族哈希得到，不写 Cookie、不生成长期 ID。
- 因此只能得到 `visitor_daily`：按 UTC 日去重，跨天不可拼接，跨设备/浏览器不可合并；命中 DNT/GPC 时 `visitor_id` 为空，UV 会偏低。
- 报告中写"UV（按日近似）"或 `visitor_daily`；不要把三天的日 UV 相加当作区间 UV，也不要与 GA 的 UV 对齐。

**daily_health 有固定滞后**

- 日对账 cron 为 `10 1 * * *`（UTC），汇总前一天。当天结束后，对应行要到次日 01:10 UTC 才出现，通常在 01:10–01:11 写入。
- 查询"最近 N 天"时，最后一天通常还没有 `daily_health` 行。此时应直接查 `raw_events` / `edge_requests`，或在报告中标注"待对账"，不能把它当作 0。
- 检查最新行：

```sql
SELECT day, page_views, edge_requests, collection_rate, probe_received,
       datetime(computed_at / 1000, 'unixepoch') AS computed_utc
FROM daily_health
ORDER BY day DESC
LIMIT 3;
```

- 若 01:20 UTC 后最新行仍不是"昨天（UTC）"，先检查 Worker 的 cron 触发与日志，再补跑对账；不要用估算值填补缺失日期。

**小样本规则**

- 单日 PV < 100 时，比率类指标（跳出率、阅读完成率、来源占比、`collection_rate`）只记录、不下结论；单日环比也不作为异常判断依据。
- 小样本下，单个爬虫或一次缓存命中就会明显放大边缘请求与 PV 的差异，必须结合 UA 分类和 `is_nav` 一起看。

**当前可用的数据源**

- 唯一可复核的访问数据是 WSA D1：`raw_events`、`edge_requests`、`daily_health`。
- Cloudflare Web Analytics 未在仓库接入，当前凭证也无法读取其面板；Search Console 只提供搜索侧聚合，不提供站内 PV。没有原始服务器访问日志。

### 每日自动化检查清单

| 检查 | 阈值 | 动作 |
| --- | --- | --- |
| 最近事件年龄 | > 10 分钟 | 告警 |
| `daily_health` 最新行 | 01:20 UTC 后仍不是昨天（UTC） | 检查 cron 与 Worker 日志 |
| 探针增量是否精确 | ≠ 预期 | 告警 |
| 采集率 | < 70% 连续 3 天 | 告警 |
| 采集率 | > 130% 连续 2 天 | 排查重复发送 |
| GA 双轨状态 | GA 被 CSP 阻断 | 记为不适用，不判通过 |
| 重复 `event_id` 比例 | > 5% | 告警（重试风暴） |
| 未知事件名丢弃数 | > 100/天 | 告警（SDK 与注册表版本不一致） |
| 时钟偏差中位数 | > 5 分钟 | 记录，不告警 |
| 单日 PV 环比 | 跌幅 > 50% 且当日无部署 | 告警 |
| 机器人比例 | > 40% | 告警（疑似被刷） |

## 8. 及时性

| 层 | 承诺 | 监控方式 |
| --- | --- | --- |
| 事件入库 | p95 ≤ 10s | 入库前后时间差分布 |
| 实时可查 | p95 ≤ 60s | 探针 + 事件年龄 |
| 小时聚合 | 每小时 :15 前完成 | 任务日志 |
| 日聚合 | UTC 01:20 前完成 | 任务日志 |
| 面板刷新 | 30s 轮询 | 前端 |
| 归档导出 | 每日 03:00 前完成 | 导出文件校验和 |

"及时性"必须可证明，所以探针等待窗口（120s）本身就是一条公开承诺：如果 2 分钟内查不到，就是不达标。

`daily_health` 只覆盖已结束的 UTC 日：当天以及次日 01:10 UTC 之前的"昨天"都还没有对应行。引用该表时必须写明数据截止时间；需要当天数据时直接查 `raw_events` / `edge_requests`。

## 9. 通用标准化（多站点复用）

把方案拆成三个可独立版本化的产物，后端可换：

1. **事件规范 `wsa-schema@1`**：JSON Schema，定义 4.1/4.2 的字段、枚举与校验规则，所有实现共用一份。
2. **HTTP 契约 `wsa-collect@1`**：`POST /collect`，请求体为事件数组，响应 `202`；错误码固定（`400` 载荷非法、`403` 站点未授权、`413` 超限、`429` 限流，限流由 D1/KV 计数实现，免费版没有按路径的原生限流）。任何后端只要实现这 4 个码就能替换。
3. **SDK `wsa-sdk@1`**：单文件、无依赖，ESM 加载（`<script type="module" src="/wsa.js">`）；页面在加载它之前注入 `window.__wsaConfig = { site, endpoint, template, meta, words }`，未注入则不初始化。

多站点接入只需要三件事：

| 步骤 | 内容 | 验收 |
| --- | --- | --- |
| 1 | 在站点注册表加一条：`site_id`、允许的 origin、模板路由规则、保留期 | 边缘对未登记 origin 返回 403 |
| 2 | 页面注入 SDK，声明 `site_id` | 探针能查到该站点数据 |
| 3 | 在边缘路由该域名的 `__stats/*` 与页面路径 | 采集率进入 70%–100%，或落在已知缓存偏差范围内 |

隔离原则：数据按 `site_id` **逻辑分区**（单库 + 复合索引 + 按站点视图）。D1 没有表分区能力，多库会让跨站查询需要合并多个 binding，反而增加维护面。查询接口强制带 `site_id`；**不提供跨站访客合并**；跨站对比只允许在聚合层做，且只对比比例类指标。

拓扑三选一，按站点规模决定：

- A（推荐，小站）：每个域名各自挂 Worker Route，共用同一 D1。
- B（多域名统一入口）：`stats.<主域>/collect` + Origin 白名单，需改各站 CSP。
- C（自托管）：VPS 上 Docker 跑 Go/Node 服务 + Postgres，前面 Caddy，适合需要长期留存原始数据的场景。

版本策略：schema 只增字段不删不改变语义；SDK 与 schema 主版本必须匹配，边缘对不匹配的请求返回 400 并记录，不允许静默丢弃。

## 10. 成本与配额（Cloudflare 参考实现）

| 资源 | 免费额度 | 本场景预估 | 余量 |
| --- | --- | --- | --- |
| Workers 请求 | 10 万/天 | 约 2–4 千/天（仅路由页面路径 + `/rss.xml` + `/__stats/*`；若路由 `/*`，静态资源会放大约 20–40 倍） | 充足，但需守住路由范围 |
| D1 写入 | 10 万行/天 | 约 1 千行/天 | 充足 |
| D1 存储 | 5 GB | 每年 < 100 MB | 充足 |
| R2 归档 | 10 GB 免费 | 每年 < 50 MB | 充足 |

主要成本不是钱，是**维护面**：Worker、D1、定时任务、探针、告警五处需要一起活着。这是必须接受的代价，换来的是数字可复核。

## 11. 实施阶段与验收标准

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| P0（本轮） | 本文档 + 事件注册表 + JSON Schema | 评审通过，口径无歧义（v0.2 已修订） |
| P1 | 采集端骨架：`/__stats/collect`、校验、落库、边缘计数 | 手工发 3 条合法与 3 条非法事件，结果符合预期 |
| P2 | SDK 接入博客，**影子模式**（只写库不出面板） | 跑通 L1 探针；采集率连续 7 天在 70%–100% |
| P3 | 面板与告警；GA 双轨（仅当 GA 已恢复） | L3 达标，或按规则记为不适用 |
| P4 | 第二个站点接入，验证标准可复用 | 接入清单 3 步内完成，无需改采集端代码 |

## 12. 风险与待决项

| 项 | 说明 | 建议 |
| --- | --- | --- |
| 后端口径未定 | D1 / 自托管 Postgres / 托管第三方埋点 | 先按 D1 做参考实现，契约不变即可迁移 |
| About 页与运维文档冲突 | 已有文案承诺"无分析" | 已改写为"无 Cookie、无跨站追踪的第一方统计"（2026-11-23） |
| GA 已移除 | 线上 CSP 未放行 GA 域名，数据为空 | 已删除 gtag 与各托管配置中的 GA 白名单；验证改用 L1/L2 + Search Console |
| CSP 不在仓库里 | 线上 CSP/HSTS 由 Cloudflare 注入，与仓库 meta CSP 不一致 | 任何域名白名单变更必须改 Cloudflare 规则并同步 meta，避免再次出现"以为生效其实被拦" |
| 浏览器缓存 | HTML `max-age=600`，边缘计数为下界 | 采集率允许 >100%，仅 >130% 才排查重复发送 |
| P4 第二站点 | `waystoneai.online` 是否有可统计站点未确认 | 先确认实际站点，否则改用其他已上线站点 |
| 告警通道 | 邮件 / 飞书 / Telegram | 先只落库、手动查；稳定后再接飞书 webhook |
| 面板是否公开 | 公开统计可作透明度信号，也暴露流量规模 | 建议先内部，稳定 3 个月后再决定 |
| 公开写入端点 | `/collect` 同源可调用，任何人都能伪造事件 | origin 校验 + 限流 + 每日异常检测；接受"可被刷"的风险，不做对抗性域名混淆 |
| 广告拦截误伤 | `__stats` 路径仍可能被泛化规则拦截 | 已用采集率量化，不做对抗性域名伪装 |
| 探针成本 | 每小时 1 条合成事件 | 可接受；仅 24 行/天，且对账时剔除 |
| 时钟漂移 | 客户端时间不可靠 | 已明确以服务端时间为准 |

---

## 附录 A：事件注册表

已落地为 [wsa-event-registry.md](wsa-event-registry.md)（事件与属性白名单、页面级字段、服务端派生字段、丢弃码、保留期与采样）。注册表是唯一事实来源，SDK、边缘校验、聚合 SQL、面板都从它生成；未登记事件一律丢弃并计入健康指标。

## 附录 B：命名与目录约定

- 事件名：`object_action`，小写下划线，不加版本号。
- 属性名：小写下划线，单位后缀显式（`_ms`、`_pct`、`_count`）。
- 站点标识：`site_id` 用短横线小写，与域名解耦（域名可迁，标识不可变）。
- 文档：口径变更写进本文件末尾的变更记录，不新开文档。
