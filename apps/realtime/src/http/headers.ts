const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Returns a copy of a Worker response with the security headers every route sends. */
export function withSecurityHeaders(response: Response, url: URL): Response {
  // The audience page comes from the site, with the policy written for it in `_headers`.
  if (url.pathname.startsWith('/j/') && response.headers.has('Content-Security-Policy')) {
    return response;
  }

  // Passing the response as init keeps the status and, on upgrades, the WebSocket.
  const result = new Response(response.body, response);
  const { headers } = result;

  if (!LOCAL_HOSTS.has(url.hostname)) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // The proxied Firebase Auth pages are framed by our own sign-in screen.
  if (!url.pathname.startsWith('/__/auth/')) {
    headers.set('Content-Security-Policy', "frame-ancestors 'none'");
  }
  if (url.pathname.startsWith('/api/')) headers.set('Cache-Control', 'no-store');

  return result;
}
