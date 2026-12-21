/**
 * The only request log. Route pattern (never the path), status, duration and room id:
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
