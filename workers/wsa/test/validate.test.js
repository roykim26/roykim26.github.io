import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEvent } from '../src/validate.js';

const uuid = (n) => `0192f1a0-7c4d-7a1e-9b2c-3d4e5f60${String(n).padStart(4, '0')}`;

const article = (overrides = {}) => ({
  schema_version: 1,
  event_id: uuid(1),
  site_id: 'blog',
  event_name: 'page_view',
  ts_client: 1763884800000,
  page_path: '/blog/the-migration-nobody-noticed',
  page_template: 'article',
  context: { viewport_bucket: 'lg', lang: 'en' },
  page_meta: {
    slug: 'the-migration-nobody-noticed',
    tags: ['architecture', 'migration'],
    word_count_bucket: '1000_2000',
  },
  ...overrides,
});

const cases = [
  ['article page_view', article(), true],
  ['page_leave', article({ event_name: 'page_leave', props: { visible_ms: 42000, scroll_pct: 88 } }), true],
  ['outbound_click', article({ event_name: 'outbound_click', props: { href_host: 'github.com' } }), true],
  [
    'newsletter_submit',
    article({
      event_name: 'newsletter_submit',
      page_path: '/newsletter',
      page_template: 'newsletter',
      page_meta: undefined,
      props: { placement: 'page' },
    }),
    true,
  ],
  [
    'list page',
    article({ page_path: '/blog', page_template: 'list', page_meta: { page_no: 2 } }),
    true,
  ],
  [
    '404',
    article({ page_path: '/missing', page_template: '404', page_meta: { requested_path: '/missing?x=1' } }),
    true,
  ],
  ['unknown event', article({ event_name: 'click_stuff' }), false],
  ['article missing page_meta', article({ page_meta: undefined }), false],
  ['slug mismatch', article({ page_meta: { slug: 'other-post', tags: ['a'], word_count_bucket: 'lt_500' } }), false],
  ['trailing slash path', article({ page_path: '/blog/' }), false],
  ['query string path', article({ page_path: '/blog?x=1' }), false],
  ['unknown prop', article({ event_name: 'page_leave', props: { visible_ms: 1, scroll_pct: 2, email: 'a@b.c' } }), false],
  ['missing prop', article({ event_name: 'page_leave', props: { visible_ms: 1 } }), false],
  ['props on page_view', article({ props: { extra: 1 } }), false],
  ['uuid v4', article({ event_id: 'd4c3b2a1-1234-4abc-8def-0123456789ab' }), false],
  ['bad site_id', article({ site_id: 'Blog!' }), false],
  ['bad viewport', article({ context: { viewport_bucket: 'xl', lang: 'en' } }), false],
  ['unknown top-level field', article({ user_email: 'a@b.c' }), false],
  ['page_meta on home', article({ page_path: '/', page_template: 'home', page_meta: { page_no: 1 } }), false],
  ['tag page', article({ page_path: '/tags/architecture', page_template: 'tag', page_meta: { tag: 'architecture' } }), true],
];

for (const [name, payload, expected] of cases) {
  test(`validate: ${name}`, () => {
    const result = validateEvent(structuredClone(payload));
    assert.equal(result.ok, expected, result.ok ? 'unexpected accept' : `rejected: ${result.reason}`);
  });
}
