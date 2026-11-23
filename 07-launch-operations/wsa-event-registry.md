# WSA 事件注册表 v1

> 配套文件：[wsa-schema-v1.json](wsa-schema-v1.json) ｜ 方案：[self-hosted-analytics-spec.md](self-hosted-analytics-spec.md)
> 本表是 SDK、边缘校验、聚合 SQL、面板的**唯一事实来源**。两者不一致时，先改本表，再同步 schema。

## 1. 使用方式

| 使用方 | 依赖本表的方式 |
| --- | --- |
| SDK | 只发送 §4–§6 列出的字段与 §3 登记的事件，其余一律不发 |
| 边缘校验 | 按 §2–§3 校验；未登记事件、未登记属性、越界取值整条丢弃 |
| 聚合任务 | 指标口径与 §7 的服务端字段一一对应 |
| 面板 | 只展示 §2 已登记事件派生出的指标，不临时拼事件 |
| 新增埋点 | 先在本表登记（含 `launch_phase`），再改 schema，最后才改 SDK |

变更规则：只增不改语义；删除属性或变更类型必须升主版本并保留旧口径 90 天。每项变更写进 §10。

## 2. 站点注册表

| `site_id` | 允许的 origin | 启用事件 | 采样 | `raw_events` 保留 | 上线阶段 |
| --- | --- | --- | --- | --- | --- |
| `blog` | `https://blog.waystoneai.online` | 全部 | 100% | 90 天 | P2 |
| `waystone` | `https://waystoneai.online` | 全部 | 100% | 90 天 | P4（待确认该域是否有可统计站点） |

`site_id` 与域名解耦：域名迁移不换标识，否则历史数据会断成两段。

## 3. 事件定义

| 事件名 | 触发时机 | 必填 props | 可选 props | 允许采样 | 阶段 |
| --- | --- | --- | --- | --- | --- |
| `page_view` | DOM ready 后首个事件；`pageshow(persisted)` 不重发 | 无 | 无 | 是 | P2 |
| `page_leave` | `visibilitychange` 转隐藏或 `pagehide`，可多次触发，每页最多 5 次 | `visible_ms`、`scroll_pct` | 无 | 否 | P2 |
| `outbound_click` | 点击站外链接（含 `nofollow` 外链） | `href_host` | `link_text_len` | 否 | P2 |
| `file_download` | 点击可下载文件 | `ext` | 无 | 否 | P2 |
| `not_found_view` | 404 模板加载 | 无 | 无 | 是 | P2 |
| `theme_toggle` | 用户主动切换主题 | `to` | 无 | 否 | P2 |
| `article_read_complete` | 满足阅读完成条件（见方案 §3），每页最多 1 次 | `word_count_bucket`、`visible_ms` | 无 | 否 | P2 |
| `article_code_copy` | 代码块复制按钮点击 | `block_index` | 无 | 否 | P3 |
| `article_toc_click` | 目录项点击 | `heading_level` | 无 | 否 | P3 |
| `internal_link_click` | 点击指向本站其他文章的链接 | `target_slug` | 无 | 否 | P3 |
| `newsletter_submit` | 订阅表单提交（**仅代表提交动作**） | `placement` | 无 | 否 | P2 |
| `rss_click` | 点击 RSS 链接 | `placement` | 无 | 否 | P2 |
| `share_click` | 点击分享入口（如启用） | `network` | 无 | 否 | P3 |

补充约定：

- `not_found_view` 的路径由 `page_meta.requested_path` 携带，不放 `props`。
- `newsletter_submit` 不能叫 `newsletter_subscribe`：表单直接 POST 到 Buttondown，本站拿不到订阅成功回执，命名必须与实际可观测性一致。
- `page_leave` 不采样：它是停留时长与阅读完成的唯一来源，采样会让均值失真。

## 4. 事件信封（客户端必填）

| 字段 | 必填 | 约束 |
| --- | --- | --- |
| `schema_version` | 是 | 固定为 `1` |
| `event_id` | 是 | UUID v7，服务端幂等键 |
| `site_id` | 是 | 与 §2 注册表一致 |
| `event_name` | 是 | §3 白名单 |
| `ts_client` | 是 | 毫秒时间戳，仅用于计算与服务端的时钟偏差 |
| `sdk_version` | 否 | 语义化版本，用于定位 SDK 与注册表版本错配 |
| `page_path` | 是 | 规范化路径，无查询串与片段，除根路径外无尾斜杠 |
| `page_template` | 是 | `home/list/article/tag/about/newsletter/404` |
| `referrer` | 否 | 客户端每次都发，服务端只为会话首个事件保留 |
| `context` | 是 | 仅 `viewport_bucket`（`sm/md/lg`）与 `lang` |
| `page_meta` | 视模板 | 见 §6 |
| `props` | 视事件 | 见 §5 |

服务端补齐 `ts_server`、`visitor_id`、`session_id`、设备与地区字段后入库，客户端不发送这些字段。

## 5. 属性字典（`props` 全量白名单）

