/** Cloudflare Turnstile in the browser. Its script is loaded only by the form that asks for it. */
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export interface Turnstile {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      language: string;
      theme: 'light' | 'dark' | 'auto';
      size: 'normal' | 'flexible' | 'compact';
      'response-field': boolean;
      callback(token: string): void;
      'expired-callback'(): void;
      /** Returning true keeps the widget from writing to the console. */
      'error-callback'(): boolean;
      'unsupported-callback'(): void;
    },
  ): string | undefined;
  remove(widget: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

export function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile is missing'));
    script.onerror = () => {
      script.remove();
      reject(new Error('Turnstile did not load'));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    // Another try starts over.
    loading = null;
    throw error;
  });
  return loading;
}
