import { proxyAuth } from './http/authProxy.js';
import { getConfig } from './http/config.js';
import type { Route } from './http/router.js';

export const routes: readonly Route[] = [
  { method: 'GET', pattern: '/api/config', handler: getConfig },
  { method: 'GET', pattern: '/__/auth/*', handler: proxyAuth },
  { method: 'HEAD', pattern: '/__/auth/*', handler: proxyAuth },
  { method: 'POST', pattern: '/__/auth/*', handler: proxyAuth },
];
