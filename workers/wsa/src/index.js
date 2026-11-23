import { handleRequest } from './handler.js';
import { D1Store } from './store.js';
import { ROLLUP_CRON, reconcileDay, runProbe } from './jobs.js';

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, {
      store: new D1Store(env.DB),
      env,
      now: Date.now(),
      waitUntil: (promise) => ctx.waitUntil(promise),
    });
  },

  async scheduled(event, env, ctx) {
    const store = new D1Store(env.DB);
    const now = Date.now();

    if (event.cron === ROLLUP_CRON) {
      const day = new Date(now - 86_400_000).toISOString().slice(0, 10);
      ctx.waitUntil(reconcileDay({ store, day, now }));
      return;
    }

    // 其余 cron 一律视为探针，避免改配置却忘记同步代码导致探针静默停摆
    ctx.waitUntil(runProbe({ store, env, now }).catch(() => {}));
  },
};
