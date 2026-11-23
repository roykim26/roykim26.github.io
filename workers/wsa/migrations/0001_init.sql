-- WSA 采集端 P1 表结构（方案 §6.1）
-- 只存聚合所需字段：不存原始 IP、不存完整 UA、不存查询串。

CREATE TABLE IF NOT EXISTS raw_events (
  event_id       TEXT PRIMARY KEY,
  schema_version INTEGER NOT NULL,
  site_id        TEXT NOT NULL,
  event_name     TEXT NOT NULL,
  ts_client      INTEGER NOT NULL,
  ts_server      INTEGER NOT NULL,
  visitor_id     TEXT,
  session_id     TEXT,
  session_start  INTEGER,
  page_path      TEXT NOT NULL,
  page_template  TEXT NOT NULL,
  referrer       TEXT,
  viewport_bucket TEXT NOT NULL,
  lang           TEXT NOT NULL,
  page_meta      TEXT,
  props          TEXT,
  country        TEXT,
  device_class   TEXT NOT NULL,
  browser        TEXT NOT NULL,
  os             TEXT NOT NULL,
  is_bot         INTEGER NOT NULL DEFAULT 0,
  is_probe       INTEGER NOT NULL DEFAULT 0,
  ingest_source  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_raw_events_visitor ON raw_events (visitor_id, ts_server DESC);
CREATE INDEX IF NOT EXISTS idx_raw_events_site_time ON raw_events (site_id, ts_server);
CREATE INDEX IF NOT EXISTS idx_raw_events_path_time ON raw_events (page_path, ts_server);

-- 边缘计数：浏览器缓存命中不产生请求，因此该表是 pageview 的下界（方案 §5.3）
CREATE TABLE IF NOT EXISTS edge_requests (
  bucket_hour TEXT NOT NULL,
  site_id     TEXT NOT NULL,
  path        TEXT NOT NULL,
  ua_class    TEXT NOT NULL,
  is_bot      INTEGER NOT NULL,
  is_probe    INTEGER NOT NULL,
  count       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_hour, site_id, path, ua_class, is_bot, is_probe)
);

-- 采集端限流（429）；窗口按分钟对齐
CREATE TABLE IF NOT EXISTS rate_limit (
  key          TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL DEFAULT 0
);
