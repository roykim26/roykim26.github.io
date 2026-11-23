import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../src/handler.js';

const ORIGIN = 'https://blog.waystoneai.online';
const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const uuid = (n) => `0192f1a0-7c4d-7a1e-9b2c-3d4e5f60${String(n).padStart(4, '0')}`;

class MemoryStore {
  constructor() {
    this.events = [];
    this.edge = new Map();
    this.rates = new Map();
  }

  async insertEvents(rows) {
    let inserted = 0;
    for (const row of rows) {
      if (!this.events.some((event) => event.event_id === row.event_id)) {
        this.events.push(row);
        inserted += 1;
      }
    }
    return inserted;
  }

  async lastEvent(visitorId) {
    let latest = null;
    for (const event of this.events) {
      if (event.visitor_id === visitorId && (!latest || event.ts_server > latest.ts_server)) {
        latest = event;
      }
    }
    return latest;
  }

  async bumpEdge(bucket) {
    const key = [bucket.bucketHour, bucket.siteId, bucket.path, bucket.uaClass, bucket.isBot, bucket.isProbe].join('|');
    this.edge.set(key, (this.edge.get(key) || 0) + 1);
  }

  async bumpRate(key, windowStart) {
    const current = this.rates.get(key);
    if (!current || current.window !== windowStart) {
      this.rates.set(key, { window: windowStart, count: 1 });
      return 1;
    }
    current.count += 1;
    return current.count;
  }

  edgeTotal() {
    return [...this.edge.values()].reduce((total, value) => total + value, 0);
  }
}

const event = (n, overrides = {}) => ({
  schema_version: 1,
  event_id: uuid(n),
  site_id: 'blog',
  event_name: 'page_view',
  ts_client: T0,
  page_path: '/blog/the-migration-nobody-noticed',
  page_template: 'article',
  context: { viewport_bucket: 'lg', lang: 'en' },
  page_meta: {
    slug: 'the-migration-nobody-noticed',
    tags: ['architecture', 'migration'],
    word_count_bucket: '1000_2000',
  },
  referrer: 'https://news.ycombinator.com/item?id=1',
  ...overrides,
});

function collectRequest(payload, { origin = ORIGIN, headers = {}, method = 'POST', body } = {}) {
  return new Request(`${ORIGIN}/__stats/collect`, {
    method,
    headers: {
      'content-type': 'text/plain;charset=UTF-8',
      'user-agent': CHROME,
      ...(origin ? { origin } : {}),
      ...headers,
    },
    body: method === 'GET' ? undefined : (body ?? JSON.stringify(payload)),
  });
}

function call(request, store, now = T0, envExtra = {}) {
  return handleRequest(request, {
    store,
    env: {
      DB: {},
      WSA_MASTER_SECRET: 'test-master-secret',
      WSA_PROBE_SECRET: 'probe-secret',
      ...envExtra,
    },
    now,
    fetchImpl: async () => new Response('origin-ok', { status: 200 }),
  });
}

test('三条合法事件写入，身份与会话由服务端派生', async () => {
  const store = new MemoryStore();
  const payload = [
    event(1),
    event(2, { event_name: 'page_leave', props: { visible_ms: 42000, scroll_pct: 88 } }),
    event(3, { event_name: 'internal_link_click', props: { target_slug: 'boring-architecture' } }),
  ];

  const response = await call(collectRequest(payload), store);
  assert.equal(response.status, 202);

  const body = await response.json();
  assert.deepEqual(body, { accepted: 3, received: 3 });
  assert.equal(store.events.length, 3);

  const [first] = store.events;
  assert.match(first.visitor_id, /^[a-z2-7]{26}$/);
  assert.match(first.session_id, /^[0-9a-f]{16}$/);
  assert.equal(first.session_start, T0);
  assert.equal(first.referrer, 'https://news.ycombinator.com/item?id=1');
  assert.equal(first.country, null);
  assert.equal(first.device_class, 'desktop');
  assert.equal(first.browser, 'chrome');
  assert.equal(first.os, 'windows');
  assert.equal(first.is_probe, 0);
  assert.equal(first.ingest_source, 'beacon');
  assert.ok(store.events.every((row) => row.session_id === first.session_id));
});

test('非法事件整批拒绝并返回原因', async () => {
  const invalid = [
    ['unknown_event', event(4, { event_name: 'click_stuff' })],
    ['page_path', event(5, { page_path: '/blog/' })],
    ['page_meta_required', event(6, { page_meta: undefined })],
  ];

  for (const [reason, payload] of invalid) {
    const store = new MemoryStore();
    const response = await call(collectRequest([payload]), store);
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.error, 'invalid_payload');
    assert.ok(String(body.reason).startsWith(reason), `期望 ${reason}，实际 ${body.reason}`);
    assert.equal(store.events.length, 0);
  }
});

