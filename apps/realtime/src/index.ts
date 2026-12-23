import { runDailyCleanup } from './cron.js';
import { checkEnv, type Env } from './env.js';
import { createFetch } from './http/router.js';
import { routes } from './routes.js';

export { DeckDO } from './deck/DeckDO.js';
export { QuotaDO } from './quota/QuotaDO.js';
export { RoomDO } from './room/RoomDO.js';

export default {
  fetch: createFetch(routes),
  async scheduled(_controller, env) {
    if (!checkEnv(env))
      throw new Error('the variables of this server do not go together: see checkEnv');
    await runDailyCleanup(env);
  },
} satisfies ExportedHandler<Env>;
