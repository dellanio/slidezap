import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseJsonc, serverConfig } from '../../../scripts/lib/server-config.mjs';

const source = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');

describe('configuration for a server outside Cloudflare', () => {
  it('reads comments and trailing commas, and leaves strings alone', () => {
    const text =
      '{ // one\n "url": "https://a.example/,]", /* two */ "list": [1, 2, // three\n ], }';
    expect(parseJsonc(text)).toEqual({ url: 'https://a.example/,]', list: [1, 2] });
  });

  it('keeps the objects, the daily job, the limits and the routes of the Worker', () => {
    const original = parseJsonc(source);
    const secrets = ['FIREBASE_SERVICE_ACCOUNT'];
    const config: Record<string, unknown> = serverConfig(source, { secrets });
    for (const key of ['compatibility_date', 'durable_objects', 'migrations', 'triggers']) {
      expect(config[key], key).toEqual(original[key]);
    }
    expect(config['ratelimits']).toHaveLength(3);
    expect(config['assets']).toEqual({ ...original['assets'], directory: 'site' });
    expect(config['secrets']).toEqual({ required: secrets });
    expect(config).toMatchObject({ main: 'index.js', no_bundle: true });
    // workerd refuses to start with a field it does not know.
    for (const key of ['$schema', 'observability', 'send_metrics']) {
      expect(config).not.toHaveProperty([key]);
    }
  });

  it('names the optional values, or workerd would not take them from the environment', () => {
    const { vars } = serverConfig(source);
    for (const name of ['URL', 'KEY_ID', 'SECRET', 'REGION']) {
      expect(vars).toHaveProperty(`IMAGE_BUCKET_${name}`, '');
    }
  });

  it('turns the image cache off and takes other values over the ones of the source', () => {
    const { vars } = serverConfig(source, { vars: { APP_ORIGIN: 'http://localhost:1' } });
    expect(vars).toMatchObject({ APP_ORIGIN: 'http://localhost:1', IMAGE_CACHE: 'off' });
    expect(serverConfig(source)).not.toHaveProperty('secrets');
  });

  it('declares the optional settings, which workerd would otherwise leave out', () => {
    expect(serverConfig(source).vars).toMatchObject({
      TURNSTILE_SITE_KEY: '',
      TURNSTILE_SECRET: '',
      ALERT_WEBHOOK_URL: '',
    });
  });
});
