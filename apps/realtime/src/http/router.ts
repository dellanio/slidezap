import { checkEnv, type Env } from '../env.js';
import { logRequest } from '../lib/log.js';
import { withSecurityHeaders } from './headers.js';
import { errorResponse, HttpError } from './respond.js';

export interface RouteContext {
  request: Request;
  url: URL;
  env: Env;
  ctx: ExecutionContext;
  /** Values of the `:name` segments of the pattern. */
  params: Record<string, string>;
  /** Handlers that act on a room set this so it shows up in the log line. */
  log: { roomId?: string };
}

export type Handler = (context: RouteContext) => Response | Promise<Response>;

export interface Route {
  method: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Segments are literal or `:name`; a final `*` matches the rest of the path. */
  pattern: string;
  handler: Handler;
  /** Asks for the ID token of an account. Routes without it are open to anyone. */
  account?: true;
}

export function matchPattern(pattern: string, pathname: string): Record<string, string> | null {
  const expected = pattern.split('/');
  const actual = pathname.split('/');
  const open = expected.at(-1) === '*';
  if (open) expected.pop();
  if (open ? actual.length <= expected.length : actual.length !== expected.length) return null;

  const params: Record<string, string> = {};
  for (const [i, part] of expected.entries()) {
    const value = actual[i] ?? '';
    if (part.startsWith(':')) {
      if (!value) return null;
      params[part.slice(1)] = value;
    } else if (part !== value) {
      return null;
    }
  }
  return params;
}

export function createFetch(routes: readonly Route[]) {
  return async (request: Request, env: Env, ctx: ExecutionContext): Promise<Response> => {
    const started = Date.now();
    const url = new URL(request.url);
    const log: RouteContext['log'] = {};
    let route = 'unmatched';
    let response: Response;

    try {
      if (!checkEnv(env)) {
        route = 'env_check';
        response = errorResponse('internal');
      } else {
        response = errorResponse('not_found');
        for (const candidate of routes) {
          if (candidate.method !== request.method) continue;
          const params = matchPattern(candidate.pattern, url.pathname);
          if (!params) continue;
          route = candidate.pattern;
          response = await candidate.handler({ request, url, env, ctx, params, log });
          break;
        }
      }
    } catch (error) {
      response =
        error instanceof HttpError
          ? errorResponse(error.code, error.message)
          : errorResponse('internal');
    }

    logRequest({ route, status: response.status, ms: Date.now() - started, ...log });
    return withSecurityHeaders(response, url);
  };
}
