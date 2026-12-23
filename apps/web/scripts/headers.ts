/**
 * Builds the `_headers` and `_redirects` files of the static site.
 *
 * Every page gets one content security policy, and only one: rules that both match a request
 * add up, and two policies would be enforced together. That is why the rules for pages never
 * overlap and the catch-all rule carries no policy.
 */
import { createHash } from 'node:crypto';
import type { Zone } from '../src/lib/zones.ts';
import { INDEXED } from './discovery.ts';

export const FIREBASE_AUTH_ORIGINS = [
  'https://identitytoolkit.googleapis.com',
  'https://securetoken.googleapis.com',
];

/** What counting visits needs, by Google's own list for a site without ads. */
const ANALYTICS = {
  scripts: ['https://www.googletagmanager.com'],
  images: ['https://www.googletagmanager.com', 'https://*.google-analytics.com'],
  connections: [
    'https://www.googletagmanager.com',
    'https://*.google-analytics.com',
    'https://*.google.com',
  ],
};

/** The check that whoever signs up is a person: its script, and the frame it draws. */
const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

/** Longest line the static assets host accepts. */
const MAX_LINE = 2000;

export interface HeaderOptions {
  /** HTML of the prerendered pages by path, of the SPA fallback and of the audience page. */
  html: { pages: Record<string, string>; fallback: string; audience: string };
  /** Set only for demo builds. */
  emulatorOrigin: string | null;
  googleLogin: boolean;
  authDomain: string;
  /** Address of the site, with no trailing slash. */
  origin: string;
  /** Whether the pages for search engines count visits. No other page ever does. */
  countsVisits: boolean;
}

/** `sha256-…` sources for the inline scripts the browser would run. */
export function scriptHashes(html: string): string[] {
  const hashes = new Set<string>();
  for (const [, attributes = '', body = ''] of html.matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/g,
  )) {
    if (/\ssrc=/.test(attributes) || /type="application\/(ld\+)?json"/.test(attributes)) continue;
    hashes.add(`'sha256-${createHash('sha256').update(body).digest('base64')}'`);
  }
  return [...hashes];
}

/** Inline event handlers cannot be allowed by hash, so none may be left in the HTML. */
export function inlineHandlers(html: string): string[] {
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/g, '$1</script>');
  return [...markup.matchAll(/<[a-z][^<>]*?\s(on[a-z]+)\s*=/gi)].map(([, name = '']) => name);
}

interface Page {
  path: string;
  html: string;
  zone: Zone;
  /** Never leaks its address as a referrer. */
  private: boolean;
  /** Its Markdown copy, on the pages for search engines. The others stay out of them. */
  markdown?: string;
  /** Where its workers may come from: the PDF reader, or the service worker of the screen. */
  workers?: string[];
  /** Sign-up is here, with its check. */
  signup?: true;
}

function policy(page: Page, options: HeaderOptions): string {
  const account = page.zone === 'account';
  const google = account && options.googleLogin;
  const visits = page.markdown && options.countsVisits ? ANALYTICS : null;
  const check = page.signup ? [TURNSTILE_ORIGIN] : [];
  const emulator = account && options.emulatorOrigin ? [options.emulatorOrigin] : [];

  const frames = [...(google ? [`https://${options.authDomain}`, ...emulator] : []), ...check];

  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],
    [
      'script-src',
      [
        "'self'",
        ...scriptHashes(page.html),
        ...(google ? ['https://apis.google.com'] : []),
        ...(visits?.scripts ?? []),
        ...check,
      ],
    ],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'blob:', 'data:', ...(visits?.images ?? [])]],
    ['font-src', ["'self'"]],
    [
      'connect-src',
      [
        "'self'",
        ...(account ? FIREBASE_AUTH_ORIGINS : []),
        ...emulator,
        ...(visits?.connections ?? []),
      ],
    ],
    ...(page.workers ? [['worker-src', page.workers] as [string, string[]]] : []),
    ...(frames.length > 0 ? [['frame-src', ["'self'", ...frames]] as [string, string[]]] : []),
    ['object-src', ["'none'"]],
    ['base-uri', ["'none'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'none'"]],
  ];
  return directives.map(([name, sources]) => `${name} ${sources.join(' ')}`).join('; ');
}

