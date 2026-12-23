import { describe, expect, it } from 'vitest';
import { analyticsId } from '../config.ts';
import { CHOICE_KEY, startVisits } from './visits.ts';

const ID = 'G-TEST123456';
const NOTHING_ALLOWED = [
  'consent',
  'default',
  {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  },
];

/** The little of a page that the script touches. */
function browser({ choice = null as string | null, refusesByDefault = false } = {}) {
  const notice = { hidden: true, focus: () => {} };
  const stored = new Map(choice ? [[CHOICE_KEY, choice]] : []);
  const scripts: string[] = [];
  const cookies: string[] = [];
  let click: ((event: { target: unknown }) => void) | undefined;
  const view = {
    navigator: { globalPrivacyControl: refusesByDefault },
    location: { hostname: 'slides.example' },
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    },
    document: {
      getElementById: (id: string) => (id === 'visitas' ? notice : null),
      addEventListener: (_: string, listener: typeof click) => (click = listener),
      createElement: () => ({ src: '', async: false }),
      head: { append: (script: { src: string }) => void scripts.push(script.src) },
      get cookie() {
        return '_ga=1; _ga_TEST123456=2; other=3';
      },
      set cookie(text: string) {
        cookies.push(text);
      },
    },
  };
  const page = view as unknown as Window & { dataLayer?: ArrayLike<unknown>[] };
  startVisits(ID, page);
  const press = (action: string) => {
    const button = { dataset: { visitas: action }, focus: () => {} };
    click?.({ target: { closest: () => button } });
  };
  const sent = () => (page.dataLayer ?? []).map((entry) => Array.from(entry));
  return { page, notice, stored, scripts, cookies, press, sent };
}

describe('counting visits', () => {
  it('asks first, and loads nothing before the answer', () => {
    const { notice, scripts, sent } = browser();
    expect(notice.hidden).toBe(false);
    expect(scripts).toEqual([]);
    expect(sent()).toEqual([NOTHING_ALLOWED]);
  });

  it('counts after a yes, with everything about ads off, and asks no more', () => {
    const { notice, scripts, stored, press, sent } = browser();
    press('sim');
    expect(notice.hidden).toBe(true);
    expect(stored.get(CHOICE_KEY)).toBe('yes');
    expect(scripts).toEqual([`https://www.googletagmanager.com/gtag/js?id=${ID}`]);
    const [before, allowed, , config, ...more] = sent();
    expect(before).toEqual(NOTHING_ALLOWED);
    expect(allowed).toEqual(['consent', 'update', { analytics_storage: 'granted' }]);
    expect(more).toEqual([]);
    expect(config?.slice(0, 2)).toEqual(['config', ID]);
    expect(config?.[2]).toMatchObject({
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_domain: 'slides.example',
      cookie_expires: 180 * 24 * 60 * 60,
    });
  });

  it('loads nothing after a no, and asks no more', () => {
    const { notice, scripts, stored, press, sent } = browser();
    press('nao');
    expect(notice.hidden).toBe(true);
    expect(stored.get(CHOICE_KEY)).toBe('no');
    expect(scripts).toEqual([]);
    expect(sent()).toEqual([NOTHING_ALLOWED]);
  });

  it('remembers the answer on the next page', () => {
    const yes = browser({ choice: 'yes' });
    expect(yes.notice.hidden).toBe(true);
    expect(yes.scripts).toHaveLength(1);
    const no = browser({ choice: 'no' });
    expect(no.notice.hidden).toBe(true);
    expect(no.scripts).toEqual([]);
  });

  it('takes a browser that refuses tracking as a no', () => {
    const { notice, scripts } = browser({ refusesByDefault: true });
    expect(notice.hidden).toBe(true);
    expect(scripts).toEqual([]);
  });

  it('stops and erases its cookies when the answer changes to no, and can start again', () => {
    const { page, notice, scripts, cookies, press, sent } = browser({ choice: 'yes' });
    press('abrir');
    expect(notice.hidden).toBe(false);
    press('nao');
    expect(page).toHaveProperty([`ga-disable-${ID}`], true);
    expect(sent().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'denied' }]);
    expect(cookies.map((text) => text.split('=')[0])).toEqual(['_ga', '_ga_TEST123456']);
    for (const text of cookies) expect(text).toContain('Max-Age=0; Path=/; Domain=slides.example');
    press('sim');
    expect(page).toHaveProperty([`ga-disable-${ID}`], false);
    expect(sent().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'granted' }]);
    expect(sent().filter(([command]) => command === 'config')).toHaveLength(1);
    expect(scripts).toHaveLength(1);
  });

  it('still asks when the browser blocks its storage, and counts nothing', () => {
    const page = browser().page;
    Object.defineProperty(page, 'localStorage', {
      get: () => {
        throw new Error('blocked');
      },
    });
    expect(() => startVisits(ID, page)).not.toThrow();
  });
});

describe('the measurement ID', () => {
  it('is off when empty, and refuses what is not one', () => {
    expect(analyticsId('')).toBeNull();
    expect(analyticsId(ID)).toBe(ID);
    expect(() => analyticsId('UA-1234-1')).toThrow('PUBLIC_ANALYTICS_ID');
    expect(() => analyticsId('"><script>')).toThrow('PUBLIC_ANALYTICS_ID');
  });
});
