import { EVENTS, PAGE_TEMPLATES, PAGE_META } from './registry.js';

const RE_EVENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const RE_SITE_ID = /^[a-z][a-z0-9-]{1,31}$/;
const RE_PAGE_PATH = /^\/$|^(\/[A-Za-z0-9._~-]+)+$/;
const RE_LANG = /^[a-z]{2}(-[A-Z]{2})?$/;
const RE_SEMVER = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
const RE_REFERRER = /^https?:\/\/[^\s]+$/;
const RE_TAG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RE_REQUESTED_PATH = /^\/.*$/;

const TOP_KEYS = new Set([
  'schema_version',
  'event_id',
  'site_id',
  'event_name',
  'ts_client',
  'sdk_version',
  'page_path',
  'page_template',
  'referrer',
  'context',
  'page_meta',
  'props',
]);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isInteger(v);

function fail(reason) {
  return { ok: false, reason };
}

function checkRule(rule, value) {
  if (rule.kind === 'int') return isInt(value) && value >= rule.min && value <= rule.max;
  if (rule.kind === 'enum') return typeof value === 'string' && rule.values.includes(value);
  if (rule.kind === 'str') {
    return (
      typeof value === 'string' &&
      value.length <= rule.max &&
      (!rule.pattern || rule.pattern.test(value))
    );
  }
  return false;
}

function validateContext(ctx) {
  if (!isObj(ctx)) return 'context_required';
  for (const key of Object.keys(ctx)) {
    if (key !== 'viewport_bucket' && key !== 'lang') return `unknown_context:${key}`;
  }
  if (!['sm', 'md', 'lg'].includes(ctx.viewport_bucket)) return 'viewport_bucket';
  if (typeof ctx.lang !== 'string' || !RE_LANG.test(ctx.lang)) return 'lang';
  return null;
}

function validatePageMeta(template, meta, pagePath) {
  const required = PAGE_META[template] || [];

  if (required.length === 0) {
    return meta === undefined ? null : 'page_meta_not_allowed';
  }
  if (!isObj(meta)) return 'page_meta_required';

  for (const key of Object.keys(meta)) {
    if (!required.includes(key)) return `unknown_page_meta:${key}`;
  }
  for (const key of required) {
    if (meta[key] === undefined) return `page_meta_missing:${key}`;
  }

  if (template === 'article') {
    if (typeof meta.slug !== 'string' || !RE_TAG.test(meta.slug) || meta.slug.length > 96) {
      return 'page_meta.slug';
    }
    const lastSegment = pagePath.split('/').filter(Boolean).pop();
    if (lastSegment !== meta.slug) return 'slug_mismatch';
    if (
      !Array.isArray(meta.tags) ||
      meta.tags.length < 1 ||
      meta.tags.length > 4 ||
      new Set(meta.tags).size !== meta.tags.length ||
      !meta.tags.every((t) => typeof t === 'string' && t.length <= 32 && RE_TAG.test(t))
    ) {
      return 'page_meta.tags';
    }
    if (!['lt_500', '500_1000', '1000_2000', 'gt_2000'].includes(meta.word_count_bucket)) {
      return 'page_meta.word_count_bucket';
    }
  }

  if (template === 'list') {
    if (!isInt(meta.page_no) || meta.page_no < 1 || meta.page_no > 500) return 'page_meta.page_no';
  }

  if (template === 'tag') {
    if (typeof meta.tag !== 'string' || !RE_TAG.test(meta.tag) || meta.tag.length > 32) {
      return 'page_meta.tag';
    }
  }

  if (template === '404') {
    if (
      typeof meta.requested_path !== 'string' ||
      meta.requested_path.length > 512 ||
      !RE_REQUESTED_PATH.test(meta.requested_path)
    ) {
      return 'page_meta.requested_path';
    }
  }

  return null;
}

function validateProps(eventName, props) {
  const def = EVENTS[eventName];
  const allowedKeys = Object.keys(def.props);

  if (allowedKeys.length === 0) {
    if (props === undefined) return null;
    if (!isObj(props) || Object.keys(props).length > 0) return 'props_not_allowed';
    return null;
  }

  if (!isObj(props)) return 'props_required';

  for (const key of Object.keys(props)) {
    if (!allowedKeys.includes(key)) return `unknown_prop:${key}`;
  }
  for (const key of def.required) {
    if (props[key] === undefined) return `prop_missing:${key}`;
  }
  for (const [key, value] of Object.entries(props)) {
    if (!checkRule(def.props[key], value)) return `prop_invalid:${key}`;
  }
  if (JSON.stringify(props).length > 1024) return 'props_too_large';

  return null;
}

// 返回 { ok: true, value } 或 { ok: false, reason }
export function validateEvent(raw) {
  if (!isObj(raw)) return fail('not_object');

  for (const key of Object.keys(raw)) {
    if (!TOP_KEYS.has(key)) return fail(`unknown_field:${key}`);
  }

  if (raw.schema_version !== 1) return fail('schema_version');
  if (typeof raw.event_id !== 'string' || !RE_EVENT_ID.test(raw.event_id)) return fail('event_id');
  if (typeof raw.site_id !== 'string' || !RE_SITE_ID.test(raw.site_id)) return fail('site_id');

  if (typeof raw.event_name !== 'string' || !Object.hasOwn(EVENTS, raw.event_name)) {
    return fail(`unknown_event:${String(raw.event_name).slice(0, 32)}`);
  }

  if (!isInt(raw.ts_client) || raw.ts_client < 946684800000 || raw.ts_client > 4102444800000) {
    return fail('ts_client');
  }

  if (raw.sdk_version !== undefined) {
    if (typeof raw.sdk_version !== 'string' || !RE_SEMVER.test(raw.sdk_version)) {
      return fail('sdk_version');
    }
  }

  if (typeof raw.page_path !== 'string' || raw.page_path.length > 512 || !RE_PAGE_PATH.test(raw.page_path)) {
    return fail('page_path');
  }

  if (!PAGE_TEMPLATES.includes(raw.page_template)) return fail('page_template');

  if (raw.referrer !== undefined) {
    if (
      typeof raw.referrer !== 'string' ||
      raw.referrer.length > 2048 ||
      !RE_REFERRER.test(raw.referrer)
    ) {
      return fail('referrer');
    }
  }

  const contextError = validateContext(raw.context);
  if (contextError) return fail(contextError);

  const metaError = validatePageMeta(raw.page_template, raw.page_meta, raw.page_path);
  if (metaError) return fail(metaError);

  const propsError = validateProps(raw.event_name, raw.props);
  if (propsError) return fail(propsError);

  return { ok: true, value: raw };
}
