/** Typed access to the panel's HTTP API. The contracts live in `@slidezap/protocol`. */
import {
  ERROR_STATUS,
  type ConfigResponse,
  type DeckCreateRequest,
  type DeckDetailResponse,
  type DeckFinishRequest,
  type DeckImagesResponse,
  type DeckListResponse,
  type DeckPatchRequest,
  type DeckPhoneRequest,
  type DeckPhoneResponse,
  type DeckQuizRequest,
  type DeckQuizResponse,
  type DeckResponse,
  type DeleteAccountResponse,
  type EndRoomResponse,
  type ErrorCode,
  type FlagRequest,
  type ImageSize,
  type ImageUploadResponse,
  type MeResponse,
  type PairKind,
  type PairStartResponse,
  type ReportResponse,
  type RoomCreateResponse,
  type RoomListResponse,
  type RoomStatusResponse,
} from '@slidezap/protocol';

export class ApiError extends Error {
  readonly code: ErrorCode;
  /** 0 when no answer arrived. */
  readonly status: number;

  constructor(code: ErrorCode, status: number) {
    super(`API error: ${code}`);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export interface ApiOptions {
  /** Asked before every call, so that an expired token is never reused. */
  token(): Promise<string | null>;
  fetch?: typeof fetch;
  /** The server no longer accepts the session. */
  unauthenticated?(): void;
  /** The account is being deleted: all that is left to do with it is to finish. */
  accountDeleting?(): void;
}

interface Call {
  body?: unknown;
  raw?: Blob;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Public routes send no token. */
  anonymous?: boolean;
}

const isCode = (value: unknown): value is ErrorCode =>
  typeof value === 'string' && Object.hasOwn(ERROR_STATUS, value);

async function failureOf(response: Response): Promise<ApiError> {
  let code: unknown;
  try {
    code = ((await response.json()) as { error?: { code?: unknown } }).error?.code;
  } catch {
    // Not our JSON: an error page from somewhere along the way.
    code = response.status >= 500 ? 'unavailable' : 'internal';
  }
  return new ApiError(isCode(code) ? code : 'internal', response.status);
}

const part = encodeURIComponent;

export function createApi(options: ApiOptions) {
  async function call<T>(method: string, path: string, request: Call = {}): Promise<T> {
    const headers: Record<string, string> = { ...request.headers };
    let body: BodyInit | undefined = request.raw;
    if (request.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(request.body);
    }

    let response: Response;
    try {
      if (!request.anonymous) {
        const token = await options.token();
        if (token) headers['authorization'] = `Bearer ${token}`;
      }
      const send = options.fetch ?? fetch;
      response = await send(path, { method, headers, body, signal: request.signal });
    } catch (error) {
      if (request.signal?.aborted) throw error;
      throw new ApiError('unavailable', 0);
    }

    if (!response.ok) {
      const failure = await failureOf(response);
      if (failure.code === 'unauthenticated') options.unauthenticated?.();
      if (failure.code === 'account_deleting') options.accountDeleting?.();
      throw failure;
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  const deck = (id: string) => `/api/decks/${part(id)}`;
  const room = (id: string) => `/api/rooms/${part(id)}`;

  return {
    config: () => call<ConfigResponse>('GET', '/api/config', { anonymous: true }),
    me: () => call<MeResponse>('GET', '/api/me'),
    /** Opens the account. The token is good for one call. */
    join: (token: string) => call<MeResponse>('POST', '/api/me', { body: { token } }),
    deleteAccount: () =>
      call<DeleteAccountResponse>('DELETE', '/api/me', { body: { confirm: 'EXCLUIR' } }),

    listDecks: () => call<DeckListResponse>('GET', '/api/decks'),
    createDeck: (input: DeckCreateRequest) =>
      call<DeckResponse>('POST', '/api/decks', { body: input }),
    getDeck: (id: string) => call<DeckDetailResponse>('GET', deck(id)),
    patchDeck: (id: string, patch: DeckPatchRequest) =>
      call<DeckResponse>('PATCH', deck(id), { body: patch }),
    deleteDeck: (id: string) => call<void>('DELETE', deck(id)),
    getQuiz: (id: string) => call<DeckQuizResponse>('GET', `${deck(id)}/quiz`),
    putQuiz: (id: string, quiz: DeckQuizRequest) =>
      call<DeckQuizResponse>('PUT', `${deck(id)}/quiz`, { body: quiz }),
    getPhone: (id: string) => call<DeckPhoneResponse>('GET', `${deck(id)}/phone`),
    putPhone: (id: string, phone: DeckPhoneRequest) =>
      call<DeckPhoneResponse>('PUT', `${deck(id)}/phone`, { body: phone }),

    listImages: (id: string) => call<DeckImagesResponse>('GET', `${deck(id)}/images`),
    putImage: (
      id: string,
      image: { n: number; size: ImageSize; blob: Blob; sha256: string },
      signal?: AbortSignal,
    ) =>
      call<ImageUploadResponse>('PUT', `${deck(id)}/slides/${image.n}/${image.size}`, {
        raw: image.blob,
        headers: { 'content-type': 'image/webp', 'x-content-sha256': image.sha256 },
        signal,
      }),
    finishDeck: (id: string, slides: DeckFinishRequest['slides']) =>
      call<DeckResponse>('POST', `${deck(id)}/finish`, { body: { slides } }),

    createRoom: (deckId: string) =>
      call<RoomCreateResponse>('POST', '/api/rooms', { body: { deckId } }),
    listRooms: () => call<RoomListResponse>('GET', '/api/rooms'),
    getRoom: (id: string) => call<RoomStatusResponse>('GET', room(id)),
    pair: (id: string, kind: PairKind) =>
      call<PairStartResponse>('POST', `${room(id)}/pair`, { body: { kind } }),
    revoke: (id: string, kind: PairKind) =>
      call<void>('POST', `${room(id)}/revoke`, { body: { kind } }),
    endRoom: (id: string) => call<EndRoomResponse>('POST', `${room(id)}/end`),
    deleteRoom: (id: string) => call<void>('DELETE', room(id)),
    report: (id: string) => call<ReportResponse>('GET', `${room(id)}/report`),
    resetMetrics: (id: string) => call<void>('POST', `${room(id)}/reset-metrics`),

    flag: (code: string, body: FlagRequest) =>
      call<void>('POST', `/api/j/${part(code)}/flag`, { body, anonymous: true }),
  };
}

export type Api = ReturnType<typeof createApi>;
