import { validateEvent } from './validate.js';
import { parseUA, visitorId, newSessionId } from './identity.js';
import { SITES } from './sites.js';

const MAX_BODY_BYTES = 8192;
const MAX_BATCH = 10;
const SESSION_GAP_MS = 30 * 60 * 1000;
const SESSION_MAX_MS = 4 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 60;
const PROBE_HEADER = 'x-wsa-probe';

// 静态资源不参与边缘计数；路由本身已收敛，这里再兜一层
const STATIC_PREFIXES = [
  '/_astro/',
  '/og/',
  '/pagefind/',
  '/favicon',
  '/icon-',
  '/apple-touch',
  '/site.webmanifest',
];

export async function handleRequest(request, options = {}) {
  const {
    store,
    env = {},
    now = Date.now(),
    waitUntil,
    fetchImpl = globalThis.fetch,
  } = options;

  const url = new URL(request.url);

  if (url.pathname.startsWith('/__stats/')) {
    if (url.pathname !== '/__stats/collect') return json(404, { error: 'not_found' });
    return collect(request, { store, env, now });
  }

  // 采集失败绝不能影响站点本身：计数异常直接吞掉，照常回源
  const counting = countEdge(request, { store, env, now }).catch(() => {});
  if (waitUntil) waitUntil(counting);
  else await counting;

  return fetchImpl(request);
}

async function collect(request, { store, env, now }) {
  if (!env.DB) return json(503, { error: 'not_configured' });
  if (request.method !== 'POST') {
    return json(405, { error: 'method_not_allowed' }, { allow: 'POST' });
  }

  const contentType = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'text/plain' && contentType !== 'application/json') {
    return json(400, { error: 'invalid_payload', reason: 'content_type' });
  }

  const body = await request.text();
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
    return json(413, { error: 'too_large' });
  }

  let payload;
  try {
    payload = JSON.parse(body);
  } catch {
    return json(400, { error: 'invalid_payload', reason: 'json' });
  }

  if (!Array.isArray(payload) || payload.length < 1 || payload.length > MAX_BATCH) {
    return json(400, { error: 'invalid_payload', reason: 'batch' });
  }

  const events = [];
  for (const item of payload) {
    const result = validateEvent(item);
    if (!result.ok) return json(400, { error: 'invalid_payload', reason: result.reason });
    events.push(result.value);
  }

  const siteId = events[0].site_id;
  if (events.some((event) => event.site_id !== siteId)) {
    return json(400, { error: 'invalid_payload', reason: 'site_mix' });
  }
  // 合成探针由密钥认证，不受来源域名限制（允许从 CI / 本机发起）
  const isProbe =
    Boolean(env.WSA_PROBE_SECRET) &&
    request.headers.get(PROBE_HEADER) === env.WSA_PROBE_SECRET;

  if (!isProbe && !originAllowed(request, siteId)) {
    return json(403, { error: 'site_not_allowed' });
  }

  const ip = clientIp(request);
  const windowStart = Math.floor(now / RATE_WINDOW_MS) * RATE_WINDOW_MS;
  const hits = await store.bumpRate(`${siteId}:${ip}`, windowStart);
  if (hits > RATE_MAX) return json(429, { error: 'rate_limited' });

  const ua = parseUA(request.headers.get('user-agent') || '');
  if (ua.isBot || request.cf?.verifiedBot) {
    return json(202, { accepted: 0, dropped: 'bot' });
  }

  const dnt =
    request.headers.get('dnt') === '1' || request.headers.get('sec-gpc') === '1';
  const day = new Date(now).toISOString().slice(0, 10);

  let vid = null;
  let previous = null;
  let sessionId = null;
  let sessionStart = null;
  let freshSession = false;

  if (!dnt) {
    if (!env.WSA_MASTER_SECRET) return json(503, { error: 'not_configured' });
    vid = await visitorId({
      masterSecret: env.WSA_MASTER_SECRET,
      day,
      siteId,
      ip,
      uaFamily: ua.family,
    });
    previous = await store.lastEvent(vid);

    freshSession =
      !previous ||
      now - previous.ts_server > SESSION_GAP_MS ||
      now - (previous.session_start ?? previous.ts_server) > SESSION_MAX_MS;

    if (freshSession) {
      sessionId = newSessionId();
      sessionStart = now;
    } else {
      sessionId = previous.session_id;
      sessionStart = previous.session_start;
    }
  }

  const referrer = freshSession && events[0].referrer ? events[0].referrer : null;
  const country = typeof request.cf?.country === 'string' ? request.cf.country : null;

  const rows = events.map((event) => ({
    event_id: event.event_id,
    schema_version: event.schema_version,
    site_id: event.site_id,
    event_name: event.event_name,
    ts_client: event.ts_client,
    ts_server: now,
    visitor_id: vid,
    session_id: sessionId,
    session_start: sessionStart,
    page_path: event.page_path,
    page_template: event.page_template,
    referrer,
    viewport_bucket: event.context.viewport_bucket,
    lang: event.context.lang,
    page_meta: event.page_meta ? JSON.stringify(event.page_meta) : null,
    props: dnt || !event.props ? null : JSON.stringify(event.props),
    country,
    device_class: ua.deviceClass,
    browser: ua.browser,
    os: ua.os,
    is_bot: 0,
    is_probe: isProbe ? 1 : 0,
    ingest_source: 'beacon',
  }));

  const inserted = await store.insertEvents(rows);
  return json(202, { accepted: inserted, received: rows.length });
}

async function countEdge(request, { store, env, now }) {
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  const isFeed = url.pathname === '/rss.xml';
  const accept = request.headers.get('accept') || '';
  if (!isFeed && !accept.includes('text/html')) return;

  const purpose =
    `${request.headers.get('sec-purpose') || ''} ${request.headers.get('purpose') || ''}`.toLowerCase();
  if (purpose.includes('prefetch')) return;

  // 只有顶层导航才计入对账分母：爬虫、RSS 阅读器、链接预览一般不发 Sec-Fetch-*，
  // 这类请求不执行 JS，拿它们当分母会把采集率压到个位数。
  const isNav =
    !isFeed &&
    request.headers.get('sec-fetch-mode') === 'navigate' &&
    request.headers.get('sec-fetch-dest') === 'document';

  const site = Object.values(SITES).find((item) => item.hosts.includes(url.hostname));
  if (!site) return;

  const ua = parseUA(request.headers.get('user-agent') || '');
  const isProbe =
    Boolean(env.WSA_PROBE_SECRET) &&
    request.headers.get(PROBE_HEADER) === env.WSA_PROBE_SECRET;

  await store.bumpEdge({
    bucketHour: new Date(now).toISOString().slice(0, 13),
    siteId: site.id,
    path: url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '/',
    uaClass: ua.family,
    isBot: ua.isBot ? 1 : 0,
    isProbe: isProbe ? 1 : 0,
    isNav: isNav ? 1 : 0,
  });
}

function originAllowed(request, siteId) {
  const site = SITES[siteId];
  if (!site) return false;

  const origin = request.headers.get('origin');
  if (origin) return site.origins.includes(origin);

  const referer = request.headers.get('referer');
  if (referer) {
    try {
      return site.origins.includes(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  // 同源 beacon 在部分浏览器不发送 Origin/Referer，用 Fetch Metadata 兜底
  return request.headers.get('sec-fetch-site') === 'same-origin';
}

function clientIp(request) {
  const direct = request.headers.get('cf-connecting-ip');
  if (direct) return direct;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return '0.0.0.0';
}

function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}