function pages({ html }: HeaderOptions): Page[] {
  const spa = (path: string, zone: Zone, hidden: boolean): Page => ({
    path,
    zone,
    private: hidden,
    html: html.fallback,
  });
  return [
    ...INDEXED.map(({ path, markdown }): Page => {
      const own = html.pages[path];
      if (!own) throw new Error(`No HTML for ${path}`);
      return { path, markdown, html: own, zone: 'site', private: false };
    }),
    spa('/denunciar', 'report', false),
    { ...spa('/entrar', 'account', false), signup: true },
    { ...spa('/app', 'account', true), workers: ["'self'", 'blob:'] },
    { ...spa('/app/*', 'account', true), workers: ["'self'", 'blob:'] },
    { ...spa('/screen', 'live', true), workers: ["'self'"] },
    { ...spa('/screen/*', 'live', true), workers: ["'self'"] },
    spa('/remote/*', 'live', true),
    // The audience has its own document, also reachable by its own address.
    { path: '/j/*', html: html.audience, zone: 'live', private: true },
    { path: '/audience', html: html.audience, zone: 'live', private: true },
    // The fallback asked for by its own address gets the strictest policy.
    spa('/200', 'live', true),
  ];
}

export function buildHeaders(options: HeaderOptions): string {
  const rules: [string, string[]][] = [
    [
      '/*',
      [
        'Strict-Transport-Security: max-age=63072000; includeSubDomains',
        'X-Content-Type-Options: nosniff',
        'X-Frame-Options: DENY',
        'Permissions-Policy: camera=(), microphone=(), geolocation=()',
      ],
    ],
    ['/_app/immutable/*', ['Cache-Control: public, max-age=31536000, immutable']],
    ['/_audience/*', ['Cache-Control: public, max-age=31536000, immutable']],
    // The service worker of the big screen: checked on every visit, and allowed to reach only
    // this site. Its scope, `/screen`, is narrower than its path, so it needs no extra header.
    [
      '/screen-sw.js',
      [
        'Cache-Control: no-cache',
        "Content-Security-Policy: default-src 'none'; connect-src 'self'",
      ],
    ],
    ...pages(options).map((page): [string, string[]] => [
      page.path,
      [
        `Content-Security-Policy: ${policy(page, options)}`,
        `Referrer-Policy: ${page.private ? 'no-referrer' : 'strict-origin-when-cross-origin'}`,
        page.markdown
          ? `Link: <${page.markdown}>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"; type="text/plain"`
          : 'X-Robots-Tag: noindex',
      ],
    ]),
    // The Markdown copies point search engines back to the page.
    ...INDEXED.map(({ path, markdown }): [string, string[]] => [
      markdown,
      [
        'Content-Type: text/markdown; charset=utf-8',
        `Link: <${options.origin}${path}>; rel="canonical"`,
      ],
    ]),
  ];

  const text = rules
    .map(([path, headers]) => [path, ...headers.map((header) => `  ${header}`)].join('\n'))
    .join('\n\n');
  const long = text.split('\n').find((line) => line.length > MAX_LINE);
  if (long) throw new Error(`Header line over ${MAX_LINE} characters: ${long.slice(0, 80)}…`);
  return `${text}\n`;
}

/**
 * Routes rendered in the browser are answered with the SPA fallback, and the rooms' audience
 * with its own page.
 */
export function buildRedirects(): string {
  const spa = ['/denunciar', '/entrar', '/app', '/app/*', '/screen', '/screen/*', '/remote/*'];
  // Without a splat, the address with a trailing slash matches no rule, and would be answered
  // without a policy. It is sent to the address that has one.
  const slashed = ['/denunciar', '/entrar'];
  return [
    ...slashed.map((path) => `${path}/ ${path} 301\n`),
    ...spa.map((path) => `${path} /200 200\n`),
    '/j/* /audience 200\n',
  ].join('');
}

/**
 * A page with the script that counts visits (`src/lib/visits`). It is added here and not by a
 * component, which would cost every page of the site what Svelte needs to handle a script.
 */
export function withVisits(html: string): string {
  const counted = html.replace('</body>', '<script defer src="/visits.js"></script></body>');
  if (counted === html) throw new Error('No </body> to put the script before');
  return counted;
}

/**
 * The page of unknown addresses. It can be served under any of them, where no header rule
 * reaches, so it carries the strictest policy itself.
 */
export function notFoundPage(html: string, options: HeaderOptions): string {
  const page: Page = { path: '/404', html, zone: 'live', private: true };
  // Browsers ignore this one in a page and warn about it; `X-Frame-Options` covers framing.
  const content = policy(page, options).replace("; frame-ancestors 'none'", '');
  const meta = `<meta http-equiv="Content-Security-Policy" content="${content}">`;
  const withPolicy = html.replace(/<head[^>]*>/, (head) => `${head}${meta}`);
  if (withPolicy === html) throw new Error('No <head> to put the policy in');
  return withPolicy;
}
