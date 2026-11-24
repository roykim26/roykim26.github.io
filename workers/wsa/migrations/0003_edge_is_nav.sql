-- 给边缘计数增加 is_nav 维度：只有顶层导航才作为对账分母。
-- 旧数据无法回溯 Sec-Fetch 头，按 1 保留，便于对比修复前后的差异。
CREATE TABLE edge_requests_next (
  bucket_hour TEXT NOT NULL,
  site_id     TEXT NOT NULL,
  path        TEXT NOT NULL,
  ua_class    TEXT NOT NULL,
  is_bot      INTEGER NOT NULL,
  is_probe    INTEGER NOT NULL,
  is_nav      INTEGER NOT NULL DEFAULT 1,
  count       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_hour, site_id, path, ua_class, is_bot, is_probe, is_nav)
);

INSERT INTO edge_requests_next (
  bucket_hour, site_id, path, ua_class, is_bot, is_probe, is_nav, count
)
SELECT bucket_hour, site_id, path, ua_class, is_bot, is_probe, 1, count
FROM edge_requests;

DROP TABLE edge_requests;
ALTER TABLE edge_requests_next RENAME TO edge_requests;
