/**
 * Entry of the audience page (`/j/:code`). It is its own document, built by
 * `vite.audience.config.ts` without the SvelteKit client: a phone in a crowded room should not
 * pay for a router it never uses.
 */
import '#lib/styles/tokens.css';
import '#lib/styles/fonts.css';
import '#lib/styles/base.css';
import { mount } from 'svelte';
import { initLocale } from '#lib/i18n/locale.svelte.ts';
import { lazyQuiz } from '#lib/quiz/feed.svelte.ts';
import { createRoomClient } from '#lib/rt/client.svelte.ts';
import Audience from './Audience.svelte';
import { codeFromPath } from './view.ts';

const code = codeFromPath(location.pathname);
const client = code ? createRoomClient('audience', code) : null;
/** Waits for a quiz; a room without one never calls it. */
const quiz = client ? lazyQuiz(client, () => import('#lib/quiz/phone.ts')) : null;
const target = document.getElementById('app');

initLocale();
if (target) mount(Audience, { target, props: { client, quiz } });
client?.start();
