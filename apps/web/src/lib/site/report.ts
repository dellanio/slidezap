import type { FlagRequest } from '@slidezap/protocol';
import { ApiError, type Api } from '../api/client.ts';

/** What happened to a report, as the page tells it. */
export type ReportOutcome = 'sent' | 'notFound' | 'gone' | 'tooMany' | 'offline' | 'failed';

export async function sendReport(
  api: Pick<Api, 'flag'>,
  code: string,
  request: FlagRequest,
): Promise<ReportOutcome> {
  try {
    await api.flag(code, request);
    return 'sent';
  } catch (error) {
    if (!(error instanceof ApiError)) return 'failed';
    if (error.status === 0) return 'offline';
    if (error.code === 'not_found') return 'notFound';
    if (error.code === 'gone') return 'gone';
    return error.code === 'rate_limited' ? 'tooMany' : 'failed';
  }
}