test('未知站点与错误来源返回 403', async () => {
  const store = new MemoryStore();

  const unknownSite = await call(collectRequest([event(7, { site_id: 'nope' })]), store);
  assert.equal(unknownSite.status, 403);

  const badOrigin = await call(collectRequest([event(8)], { origin: 'https://evil.example' }), store);
  assert.equal(badOrigin.status, 403);

  const sameOriginMeta = await call(
    collectRequest([event(9)], { origin: null, headers: { 'sec-fetch-site': 'same-origin' } }),
    store,
  );
  assert.equal(sameOriginMeta.status, 202);
});

test('超出体积与错误内容类型返回 413 / 400', async () => {
  const store = new MemoryStore();

  const tooLarge = await call(collectRequest(null, { body: 'x'.repeat(8200) }), store);
  assert.equal(tooLarge.status, 413);

  const wrongType = await call(
    collectRequest([event(10)], { headers: { 'content-type': 'application/x-www-form-urlencoded' } }),
    store,
  );
  assert.equal(wrongType.status, 400);
});

test('重复补发按 event_id 幂等', async () => {
  const store = new MemoryStore();
  const payload = [event(11), event(12)];

  const first = await call(collectRequest(payload), store);
  assert.equal((await first.json()).accepted, 2);

  const second = await call(collectRequest(payload), store);
  assert.equal((await second.json()).accepted, 0);
  assert.equal(store.events.length, 2);
});

test('DNT 降级：不派生身份、清空 props', async () => {
  const store = new MemoryStore();
  const payload = [event(13, { event_name: 'page_leave', props: { visible_ms: 1000, scroll_pct: 10 } })];

  const response = await call(collectRequest(payload, { headers: { dnt: '1' } }), store);
  assert.equal(response.status, 202);

  const [row] = store.events;
  assert.equal(row.visitor_id, null);
  assert.equal(row.session_id, null);
  assert.equal(row.props, null);
});

test('机器人请求返回 202 但不落库', async () => {
  const store = new MemoryStore();
  const response = await call(
    collectRequest([event(14)], { headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' } }),
    store,
  );

  assert.equal(response.status, 202);
  assert.equal((await response.json()).dropped, 'bot');
  assert.equal(store.events.length, 0);
});

test('同 IP 同分钟超过 60 批触发 429', async () => {
  const store = new MemoryStore();
  let last;

  for (let index = 0; index < 61; index += 1) {
    last = await call(collectRequest([event(1000 + index)]), store);
  }

  assert.equal(last.status, 429);
});

test('会话按 30 分钟间隔切分', async () => {
  const store = new MemoryStore();

  await call(collectRequest([event(21)]), store, T0);
  await call(collectRequest([event(22)]), store, T0 + 10 * 60 * 1000);
  await call(collectRequest([event(23)]), store, T0 + 50 * 60 * 1000);

  const [first, second, third] = store.events;
  assert.equal(first.session_id, second.session_id);
  assert.notEqual(third.session_id, first.session_id);
  assert.equal(third.session_start, T0 + 50 * 60 * 1000);
  // 后续事件不再重复携带首会话来源
  assert.equal(second.referrer, null);
});

test('探针标记来自 secret 头而非 UA', async () => {
  const store = new MemoryStore();
  await call(collectRequest([event(31)], { headers: { 'x-wsa-probe': 'probe-secret' } }), store);
  assert.equal(store.events[0].is_probe, 1);

  const edgeRequest = new Request(`${ORIGIN}/blog/the-migration-nobody-noticed`, {
    method: 'GET',
    headers: { accept: 'text/html', 'user-agent': CHROME, 'x-wsa-probe': 'probe-secret' },
  });
  const response = await call(edgeRequest, store);
  assert.equal(response.status, 200);
  assert.ok([...store.edge.keys()].some((key) => key.endsWith('|0|1')));
});

test('边缘计数只覆盖文档请求，排除静态资源与预取', async () => {
  const store = new MemoryStore();
  const page = () =>
    new Request(`${ORIGIN}/blog/the-migration-nobody-noticed`, {
      method: 'GET',
      headers: { accept: 'text/html', 'user-agent': CHROME },
    });

  await call(page(), store);
  assert.equal(store.edgeTotal(), 1);

  const css = new Request(`${ORIGIN}/_astro/app.css`, {
    method: 'GET',
    headers: { accept: 'text/css' },
  });
  await call(css, store);
  assert.equal(store.edgeTotal(), 1);

  const prefetch = new Request(`${ORIGIN}/blog/other`, {
    method: 'GET',
    headers: { accept: 'text/html', 'sec-purpose': 'prefetch' },
  });
  await call(prefetch, store);
  assert.equal(store.edgeTotal(), 1);

  const feed = new Request(`${ORIGIN}/rss.xml`, { method: 'GET', headers: { accept: 'application/xml' } });
  await call(feed, store);
  assert.equal(store.edgeTotal(), 2);
});
