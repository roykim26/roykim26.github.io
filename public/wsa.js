// WSA SDK v1（方案 §9 的 wsa-sdk@1）
// 无依赖、无 Cookie、不采集任何标识符：会话与访客由采集端派生。
// 配置通过 window.__wsaConfig 注入：{ site, endpoint, template, meta, words }

const VERSION = '1.0.0';
const MAX_BATCH = 10;

function normalizePath(path) {
  if (!path) return '/';
  return path.length > 1 ? path.replace(/\/+$/, '') : '/';
}

function stripQuery(referrer) {
  try {
    const url = new URL(referrer);
    return url.origin + url.pathname;
  } catch {
    return referrer;
  }
}

export function initTracker(config, env = globalThis) {
  const win = env.window || env;
  const doc = env.document || win.document;
  const nav = env.navigator || win.navigator;
  const loc = env.location || win.location;

  if (!config || !config.site || !doc || !loc) return null;
  if (win.__wsa) return win.__wsa;

  const endpoint = config.endpoint || '/__stats/collect';
  const template = config.template || 'home';
  const meta = config.meta || null;
  const words = Number(config.words) || 0;
  const lang = (doc.documentElement && doc.documentElement.lang) || nav.language || 'en';
  const path = normalizePath(loc.pathname);
  const clock = () => Date.now();

  const bucket =
    (meta && meta.word_count_bucket) ||
    (words >= 2000 ? 'gt_2000' : words >= 1000 ? '1000_2000' : words >= 500 ? '500_1000' : 'lt_500');

  const queue = [];
  let timer = 0;
  let firstEvent = true;
  let readSent = false;
  let leaveCount = 0;
  let visibleSince = doc.visibilityState === 'visible' ? clock() : 0;
  let visibleMs = 0;
  let maxScroll = 0;

  function viewport() {
    const width = win.innerWidth || 1024;
    return width < 640 ? 'sm' : width < 1024 ? 'md' : 'lg';
  }

  function uuid7() {
    const time = clock().toString(16).padStart(12, '0');
    const bytes = new Uint8Array(10);
    (env.crypto || win.crypto).getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const variant = '89ab'[parseInt(hex[0], 16) & 3];
    return `${time.slice(0, 8)}-${time.slice(8, 12)}-7${hex.slice(1, 4)}-${variant}${hex.slice(4, 7)}-${hex.slice(7, 19)}`;
  }

  function base(name, props) {
    const event = {
      schema_version: 1,
      event_id: uuid7(),
      site_id: config.site,
      event_name: name,
      ts_client: clock(),
      sdk_version: VERSION,
      page_path: path,
      page_template: template,
      context: { viewport_bucket: viewport(), lang },
    };
    const eventMeta = template === '404' ? { requested_path: path } : meta;
    if (eventMeta) event.page_meta = eventMeta;
    if (firstEvent && doc.referrer) event.referrer = stripQuery(doc.referrer);
    if (props) event.props = props;
    firstEvent = false;
    return event;
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => flush(false), 1000);
  }

  function enqueue(event, immediate) {
    queue.push(event);
    if (immediate) flush(true);
    else schedule();
  }

  function flush(useBeacon) {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (!queue.length) return;

    const batch = queue.splice(0, MAX_BATCH);
    const body = JSON.stringify(batch);
    const beacon = nav && nav.sendBeacon && nav.sendBeacon.bind(nav);

    if (useBeacon && beacon) {
      try {
        if (beacon(endpoint, body)) return;
      } catch {
        // 落到 fetch 兜底
      }
    }

    const sender = env.fetch || win.fetch;
    if (!sender) return;
    Promise.resolve(
      sender(endpoint, {
        method: 'POST',
        body,
        headers: { 'content-type': 'text/plain;charset=UTF-8' },
        keepalive: true,
      }),
    ).catch(() => {});
  }

  function scrollPct() {
    const height = (doc.documentElement && doc.documentElement.scrollHeight) || 0;
    const viewportHeight = win.innerHeight || 0;
    if (height <= viewportHeight) return 100;
    const offset = win.scrollY || win.pageYOffset || 0;
    return Math.min(100, Math.round((offset / (height - viewportHeight)) * 100));
  }

  function accumulate() {
    if (visibleSince) {
      visibleMs = Math.min(visibleMs + (clock() - visibleSince), 1800000);
      visibleSince = 0;
    }
  }

  function liveVisible() {
    return visibleMs + (visibleSince ? clock() - visibleSince : 0);
  }

  function maybeReadComplete() {
    if (template !== 'article' || readSent) return;
    const required = Math.max(8000, (words / 220) * 0.6 * 1000);
    if (maxScroll < 90 || liveVisible() < required) return;
    readSent = true;
    enqueue(
      base('article_read_complete', {
        word_count_bucket: bucket,
        visible_ms: Math.round(liveVisible()),
      }),
      false,
    );
  }

  function onScroll() {
    maxScroll = Math.max(maxScroll, scrollPct());
    maybeReadComplete();
  }

  function onVisibility() {
    if (doc.visibilityState === 'hidden') {
      accumulate();
      if (leaveCount < 5) {
        leaveCount += 1;
        enqueue(base('page_leave', { visible_ms: Math.round(visibleMs), scroll_pct: maxScroll }), true);
      }
      maybeReadComplete();
    } else {
      visibleSince = clock();
    }
  }

  function onClick(event) {
    const target = event && event.target;
    const anchor = target && target.closest ? target.closest('a[href]') : null;
    if (!anchor) return;

    let url;
    try {
      url = new URL(anchor.href, loc.href);
    } catch {
      return;
    }

    if (url.origin === loc.origin) {
      if (url.pathname === '/rss.xml') {
        enqueue(base('rss_click', { placement: template === 'article' ? 'page' : 'footer' }), false);
      }
      return;
    }

    const extension = /\.([a-z0-9]{2,5})$/i.exec(url.pathname);
    const downloadable = ['pdf', 'zip', 'dmg', 'tar', 'gz', 'csv', 'json', 'md', 'txt', 'epub'];
    if (extension && downloadable.includes(extension[1].toLowerCase())) {
      enqueue(base('file_download', { ext: extension[1].toLowerCase() }), false);
      return;
    }

    enqueue(
      base('outbound_click', {
        href_host: url.hostname.toLowerCase(),
        link_text_len: Math.min(300, (anchor.textContent || '').trim().length),
      }),
      false,
    );
  }

  function onSubmit(event) {
    const form = event && event.target;
    const action = (form && form.getAttribute && form.getAttribute('action')) || '';
    if (action.indexOf('buttondown') === -1) return;
    enqueue(base('newsletter_submit', { placement: template === 'newsletter' ? 'page' : 'footer' }), false);
  }

  win.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener('pagehide', () => {
    accumulate();
    flush(true);
  });
  doc.addEventListener('visibilitychange', onVisibility);
  doc.addEventListener('click', onClick, true);
  doc.addEventListener('submit', onSubmit, true);

  maxScroll = scrollPct();
  enqueue(base('page_view'), true);
  if (template === '404') enqueue(base('not_found_view'), false);

  const api = { flush: () => flush(true), path };
  win.__wsa = api;
  return api;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.__wsaConfig) {
  initTracker(window.__wsaConfig);
}
