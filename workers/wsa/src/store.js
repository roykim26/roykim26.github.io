// D1 存储层：handler 只依赖这层接口，测试用内存实现替换（见 test/handler.test.js）。
export class D1Store {
  constructor(db) {
    this.db = db;
  }

  // 幂等：event_id 是主键，重复补发不会重复计数
  async insertEvents(rows) {
    if (!rows.length) return 0;

    const sql = `INSERT OR IGNORE INTO raw_events (
      event_id, schema_version, site_id, event_name, ts_client, ts_server,
      visitor_id, session_id, session_start, page_path, page_template, referrer,
      viewport_bucket, lang, page_meta, props, country, device_class, browser, os,
      is_bot, is_probe, ingest_source
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

    const statement = this.db.prepare(sql);
    const batch = rows.map((row) =>
      statement.bind(
        row.event_id,
        row.schema_version,
        row.site_id,
        row.event_name,
        row.ts_client,
        row.ts_server,
        row.visitor_id,
        row.session_id,
        row.session_start,
        row.page_path,
        row.page_template,
        row.referrer,
        row.viewport_bucket,
        row.lang,
        row.page_meta,
        row.props,
        row.country,
        row.device_class,
        row.browser,
        row.os,
        row.is_bot,
        row.is_probe,
        row.ingest_source,
      ),
    );

    const results = await this.db.batch(batch);
    return results.reduce((total, result) => total + (result?.meta?.changes ?? 0), 0);
  }

  async lastEvent(visitorId) {
    const row = await this.db
      .prepare(
        'SELECT ts_server, session_id, session_start FROM raw_events WHERE visitor_id = ? ORDER BY ts_server DESC LIMIT 1',
      )
      .bind(visitorId)
      .first();
    return row ?? null;
  }

  async bumpEdge({ bucketHour, siteId, path, uaClass, isBot, isProbe }) {
    await this.db
      .prepare(
        `INSERT INTO edge_requests (bucket_hour, site_id, path, ua_class, is_bot, is_probe, count)
         VALUES (?,?,?,?,?,?,1)
         ON CONFLICT(bucket_hour, site_id, path, ua_class, is_bot, is_probe)
         DO UPDATE SET count = count + 1`,
      )
      .bind(bucketHour, siteId, path, uaClass, isBot, isProbe)
      .run();
  }

  async bumpRate(key, windowStart) {
    await this.db
      .prepare(
        `INSERT INTO rate_limit (key, window_start, count) VALUES (?,?,1)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN window_start = excluded.window_start THEN count + 1 ELSE 1 END,
           window_start = excluded.window_start`,
      )
      .bind(key, windowStart)
      .run();

    const row = await this.db
      .prepare('SELECT count FROM rate_limit WHERE key = ?')
      .bind(key)
      .first();
    return row?.count ?? 1;
  }
}
