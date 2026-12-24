/**
 * The request log. Route pattern (never the path), status, duration and room id:
 * no e-mail, IP, token, PIN, participant id or URL may ever be added here.
 */
export interface RequestLog {
  route: string;
  status: number;
  ms: number;
  roomId?: string;
}

export function logRequest(entry: RequestLog): void {
  // eslint-disable-next-line no-console
  console.log(entry);
}

/** Many accounts opened in the last hour. `sent`: the message about it went out. */
export function logSignups(entry: { lastHour: number; sent: boolean }): void {
  // eslint-disable-next-line no-console
  console.log({ route: 'signups', ...entry });
}

/** The daily cleanup, in counts only. */
export interface CleanupLog {
  removed: {
    accounts: number;
    purges: number;
    stuckRooms: number;
    reports: number;
    decks: number;
  };
  failed: number;
  requests: number;
}

export function logCleanup(entry: CleanupLog): void {
  // eslint-disable-next-line no-console
  console.log({ route: 'cron', ...entry });
}
