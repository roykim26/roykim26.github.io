import { handleRequest } from './handler.js';
import { D1Store } from './store.js';

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, {
      store: new D1Store(env.DB),
      env,
      now: Date.now(),
      waitUntil: (promise) => ctx.waitUntil(promise),
    });
  },
};
