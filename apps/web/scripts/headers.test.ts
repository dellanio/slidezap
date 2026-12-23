import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { authEmulatorOrigin, setting } from '../src/lib/config.ts';
import { zoneOf } from '../src/lib/zones.ts';
import { GUIDES } from '../src/lib/site/guides/addresses.ts';
import {
  buildHeaders,
  buildRedirects,
  inlineHandlers,
  notFoundPage,
  scriptHashes,
  withVisits,
  type HeaderOptions,
} from './headers.ts';

const page = (body: string) => `<html><head><script>${body}</script></head></html>`;
const demo: HeaderOptions = {
  html: {
    pages: {
      '/': page('a()'),
      '/privacidade': page('b()'),
      '/termos': page('c()'),
      '/en': page('e()'),
      '/en/privacy': page('f()'),
      '/en/terms': page('g()'),
      ...Object.fromEntries(Object.values(GUIDES).map((path) => [path, page('h()')])),
    },
    fallback: page('d()'),
    audience: '<html><head><script type="module" src="/_audience/a.js"></script></head></html>',
  },
  emulatorOrigin: 'http://127.0.0.1:9099',
  googleLogin: false,
  authDomain: 'localhost',
  origin: 'https://slides.example',
  countsVisits: false,
};
const sha = (body: string) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`;

/** Headers of each rule of the file, by path. */
function parse(file: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  for (const block of file.trim().split('\n\n')) {
    const [path = '', ...lines] = block.split('\n');
    rules.set(
      path,
      new Map(
        lines.map((line) => {
          const at = line.indexOf(': ');
          return [line.slice(2, at), line.slice(at + 2)] as const;
        }),
      ),
    );
  }
  return rules;
}

function directive(rules: ReturnType<typeof parse>, path: string, name: string): string[] {
  const csp = rules.get(path)?.get('Content-Security-Policy') ?? '';
  const found = csp.split('; ').find((part) => part.startsWith(`${name} `));
  return found?.split(' ').slice(1) ?? [];
}

const rules = parse(buildHeaders(demo));
const live = ['/j/*', '/audience', '/screen', '/screen/*', '/remote/*', '/200'];
const account = ['/entrar', '/app', '/app/*'];
const indexed = [
  '/',
  '/privacidade',
  '/termos',
  '/en',
  '/en/privacy',
  '/en/terms',
  ...Object.values(GUIDES),
];
const site = [...indexed, '/denunciar'];
const pages = [...live, ...account, ...site];

describe('inline scripts', () => {
  it('hashes inline scripts and skips external and data ones', () => {
    const html =
      '<script src="/a.js"></script><script type="application/json">{}</script><script>x()</script>';
    expect(scriptHashes(html)).toEqual([sha('x()')]);
  });

  it('finds inline event handlers but not attributes written inside scripts', () => {
    expect(inlineHandlers('<img src="a" onload="this.x=1">')).toEqual(['onload']);
    expect(inlineHandlers('<script>a.onload = 1</script><p data-on="1">on=</p>')).toEqual([]);
  });
});

describe('_headers', () => {
  it('sends the general security headers everywhere, with no policy that would add up', () => {
    const all = rules.get('/*');
    expect(all?.get('Strict-Transport-Security')).toContain('max-age=');
    expect(all?.get('X-Content-Type-Options')).toBe('nosniff');
    expect(all?.get('Permissions-Policy')).toBe('camera=(), microphone=(), geolocation=()');
    expect(all?.has('Content-Security-Policy')).toBe(false);
  });

  it('allows scripts by hash only, from the page that is served', () => {
    for (const path of pages) {
      expect(directive(rules, path, 'script-src'), path).not.toContain("'unsafe-inline'");
    }
    expect(directive(rules, '/', 'script-src')).toEqual(["'self'", sha('a()')]);
    expect(directive(rules, '/privacidade', 'script-src')).toContain(sha('b()'));
    expect(directive(rules, '/en/privacy', 'script-src')).toEqual(["'self'", sha('f()')]);
    expect(directive(rules, '/screen', 'script-src')).toContain(sha('d()'));
  });

  it('lets the audience page run its own files only', () => {
    for (const path of ['/j/*', '/audience']) {
      expect(directive(rules, path, 'script-src'), path).toEqual(["'self'"]);
    }
    expect(rules.get('/_audience/*')?.get('Cache-Control')).toContain('immutable');
  });

  it('locks down the rest of every page', () => {
    for (const path of pages) {
      expect(directive(rules, path, 'img-src'), path).toEqual(["'self'", 'blob:', 'data:']);
      expect(directive(rules, path, 'style-src'), path).toEqual(["'self'", "'unsafe-inline'"]);
      expect(directive(rules, path, 'object-src'), path).toEqual(["'none'"]);
      expect(directive(rules, path, 'base-uri'), path).toEqual(["'none'"]);
      expect(directive(rules, path, 'form-action'), path).toEqual(["'self'"]);
      expect(directive(rules, path, 'frame-ancestors'), path).toEqual(["'none'"]);
    }
  });

  it('lets only the sign-in and panel pages reach Firebase and the demo emulator', () => {
    for (const path of account) {
      expect(directive(rules, path, 'connect-src'), path).toEqual([
        "'self'",
        'https://identitytoolkit.googleapis.com',
        'https://securetoken.googleapis.com',
        'http://127.0.0.1:9099',
      ]);
    }
    for (const path of [...live, ...site]) {
      expect(directive(rules, path, 'connect-src'), path).toEqual(["'self'"]);
    }
  });

  it('refuses to build without the HTML of a page, whose scripts would be blocked', () => {
    const html = { ...demo.html, pages: { '/': page('a()') } };
    expect(() => buildHeaders({ ...demo, html })).toThrow('/privacidade');
  });

  it('leaves the emulator out of a real build', () => {
    const real = buildHeaders({ ...demo, emulatorOrigin: null });
    expect(real).not.toContain('127.0.0.1');
  });

  it('allows workers from blobs only in the panel', () => {
    expect(directive(rules, '/app', 'worker-src')).toEqual(["'self'", 'blob:']);
    expect(directive(rules, '/app/*', 'worker-src')).toEqual(["'self'", 'blob:']);
    expect(directive(rules, '/j/*', 'worker-src')).toEqual([]);
  });

  it('lets the big screen run a worker of this site, never cached for long', () => {
    for (const path of ['/screen', '/screen/*']) {
      expect(directive(rules, path, 'worker-src'), path).toEqual(["'self'"]);
    }
    const script = rules.get('/screen-sw.js');
    expect(script?.get('Cache-Control')).toBe('no-cache');
    expect(script?.get('Content-Security-Policy')).toBe("default-src 'none'; connect-src 'self'");
  });

  it('allows the Google pop-up only when Google sign-in is on', () => {
    expect(buildHeaders(demo)).not.toContain('apis.google.com');
    const on = parse(buildHeaders({ ...demo, googleLogin: true, authDomain: 'auth.example' }));
    expect(directive(on, '/entrar', 'script-src')).toContain('https://apis.google.com');
    expect(directive(on, '/entrar', 'frame-src')).toContain('https://auth.example');
    expect(directive(on, '/j/*', 'script-src')).not.toContain('https://apis.google.com');
  });

  it('lets the sign-up check in on the sign-in page only, with or without Google', () => {
    const turnstile = 'https://challenges.cloudflare.com';
    const google = parse(buildHeaders({ ...demo, googleLogin: true, authDomain: 'auth.example' }));
    for (const each of [rules, google]) {
      for (const name of ['script-src', 'frame-src']) {
        const having = pages.filter((path) => directive(each, path, name).includes(turnstile));
        expect(having, name).toEqual(['/entrar']);
      }
    }
    expect(directive(google, '/entrar', 'frame-src')).toContain('https://auth.example');
  });

  it('hides rooms and panel from referrers', () => {
    for (const path of [...live, '/app', '/app/*']) {
      expect(rules.get(path)?.get('Referrer-Policy'), path).toBe('no-referrer');
    }
  });

  it('shows search engines only the pages with text of their own, each with its Markdown', () => {
    for (const path of pages) {
      const hidden = rules.get(path)?.get('X-Robots-Tag');
      expect(hidden, path).toBe(indexed.includes(path) ? undefined : 'noindex');
    }
    expect(rules.get('/termos')?.get('Link')).toBe(
      '</termos.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"; type="text/plain"',
    );
    expect(rules.get('/index.md')?.get('Link')).toBe('<https://slides.example/>; rel="canonical"');
    expect(rules.get('/en.md')?.get('Link')).toBe('<https://slides.example/en>; rel="canonical"');
    expect(rules.get('/termos.md')?.get('Content-Type')).toBe('text/markdown; charset=utf-8');
  });
});

describe('_redirects', () => {
  it('answers the browser-rendered routes with the fallback and leaves prerendered ones', () => {
    const lines = buildRedirects().trim().split('\n');
    expect(lines).toContain('/j/* /audience 200');
    expect(lines).toContain('/app /200 200');
    const others = lines.filter((line) => !line.startsWith('/j/') && !line.endsWith(' 301'));
    expect(others.every((line) => line.endsWith(' /200 200'))).toBe(true);
    expect(lines.some((line) => /^\/(privacidade|termos)? /.test(line))).toBe(false);
  });
});

describe('addresses no header rule reaches', () => {
  it('sends a trailing slash to the address that has a policy, without a loop', () => {
    const lines = buildRedirects().trim().split('\n');
    const moved = lines.filter((line) => line.endsWith(' 301'));
    expect(moved).toEqual(['/denunciar/ /denunciar 301', '/entrar/ /entrar 301']);
    // Every other browser-rendered route either has a splat, which covers the slash, or is here.
    for (const path of ['/denunciar', '/entrar', '/app', '/screen']) {
      const covered = lines.some(
        (line) => line.startsWith(`${path}/* `) || line === `${path}/ ${path} 301`,
      );
      expect(covered, path).toBe(true);
    }
  });

  it('puts the strictest policy inside the page of unknown addresses, before any script', () => {
    const html = notFoundPage(page('d()'), demo);
    const meta = /<head><meta http-equiv="Content-Security-Policy" content="([^"]*)"><script>/.exec(
      html,
    )?.[1];
    const header = rules.get('/200')?.get('Content-Security-Policy');
    expect(`${meta}; frame-ancestors 'none'`).toBe(header);
    expect(() => notFoundPage('<p></p>', demo)).toThrow('head');
  });
});

describe('site configuration', () => {
  it('falls back to the demo values when a variable is missing or empty', () => {
    expect(setting('PUBLIC_FIREBASE_PROJECT_ID', undefined)).toBe('demo-slidezap');
    expect(setting('PUBLIC_FIREBASE_AUTH_EMULATOR', '')).toBe('http://127.0.0.1:9099');
    expect(setting('PUBLIC_GOOGLE_LOGIN', '  ')).toBe('off');
    expect(setting('CONTACT_EMAIL', '')).toBe('');
    expect(setting('CONTACT_EMAIL', 'contato@example.com')).toBe('contato@example.com');
  });

  it('uses the emulator for demo projects only', () => {
    expect(authEmulatorOrigin('demo-slidezap', 'http://127.0.0.1:9099')).toBe(
      'http://127.0.0.1:9099',
    );
    expect(authEmulatorOrigin('slidezap-example', 'http://127.0.0.1:9099')).toBeNull();
  });
});

describe('counting visits', () => {
  it('adds the script to a page at the end, where no component looks', () => {
    const html = '<html><head></head><body><div>x</div></body></html>';
    expect(withVisits(html)).toBe(
      '<html><head></head><body><div>x</div><script defer src="/visits.js"></script></body></html>',
    );
    expect(() => withVisits('<p>')).toThrow('body');
  });

  it('loads a new document between the report of abuse and the pages that may count', () => {
    expect(zoneOf('/denunciar')).not.toBe(zoneOf('/privacidade'));
    expect(zoneOf('/')).toBe(zoneOf('/privacidade'));
  });

  const counted = parse(buildHeaders({ ...demo, countsVisits: true }));
  const google = /google/;

  it('opens only the pages for search engines to Google Analytics, and only when it is on', () => {
    for (const path of indexed) {
      expect(directive(counted, path, 'script-src')).toContain('https://www.googletagmanager.com');
      expect(directive(counted, path, 'connect-src')).toContain('https://*.google-analytics.com');
      expect(directive(counted, path, 'img-src')).toContain('https://*.google-analytics.com');
    }
    for (const path of [...live, ...account, '/denunciar']) {
      expect(counted.get(path), path).toEqual(rules.get(path));
    }
    for (const path of indexed) {
      expect(rules.get(path)?.get('Content-Security-Policy')).not.toMatch(google);
    }
  });
});
