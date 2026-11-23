// SDK 影子接入验证：用假 DOM 驱动 public/wsa.js，再把 beacon 内容喂给真实采集端点，
// 断言 page_view / page_leave / not_found_view 真的能通过校验并落库。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleRequest } from '../src/handler.js';
import { D1Store } from '../src/store.js';
import { initTracker } from '../../../public/wsa.js';

// Node 24 内置 SQLite：用来验证迁移与 D1Store 的 SQL 真的能落库。
// 低版本 Node 没有该模块时跳过这一条，其余测试不受影响。
let DatabaseSync;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch {
  DatabaseSync = undefined;
}

// 把 node:sqlite 包成 D1 的最小接口：prepare/bind/first/run/batch
function toD1(db) {
  const prepare = (sql) => {
    const statement = (...params) => ({
      bind: (...args) => statement(...args),
      first: async () => db.prepare(sql).get(...params) ?? null,
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...params).changes) } }),
    });
    return statement();
  };

  return {
    prepare,
    batch: async (statements) => {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  };
}

const ORIGIN = 'https://blog.waystoneai.online';
const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

class MemoryStore {
  constructor() {
    this.events = [];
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

  async bumpRate() {
    return 1;
  }
}

function makePage({ pathname, referrer = '', width = 1280, height = 900, scrollHeight = 9000 }) {
  const docHandlers = new Map();
  const winHandlers = new Map();
  const sent = [];

  const doc = {
    referrer,
    visibilityState: 'visible',
    documentElement: { lang: 'en', scrollHeight },
    addEventListener: (type, handler) => docHandlers.set(type, handler),
  };

  const win = {
    innerWidth: width,
    innerHeight: height,
    scrollY: 0,
    addEventListener: (type, handler) => winHandlers.set(type, handler),
  };

  const location = {
    pathname,
    href: `${ORIGIN}${pathname}`,
    origin: ORIGIN,
  };

  const navigator = {
    language: 'en-US',
    sendBeacon(url, body) {
      sent.push(body);
      return true;
    },
  };

  const env = { window: win, document: doc, navigator, location, crypto: globalThis.crypto };
  return { env, doc, win, sent, docHandlers, winHandlers };
}

const ARTICLE = {
  site: 'blog',
  endpoint: '/__stats/collect',
  template: 'article',
  meta: {
    slug: 'slow-apis',
    tags: ['performance', 'engineering'],
    word_count_bucket: 'gt_2000',
  },
  words: 2400,
};

async function deliver(sent, store, now = T0) {
  const bodies = sent.splice(0, sent.length);
  const responses = [];

  for (const body of bodies) {
    const request = new Request(`${ORIGIN}/__stats/collect`, {
      method: 'POST',
      headers: {
        'content-type': 'text/plain;charset=UTF-8',
        'sec-fetch-site': 'same-origin',
        'user-agent': CHROME,
      },
      body,
    });
    const response = await handleRequest(request, {
      store,
      env: {
        DB: {},
        WSA_MASTER_SECRET: 'test-master-secret',
        WSA_PROBE_SECRET: 'probe-secret',
      },
      now,
      fetchImpl: async () => new Response('origin-ok'),
    });
    responses.push({ status: response.status, body: await response.json() });
  }

  return responses;
}

test('文章页 page_view 经 SDK 发出并落库', async () => {
  const store = new MemoryStore();
  const page = makePage({
    pathname: '/blog/slow-apis',
    referrer: 'https://news.ycombinator.com/item?id=7',
  });

  const api = initTracker(ARTICLE, page.env);
  assert.ok(api);
  assert.equal(page.sent.length, 1, 'page_view 应立即发送');

  const responses = await deliver(page.sent, store);
  assert.deepEqual(responses, [{ status: 202, body: { accepted: 1, received: 1 } }]);
  assert.equal(store.events.length, 1);

  const [row] = store.events;
  assert.equal(row.event_name, 'page_view');
  assert.equal(row.page_path, '/blog/slow-apis');
  assert.equal(row.page_template, 'article');
  assert.equal(row.viewport_bucket, 'lg');
  assert.equal(row.lang, 'en');
  assert.deepEqual(JSON.parse(row.page_meta), ARTICLE.meta);
  // SDK 只发送 origin + pathname，查询串在客户端就已剥离
  assert.equal(row.referrer, 'https://news.ycombinator.com/item');
  assert.match(row.visitor_id, /^[a-z2-7]{26}$/);
  assert.match(row.session_id, /^[0-9a-f]{16}$/);
});

test('隐藏页面触发 page_leave 并写入可见时长与滚动深度', async () => {
  const store = new MemoryStore();
  const page = makePage({ pathname: '/blog/slow-apis' });
  initTracker(ARTICLE, page.env);
  await deliver(page.sent, store);

  page.win.scrollY = 4000;
  page.winHandlers.get('scroll')();

  page.doc.visibilityState = 'hidden';
  page.docHandlers.get('visibilitychange')();
  assert.equal(page.sent.length, 1, 'page_leave 应立即发送');

  const [response] = await deliver(page.sent, store, T0 + 60 * 1000);
  assert.equal(response.status, 202);
  assert.equal(store.events.length, 2);

  const leave = store.events[1];
  assert.equal(leave.event_name, 'page_leave');
  assert.deepEqual(Object.keys(JSON.parse(leave.props)).sort(), ['scroll_pct', 'visible_ms']);
  const props = JSON.parse(leave.props);
  assert.ok(Number.isInteger(props.visible_ms) && props.visible_ms >= 0);
  assert.equal(props.scroll_pct, 49);
  assert.equal(leave.session_id, store.events[0].session_id);
});

test('404 页发 page_view 与 not_found_view，requested_path 取实际请求路径', async () => {
  const store = new MemoryStore();
  const page = makePage({ pathname: '/missing/page' });

  const api = initTracker(
    { site: 'blog', endpoint: '/__stats/collect', template: '404', words: 0 },
    page.env,
  );
  assert.equal(page.sent.length, 1);

  api.flush(); // not_found_view 由 1s 定时器排队，这里强制发送
  assert.equal(page.sent.length, 2);

  const responses = await deliver(page.sent, store);
  assert.ok(responses.every((item) => item.status === 202));
  assert.deepEqual(
    store.events.map((event) => event.event_name),
    ['page_view', 'not_found_view'],
  );
  for (const event of store.events) {
    assert.equal(event.page_template, '404');
    assert.deepEqual(JSON.parse(event.page_meta), { requested_path: '/missing/page' });
  }
});

test(
  'SDK 事件经迁移后的真实表结构写入 SQLite',
  { skip: DatabaseSync ? false : '当前 Node 没有 node:sqlite' },
  async () => {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
    const store = new D1Store(toD1(sqlite));

    const page = makePage({
      pathname: '/blog/slow-apis',
      referrer: 'https://example.com/post?utm_source=hn',
    });
    initTracker(ARTICLE, page.env);
    await deliver(page.sent, store, T0);

    page.doc.visibilityState = 'hidden';
    page.docHandlers.get('visibilitychange')();
    await deliver(page.sent, store, T0 + 30 * 1000);

    const rows = sqlite
      .prepare(
        'SELECT event_name, page_path, visitor_id, session_id, page_meta, props, is_bot, browser FROM raw_events ORDER BY ts_server',
      )
      .all();

    assert.deepEqual(
      rows.map((row) => row.event_name),
      ['page_view', 'page_leave'],
    );
    assert.ok(rows[0].visitor_id && rows[0].session_id);
    assert.equal(rows[0].session_id, rows[1].session_id);
    assert.equal(rows[0].page_path, '/blog/slow-apis');
    assert.deepEqual(JSON.parse(rows[0].page_meta), ARTICLE.meta);
    assert.equal(rows[0].is_bot, 0);
    assert.equal(rows[0].browser, 'chrome');

    const leaveProps = JSON.parse(rows[1].props);
    assert.deepEqual(Object.keys(leaveProps).sort(), ['scroll_pct', 'visible_ms']);

    sqlite.close();
  },
);
