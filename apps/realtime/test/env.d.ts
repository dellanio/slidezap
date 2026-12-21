import type { Env as WorkerEnv } from '../src/env.js';

declare global {
  namespace Cloudflare {
    // Declaration merging: the only way to type `env` from cloudflare:workers.
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface Env extends WorkerEnv {}
    interface GlobalProps {
      mainModule: typeof import('../src/index.js');
    }
  }
}
