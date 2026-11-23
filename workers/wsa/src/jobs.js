// 定时任务：L1 合成探针 + L2 每日边缘/beacon 对账。
// 结果只写 D1，不发送告警；后续接飞书时直接读 daily_health。

import { handleRequest } from './handler.js';
import { SITES } from './sites.js';
import { uuid7 } from './identity.js';

export const PROBE_CRON = '17 * * * *';
export const ROLLUP_CRON = '10 1 * * *';
export const PROBE_PATH = '/__probe';
// 每小时一次探针；若调整 cron，需要同步改 daily_health.probe_expected 的基数。
export const PROBE_EXPECTED_PER_DAY = 24;

/**
 * L1：构造一条带密钥的合成 page_view，直接走 handleRequest 的完整管线
 * （体积/内容类型 → 校验 → 来源/探针 → 限流 → 身份派生 → D1 写入）。
 * 不走网络请求：同域子请求会被 Cloudflare 路由到源站，反而测不到采集端。
 */
export async function runProbe({ store, env, now = Date.now() }) {
  if (!env.WSA_PROBE_SECRET) return { ok: false, reason: 'probe_secret_missing' };

  const site = SITES.blog;
  const origin = site.origins[0];

  const event = {
    schema_version: 1,
    event_id: uuid7(now),
    site_id: site.id,
    event_name: 'page_view',
    ts_client: now,
    page_path: PROBE_PATH,
    page_template: 'home',
    context: { viewport_bucket: 'md', lang: 'en' },
  };

  const request = new Request(`${origin}/__stats/collect`, {
    method: 'POST',
    headers: {
      'content-type': 'text/plain;charset=UTF-8',
      origin,
      'user-agent': 'wsa-probe/1.0',
      'x-wsa-probe': env.WSA_PROBE_SECRET,
    },
    body: JSON.stringify([event]),
  });

  const response = await handleRequest(request, {
    store,
    env,
    now,
    waitUntil: () => {},
  });

  return { ok: response.status === 202, status: response.status };
}

/** L2：把某一天（UTC）的边缘请求与页面上报对账，写入 daily_health。 */
export async function reconcileDay({
  store,
  day,
  siteId = 'blog',
  now = Date.now(),
  probeExpected = PROBE_EXPECTED_PER_DAY,
}) {
  const [edgeRequests, pageViews, probeReceived] = await Promise.all([
    store.edgeDocumentCount(day, siteId),
    store.pageViewCount(day, siteId),
    store.probeCount(day, siteId),
  ]);

  const collectionRate =
    edgeRequests > 0 ? Math.round((pageViews / edgeRequests) * 10000) / 100 : null;

  const row = {
    day,
    siteId,
    edgeRequests,
    pageViews,
    collectionRate,
    probeExpected,
    probeReceived,
    computedAt: now,
  };
  await store.upsertDailyHealth(row);
  return row;
}
