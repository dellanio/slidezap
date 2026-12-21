import { describe, expect, it } from 'vitest';
import { LIMITS } from '../src/limits.js';
import { linkDomain, parseLinkUrl } from '../src/links.js';

describe('parseLinkUrl', () => {
  it('accepts and normalizes web links', () => {
    expect(parseLinkUrl('HTTPS://Example.COM')).toBe('https://example.com/');
    expect(parseLinkUrl('http://example.com/a?b=1#c')).toBe('http://example.com/a?b=1#c');
  });

  it.each([
    'javascript:alert(1)',
    'JavaScript://example.com/%0Aalert(1)',
    'data:text/html,hi',
    'mailto:someone@example.com',
    'ftp://example.com',
    '//example.com',
    'example.com',
    'http:example.com',
    'https://user@example.com',
    'https://user:pass@example.com',
    'https://:pass@example.com',
    ' https://example.com',
    'https://example.com ',
    'https://exa mple.com',
    'https://example.com/a\nb',
    'https://example.com/\u0000',
    'https://example.com/\u0085',
    'https://',
    '',
  ])('refuses %j', (raw) => {
    expect(parseLinkUrl(raw)).toBeNull();
  });

  it('limits the length, before and after normalization', () => {
    const base = 'https://example.com/';
    expect(parseLinkUrl(base + 'a'.repeat(LIMITS.linkUrl - base.length))).not.toBeNull();
    expect(parseLinkUrl(base + 'a'.repeat(LIMITS.linkUrl - base.length + 1))).toBeNull();
    expect(parseLinkUrl(base + 'é'.repeat(400))).toBeNull();
  });
});

describe('linkDomain', () => {
  it('shows the host without www', () => {
    expect(linkDomain('https://www.example.com/x')).toBe('example.com');
    expect(linkDomain('https://docs.example.com:8443/x')).toBe('docs.example.com');
    expect(linkDomain('https://www.com/')).toBe('www.com');
  });

  it('keeps look-alike names in punycode', () => {
    expect(linkDomain('https://exаmple.com/')).toMatch(/^xn--/);
  });

  it('is empty for something that is not a URL', () => {
    expect(linkDomain('nope')).toBe('');
  });
});