| 属性 | 类型 | 取值 / 约束 | 用于 | 说明 |
| --- | --- | --- | --- | --- |
| `visible_ms` | integer | 0–1 800 000 | `page_leave`、`article_read_complete` | 可见时长，上限 30 分钟，后台标签不计 |
| `scroll_pct` | integer | 0–100 | `page_leave` | 滚动覆盖百分比，取整 |
| `href_host` | string | 域名，≤253，小写 | `outbound_click` | 只存主机名，不存完整 URL |
| `link_text_len` | integer | 0–300 | `outbound_click` | 锚文本长度，不存文本本身 |
| `ext` | enum | `pdf/zip/dmg/tar/gz/csv/json/md/txt/epub` | `file_download` | 扩展名白名单 |
| `to` | enum | `light` / `dark` | `theme_toggle` | 切换后的主题 |
| `word_count_bucket` | enum | `lt_500` / `500_1000` / `1000_2000` / `gt_2000` | `article_read_complete` | 与 `page_meta` 同名字段保持一致 |
| `block_index` | integer | 0–99 | `article_code_copy` | 代码块在文中的序号 |
| `heading_level` | integer | 2–4 | `article_toc_click` | 目录层级 |
| `target_slug` | string | 小写连字符，≤96 | `internal_link_click` | 目标文章 slug |
| `placement` | enum | `newsletter_submit`：`page/footer`；`rss_click`：`page/footer/header` | 两事件 | 入口位置 |
| `network` | enum | `x/linkedin/email/copy/other` | `share_click` | 分享渠道 |

`props` 硬约束：每个事件最多 6 个键，单值字符串 ≤128 字符，总大小 ≤1 KB，禁止嵌套对象与数组。

## 6. 页面级字段（`page_meta`）

| 字段 | 必带条件 | 约束 |
| --- | --- | --- |
| `slug` | `page_template = article` | 小写连字符，且必须等于 `page_path` 最后一段 |
| `tags` | `page_template = article` | 1–4 个，去重，小写连字符 |
| `word_count_bucket` | `page_template = article` | 与正文词数同桶 |
| `page_no` | `page_template = list` | ≥1，首页为 1 |
| `tag` | `page_template = tag` | 标签页当前标签 |
| `requested_path` | `page_template = 404` | 已剥离查询串，≤512 字符 |

## 7. 服务端派生字段（客户端不发送）

| 字段 | 来源 | 规则 |
| --- | --- | --- |
| `ts_server` | Worker 接收时刻 | 唯一权威时间，聚合只用它 |
| `visitor_id` | `base32(sha256(site_id + UTC 日期 + 当日盐 + IP + UA 家族))[0:16]` | 盐保留 90 天以支持回补；命中 DNT/GPC 时为 `null`；原始 IP、完整 UA 不落库 |
| `session_id` | 同 `visitor_id` 相邻事件间隔 ≤30 分钟 | 会话上限 4 小时；`visitor_id` 为空时也为 `null` |
| `country` | `request.cf.country` | 仅国家代码，不存城市 |
| `device_class` | UA 解析 | `desktop/mobile/tablet/bot/unknown` |
| `browser` | UA 解析 | `chrome/safari/firefox/edge/other/unknown` |
| `os` | UA 解析 | `windows/macos/ios/android/linux/other/unknown` |
| `is_bot` | 边缘判定 | `request.cf.verifiedBot` + UA 规则；不依赖付费 Bot Score |
| `is_probe` | 探针标记头 | 聚合时剔除，健康表单独计数 |
| `ingest_source` | 写入路径 | `beacon` 或 `edge` |

## 8. 校验与丢弃码

**HTTP 层（客户端可见）**

| 码 | 含义 | 客户端行为 |
| --- | --- | --- |
| `202` | 已接收 | 从队列删除 |
| `400` | 载荷非法（schema 不通过、批次 >10、事件名未登记） | 不重试，丢弃该批 |
| `403` | origin 与 `site_id` 不匹配 | 不重试，记录并告警 |
| `413` | 请求体 >8 KB | 拆批后重试一次 |
| `429` | 限流 | 退避后重试，队列上限 20 条 |

**内部丢弃（写 `ingest_health`，不暴露给客户端）**

| 码 | 触发 |
| --- | --- |
| `dropped_unknown_event` | 事件名不在 §3 |
| `dropped_unknown_prop` | 属性不在 §4 或不属于该事件 |
| `dropped_invalid_value` | 枚举越界、数值越界、`slug` 与路径不一致 |
| `dropped_duplicate` | 同 `event_id` 已入库 |
| `dropped_bot` | `is_bot = true` |
| `dropped_optout` | DNT/GPC，仅保留 `page_view` 极简形态 |

## 9. 保留期与采样

| 数据 | 保留 | 说明 |
| --- | --- | --- |
| `raw_events` | 90 天 | 回补与抽样审计；每日导出归档后清理 |
| `edge_requests` | 400 天 | 边缘真值，用于采集率与 RSS 抓取 |
| `sessions` | 400 天 | 服务端派生，可用于回算口径 |
| 聚合表 | 永久 | 面板与历史曲线依赖 |
| 归档 | 永久 | 每日 JSONL/Parquet 导出到对象存储 |

采样规则：仅在单站日事件量持续 >50 万时启用；只允许采样 `page_view` 与 `not_found_view` 这两个高频事件。低频事件采样后绝对数失去意义，且 §3 中"允许采样 = 否"的事件永不采样。采样期间所有比例类指标按采样率加权，绝对数标注为估算值。

## 10. 变更记录

| 版本 | 日期 | 变更 | 影响 |
| --- | --- | --- | --- |
| v1.0-draft | 2026-11-23 | 初稿：13 个事件、12 个属性、服务端派生字段与丢弃码 | 无（尚未实现） |
| v1.1-draft | 2026-11-23 | 评审修订：补事件信封表；`page_leave` 改为每页最多 5 次；盐保留期改 90 天；采样白名单收窄为 `page_view`/`not_found_view` | 无（尚未实现） |
