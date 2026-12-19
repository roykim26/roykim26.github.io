# 博客定时发布说明

> 适用：BQ or Bust 推广系列第 2–6 篇。
> 机制：文章先以 `draft: true` 合入 `main`，GitHub Actions 每天检查一次，到期自动把 `draft` 改为 `false`、构建验证、提交并触发 GitHub Pages 部署。

## 1. 排期

| # | 发布日 | Slug | `utm_source` |
| --- | --- | --- | --- |
| 2 | 2027-01-19 | `browser-game-text-mode` | `blog-text-mode` |
| 3 | 2027-02-02 | `daily-marathon-without-accounts` | `blog-daily-board` |
| 4 | 2027-02-16 | `sixty-four-events` | `blog-event-pool` |
| 5 | 2027-03-02 | `game-legible-to-crawlers` | `blog-crawlers` |
| 6 | 2027-03-16 | `first-run-without-tutorial` | `blog-first-run` |

## 2. 自动发布链路

工作流：`.github/workflows/publish-scheduled.yml`

- 每天 `01:00 UTC`（北京时间 09:00）运行；也支持在 Actions 页面手动 `workflow_dispatch`。
- `scripts/publish-scheduled.mjs` 扫描 `src/content/blog/*.md`，找出所有 `draft: true` 且 `pubDate <= 当天 UTC 日期` 的文章，将其 `draft` 改为 `false`。
- 如果当天没有到期文章，流程直接结束，不安装依赖、不构建、不提交。
- 有到期文章时：`npm ci` → `npm run build` → `npm run test:links` → `npm run test:seo` → 提交并推送 `main` → 调起 `deploy-pages.yml` 部署。
- 如果某天没跑或运行失败，下一次成功运行会补发所有已到期草稿；不会丢排期。

## 3. 日常检查

```bash
# 看最近几次定时发布运行
gh run list --repo roykim26/roykim26.github.io --workflow "Publish scheduled posts" --limit 10

# 手动 dry-run（只报告到期文章，不改文件、不部署）
gh workflow run publish-scheduled.yml --repo roykim26/roykim26.github.io --ref main -f dry_run=true

# 本地 dry-run（模拟某一天）
node scripts/publish-scheduled.mjs --dry-run --date=2027-01-19
```

## 4. 调整排期

- 改发布日期：直接改文章 frontmatter 的 `pubDate`（`YYYY-MM-DD`），保持 `draft: true`。
- 临时撤下某篇：保持 `draft: true`，或把 `pubDate` 往后移。
- 手动提前发布：本地执行 `node scripts/publish-scheduled.mjs --date=YYYY-MM-DD` 后按正常流程提交、推送并等待 Pages 部署。
- 不要同时手改 `draft` 又保留旧 `pubDate`，否则会绕开定时流程的语义。

## 5. 注意

- 定时任务运行在 GitHub 云端，不依赖本机电脑或 Orca 是否开机。
- 发布提交使用 `GITHUB_TOKEN`，它触发的普通 `push` 不会联动其他工作流；因此工作流最后显式 `gh workflow run deploy-pages.yml`。GitHub 对 `workflow_dispatch` 不做该限制。
- 如果长时间没有仓库活动，GitHub 可能停用定时工作流；当前排期间隔最长为 31 天，且发布提交会刷新活动记录。若发现定时任务不再运行，先检查 Actions 页面是否有停用提示并重新启用。
