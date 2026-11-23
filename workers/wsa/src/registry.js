// 事件注册表（与 07-launch-operations/wsa-event-registry.md 一一对应）
// 这里是运行时唯一事实来源：SDK、边缘校验、聚合都从这里取枚举与白名单。

export const SCHEMA_VERSION = 1;

export const PAGE_TEMPLATES = ['home', 'list', 'article', 'tag', 'about', 'newsletter', '404'];

export const WORD_COUNT_BUCKETS = ['lt_500', '500_1000', '1000_2000', 'gt_2000'];

const int = (min, max) => ({ kind: 'int', min, max });
const oneOf = (...values) => ({ kind: 'enum', values });
const text = (max, pattern) => ({ kind: 'str', max, pattern });
const slugRule = () => text(96, /^[a-z0-9]+(-[a-z0-9]+)*$/);

// required：必填属性；props：全部允许的属性及其约束（白名单外一律拒绝）
export const EVENTS = {
  page_view: { required: [], props: {} },

  page_leave: {
    required: ['visible_ms', 'scroll_pct'],
    props: { visible_ms: int(0, 1800000), scroll_pct: int(0, 100) },
  },

  outbound_click: {
    required: ['href_host'],
    props: {
      href_host: text(
        253,
        /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/,
      ),
      link_text_len: int(0, 300),
    },
  },

  file_download: {
    required: ['ext'],
    props: {
      ext: oneOf('pdf', 'zip', 'dmg', 'tar', 'gz', 'csv', 'json', 'md', 'txt', 'epub'),
    },
  },

  not_found_view: { required: [], props: {} },

  theme_toggle: {
    required: ['to'],
    props: { to: oneOf('light', 'dark') },
  },

  article_read_complete: {
    required: ['word_count_bucket', 'visible_ms'],
    props: { word_count_bucket: oneOf(...WORD_COUNT_BUCKETS), visible_ms: int(0, 1800000) },
  },

  article_code_copy: {
    required: ['block_index'],
    props: { block_index: int(0, 99) },
  },

  article_toc_click: {
    required: ['heading_level'],
    props: { heading_level: int(2, 4) },
  },

  internal_link_click: {
    required: ['target_slug'],
    props: { target_slug: slugRule() },
  },

  newsletter_submit: {
    required: ['placement'],
    props: { placement: oneOf('page', 'footer') },
  },

  rss_click: {
    required: ['placement'],
    props: { placement: oneOf('page', 'footer', 'header') },
  },

  share_click: {
    required: ['network'],
    props: { network: oneOf('x', 'linkedin', 'email', 'copy', 'other') },
  },
};

// 页面模板 -> page_meta 必填字段；未登记的模板不允许携带 page_meta
export const PAGE_META = {
  article: ['slug', 'tags', 'word_count_bucket'],
  list: ['page_no'],
  tag: ['tag'],
  404: ['requested_path'],
};
