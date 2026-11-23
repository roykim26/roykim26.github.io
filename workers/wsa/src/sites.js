// 站点注册表（方案 §9）：site_id 与域名解耦，域名迁移不换标识。
// 新增站点只需在这里加一条，并在 wrangler.toml 补路由。
export const SITES = {
  blog: {
    id: 'blog',
    origins: ['https://blog.waystoneai.online'],
    hosts: ['blog.waystoneai.online'],
  },
};
