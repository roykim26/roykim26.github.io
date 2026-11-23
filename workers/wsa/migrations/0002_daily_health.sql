-- L1/L2 每日健康度：探针到达数 + 边缘/beacon 对账结果。
-- 只落库、不告警；后续接飞书时直接读这张表。
CREATE TABLE IF NOT EXISTS daily_health (
  day TEXT NOT NULL,
  site_id TEXT NOT NULL,
  edge_requests INTEGER NOT NULL DEFAULT 0,
  page_views INTEGER NOT NULL DEFAULT 0,
  collection_rate REAL,
  probe_expected INTEGER NOT NULL DEFAULT 0,
  probe_received INTEGER NOT NULL DEFAULT 0,
  computed_at INTEGER NOT NULL,
  PRIMARY KEY (day, site_id)
);
