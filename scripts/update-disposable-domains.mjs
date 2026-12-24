// Brings the list of throwaway e-mail domains up to date. Look at the difference before committing.
import { writeFile } from 'node:fs/promises';

const SOURCE =
  'https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf';
const TARGET = new URL('../apps/realtime/src/auth/disposableDomains.ts', import.meta.url);
const DOMAIN = /^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/;
/** If one of these ever shows up in the list, the list is wrong. */
const NEVER = ['gmail.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'yahoo.com', 'uol.com.br'];

const response = await fetch(SOURCE);
if (!response.ok) throw new Error(`The list answered ${response.status}.`);
const domains = (await response.text()).split('\n').filter(Boolean);
const odd = domains.filter((domain) => !DOMAIN.test(domain) || NEVER.includes(domain));
if (odd.length > 0) throw new Error(`Not a domain to refuse: ${odd.slice(0, 5).join(', ')}`);
if (domains.length < 5000) throw new Error(`Only ${domains.length} domains: something is missing.`);

await writeFile(
  TARGET,
  `// Written by scripts/update-disposable-domains.mjs: do not edit.
// Source: github.com/disposable-email-domains/disposable-email-domains (CC0 1.0).
export const DISPOSABLE_DOMAINS = \`${domains.join('\n')}\`;
`,
);
process.stdout.write(`${domains.length} domains\n`);
