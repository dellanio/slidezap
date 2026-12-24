// `wrangler.jsonc` translated for `workerd serve`, which runs the same Worker on a server of your
// own. workerd refuses fields it does not know, so only the ones it takes are copied.
const COPIED = [
  'name',
  'compatibility_date',
  'compatibility_flags',
  'durable_objects',
  'migrations',
  'triggers',
  'ratelimits',
];

/** Optional. workerd only takes from the environment what the configuration names. */
const FROM_ENVIRONMENT = {
  IMAGE_BUCKET_URL: '',
  IMAGE_BUCKET_KEY_ID: '',
  IMAGE_BUCKET_SECRET: '',
  IMAGE_BUCKET_REGION: '',
  TURNSTILE_SITE_KEY: '',
  TURNSTILE_SECRET: '',
  ALERT_WEBHOOK_URL: '',
};

/** Comments and trailing commas out; both are skipped inside strings. */
export function parseJsonc(text) {
  const strip = (pattern, from) => from.replace(pattern, (_, string) => string ?? '');
  const bare = strip(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, text);
  return JSON.parse(strip(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, bare));
}

/**
 * @param {string} source text of `apps/realtime/wrangler.jsonc`
 * @param {{ vars?: Record<string, string>, secrets?: string[] }} [options] `vars` go over the ones
 *   of the source; `secrets` are read from the environment when the server starts
 */
export function serverConfig(source, { vars = {}, secrets = [] } = {}) {
  const config = parseJsonc(source);
  return {
    ...Object.fromEntries(COPIED.filter((key) => key in config).map((key) => [key, config[key]])),
    main: 'index.js',
    no_bundle: true,
    assets: { ...config.assets, directory: 'site' },
    vars: { ...config.vars, ...FROM_ENVIRONMENT, IMAGE_CACHE: 'off', ...vars },
    ...(secrets.length > 0 ? { secrets: { required: secrets } } : {}),
  };
}
