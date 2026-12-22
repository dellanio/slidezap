import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 8790);
const baseURL = `http://localhost:${port}`;

/** A part of the tests, as in `1/2`. */
const [shard, shards] = (process.env.E2E_SHARD ?? '').split('/').map(Number);

export default defineConfig({
  shard: shard && shards ? { current: shard, total: shards } : null,
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  // One machine, one Worker: parallel talks would only add noise to the timings.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL, locale: 'pt-BR', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', grep: /@webkit/, use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'node scripts/e2e-server.mjs',
    url: `${baseURL}/api/config`,
    env: { E2E_PORT: String(port) },
    reuseExistingServer: false,
    // Time for the script to stop the Worker and delete its storage; the default is to kill it.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    timeout: 60_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
