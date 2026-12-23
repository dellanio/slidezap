/**
 * Counts visits to the public pages with Google Analytics, only after a yes. It is a script of its
 * own (`main.ts`), because some of those pages run no other. `Visitas.svelte` draws what it asks.
 *
 * Consent goes the way Google calls "basic consent mode": everything is denied from the start, and
 * its script is only loaded after the yes, so before it nothing at all is sent.
 */
export const CHOICE_KEY = 'slidezap.visits';

type Choice = 'yes' | 'no';

interface Page extends Window {
  dataLayer?: unknown[];
  [disable: `ga-disable-${string}`]: boolean;
}

const COOKIE_SECONDS = 180 * 24 * 60 * 60;

export function startVisits(id: string, view: Window = window): void {
  const page = view as Page;
  const { document } = page;
  let loaded = false;
  let opener: HTMLElement | null = null;

  const notice = () => document.getElementById('visitas');
  const show = (visible: boolean) => {
    const element = notice();
    if (element) element.hidden = !visible;
  };

  const queue = (page.dataLayer ??= []);
  // Google's script only reads `arguments` objects, not arrays.
  const send: (...entry: unknown[]) => void = function () {
    // eslint-disable-next-line prefer-rest-params
    queue.push(arguments);
  };
  send('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });

  function count() {
    page[`ga-disable-${id}`] = false;
    send('consent', 'update', { analytics_storage: 'granted' });
    if (loaded) return;
    loaded = true;
    send('js', new Date());
    send('config', id, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      // Set by name, so that `forget` can erase them.
      cookie_domain: page.location.hostname,
      cookie_expires: COOKIE_SECONDS,
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
    document.head.append(script);
  }

  function forget() {
    page[`ga-disable-${id}`] = true;
    if (loaded) send('consent', 'update', { analytics_storage: 'denied' });
    for (const cookie of document.cookie.split('; ')) {
      const [name = ''] = cookie.split('=');
      if (!name.startsWith('_ga')) continue;
      document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${page.location.hostname}`;
    }
  }

  function choose(choice: Choice) {
    try {
      page.localStorage.setItem(CHOICE_KEY, choice);
    } catch {
      // Without storage the next page asks again.
    }
    show(false);
    opener?.focus();
    opener = null;
    if (choice === 'yes') count();
    else forget();
  }

  document.addEventListener('click', ({ target }) => {
    const button = (target as Element | null)?.closest<HTMLElement>('[data-visitas]');
    const action = button?.dataset['visitas'];
    if (action === 'sim') choose('yes');
    if (action === 'nao') choose('no');
    if (button && action === 'abrir') {
      opener = button;
      show(true);
      notice()?.focus();
    }
  });

  let choice: string | null = null;
  try {
    choice = page.localStorage.getItem(CHOICE_KEY);
  } catch {
    // Blocked storage: ask.
  }
  const { globalPrivacyControl } = page.navigator as { globalPrivacyControl?: boolean };
  if (choice === 'yes') count();
  else if (choice === null && !globalPrivacyControl) show(true);
}
