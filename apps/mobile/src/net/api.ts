import {
  API,
  MeResponse,
  PhotoResponse,
  RoomListResponse,
  type BlockRequest,
  type GameId,
  type ReportRequest,
  type UpdateMeRequest,
} from '@ochno/protocol';

import { getAuthToken } from './identity';
import { getServerUrl } from './serverUrl';

const TIMEOUT_MS = 8000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Calls the game server's account API as you. */
async function call(
  path: string,
  init: { method: string; body?: unknown; timeoutMs?: number } = { method: 'GET' },
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? TIMEOUT_MS);
  try {
    const token = await getAuthToken();
    const res = await fetch(`${getServerUrl()}${path}`, {
      method: init.method,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new ApiError(body?.message ?? `Request failed (${res.status})`, res.status);
    }
    return (await res.json()) as unknown;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("Can't reach the game server. Check your connection.", 0);
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  me: async () => MeResponse.parse(await call(API.me)),
  rename: (body: UpdateMeRequest) => call(API.me, { method: 'PUT', body }),
  deleteAccount: () => call(API.me, { method: 'DELETE' }),
  block: (body: BlockRequest) => call(API.blocks, { method: 'POST', body }),
  unblock: (playerId: string) => call(API.block(playerId), { method: 'DELETE' }),
  report: (body: ReportRequest) => call(API.reports, { method: 'POST', body }),
  /** Uploads your photo (a base64 JPEG); returns its public URL. */
  uploadPhoto: async (image: string) =>
    PhotoResponse.parse(
      await call(API.photo, { method: 'PUT', body: { image }, timeoutMs: 30_000 }),
    ),
  deletePhoto: async () => PhotoResponse.parse(await call(API.photo, { method: 'DELETE' })),
  /** Public tables of a game, waiting ones first. */
  rooms: async (game: GameId) => RoomListResponse.parse(await call(`${API.rooms}?game=${game}`)),
};
