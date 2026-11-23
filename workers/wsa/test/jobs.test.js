import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleRequest } from '../src/handler.js';
import { D1Store } from '../src/store.js';
import { PROBE_PATH, reconcileDay, runProbe } from '../src/jobs.js';
import { toD1 } from './sqlite-d1.js';

let DatabaseSync;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch {
  DatabaseSync = undefined;
}

const ORIGIN = 'https://blog.waystoneai.online';
const SECRET = 'probe-secret';
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const NOW = Date.now();
const DAY = new Date(NOW).toISOString().slice(0, 10);
const skip = DatabaseSync ? false : '当前 Node 没有 node:sqlite';

function openDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../migrations/0002_daily_health.sql', import.meta.url), 'utf8'));
  return sqlite;
}

const env = () => ({
  DB: {},
  WSA_MASTER_SECRET: 'master-secret',
  WSA_PROBE_SECRET: SECRET,
});

test('L1 探针：合成事件通过完整管线并标记 is_probe', { skip }, async () => {
  const sqlite = openDb();
  const store = new D1Store(toD1(sqlite));

  const result = await runProbe({ store, env: env(), now: NOW });
  assert.deepEqual(result, { ok: true, status: 202 });

  const rows = sqlite
    .prepare('SELECT page_path, page_template, is_probe, is_bot FROM raw_events')
    .all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].page_path, PROBE_PATH);
  assert.equal(rows[0].page_template, 'home');
  assert.equal(rows[0].is_probe, 1);
  assert.equal(rows[0].is_bot, 0);
  sqlite.close();
});

test('L1 探针：缺少密钥时不写库', async () => {
  const result = await runProbe({ store: null, env: {}, now: NOW });
  assert.deepEqual(result, { ok: false, reason: 'probe_secret_missing' });
});

test('L2 对账：排除探针与爬虫，写入 daily_health', { skip }, async () => {
  const sqlite = openDb();
  const store = new D1Store(toD1(sqlite));

  for (const path of ['/', '/blog/a', '/blog/a']) {
    await store.bumpEdge({
      bucketHour: `${DAY}T03`,
      siteId: 'blog',
      path,
      uaClass: 'desktop|chrome|windows',
      isBot: 0,
      isProbe: 0,
    });
  }
  await store.bumpEdge({
    bucketHour: `${DAY}T03`,
    siteId: 'blog',
    path: '/',
    uaClass: 'bot|crawler|other',
    isBot: 1,
    isProbe: 0,
  });

  const post = (events, headers = {}) =>
    handleRequest(
      new Request(`${ORIGIN}/__stats/collect`, {
        method: 'POST',
        headers: {
          'content-type': 'text/plain;charset=UTF-8',
          'sec-fetch-site': 'same-origin',
          'user-agent': CHROME,
          ...headers,
        },
        body: JSON.stringify(events),
      }),
      { store, env: env(), now: NOW, fetchImpl: async () => new Response('origin') },
    );

  const base = {
    schema_version: 1,
    site_id: 'blog',
    event_name: 'page_view',
    ts_client: NOW,
    page_path: '/',
    page_template: 'home',
    context: { viewport_bucket: 'md', lang: 'en' },
  };

  await post([{ ...base, event_id: '0192f1a0-0000-7000-8000-000000000001' }]);
  await post([{ ...base, event_id: '0192f1a0-0000-7000-8000-000000000002' }]);
  await post(
    [
      {
        ...base,
        event_id: '0192f1a0-0000-7000-8000-000000000003',
        page_path: PROBE_PATH,
      },
    ],
    { 'x-wsa-probe': SECRET },
  );

  const row = await reconcileDay({ store, day: DAY, now: NOW });
  assert.deepEqual(row, {
    day: DAY,
    siteId: 'blog',
    edgeRequests: 3,
    pageViews: 2,
    collectionRate: 66.67,
    probeExpected: 24,
    probeReceived: 1,
    computedAt: NOW,
  });

  const stored = sqlite.prepare('SELECT * FROM daily_health').all();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].day, DAY);
  assert.equal(stored[0].collection_rate, 66.67);
  sqlite.close();
});
