// 身份派生全部在服务端完成（方案 §4.3）：客户端不发送任何标识符。
// visitor_id 以「主密钥 + UTC 日期」作盐，等价于每日轮换盐；只要主密钥在，90 天内可完整回补。

const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const encoder = new TextEncoder();

const BOT_RE =
  /(bot|crawler|spider|crawl|slurp|headless|phantom|curl|wget|python-requests|go-http-client|httpclient|axios\/)/i;

async function sha256(text) {
  const buffer = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return new Uint8Array(buffer);
}

export function base32(bytes) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += B32[(value << (5 - bits)) & 31];
  return output;
}

export async function visitorId({ masterSecret, day, siteId, ip, uaFamily }) {
  const digest = await sha256(`${masterSecret}|${day}|${siteId}|${ip}|${uaFamily}`);
  return base32(digest).slice(0, 26);
}

export function newSessionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// UUID v7：前 48 位为毫秒时间戳，便于按时间排序；用于服务端合成探针事件。
export function uuid7(now = Date.now()) {
  const time = now.toString(16).padStart(12, '0').slice(-12);
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const variant = (8 + (bytes[0] & 3)).toString(16);
  return `${time.slice(0, 8)}-${time.slice(8, 12)}-7${hex.slice(1, 4)}-${variant}${hex.slice(4, 7)}-${hex.slice(7, 19)}`;
}

export function parseUA(ua) {
  const isBot = ua ? BOT_RE.test(ua) : true;

  let browser = 'other';
  if (!ua) browser = 'unknown';
  else if (/Edg\//.test(ua)) browser = 'edge';
  else if (/Firefox\//.test(ua)) browser = 'firefox';
  else if (/Chrome\//.test(ua)) browser = 'chrome';
  else if (/Safari\//.test(ua)) browser = 'safari';

  let os = 'other';
  if (!ua) os = 'unknown';
  else if (/Windows NT/.test(ua)) os = 'windows';
  else if (/iPhone|iPad|iPod/.test(ua)) os = 'ios';
  else if (/Android/.test(ua)) os = 'android';
  else if (/Mac OS X/.test(ua)) os = 'macos';
  else if (/Linux/.test(ua)) os = 'linux';

  let deviceClass = 'unknown';
  if (isBot) deviceClass = 'bot';
  else if (/iPad|Tablet/.test(ua)) deviceClass = 'tablet';
  else if (/Mobi|iPhone|Android.*Mobile/.test(ua)) deviceClass = 'mobile';
  else if (ua) deviceClass = 'desktop';

  return { isBot, browser, os, deviceClass, family: `${deviceClass}|${browser}|${os}` };
}
