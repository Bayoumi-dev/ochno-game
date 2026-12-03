import { monitorEventLoopDelay } from 'node:perf_hooks';

import {
  dominoRulesOf,
  API,
  BlockRequest,
  GAME_ROOMS,
  PROTOCOL_VERSION,
  ReportRequest,
  RoomListQuery,
  UpdateMeRequest,
  UploadPhotoRequest,
  type HealthResponse,
  type MeResponse,
  type PhotoResponse,
  type RoomListResponse,
  type RoomSummary,
} from '@ochno/protocol';
import { createEndpoint, createRouter, logger, matchMaker } from 'colyseus';

import { reportError } from './monitoring';
import { OchnoRoom } from './rooms/OchnoRoom';
import type { TableListing } from './rooms/table';
import { getPhotoStorage, getStore, parseJpeg, type PhotoStorage } from './store';

/** At most this many tables in the room list. */
export const ROOM_LIST_LIMIT = 50;

const startedAt = Date.now();

// Event-loop delay, reset every minute so /health shows recent load.
const loopDelay = monitorEventLoopDelay({ resolution: 20 });
loopDelay.enable();
setInterval(() => loopDelay.reset(), 60_000).unref();

type Ctx = {
  headers?: Headers;
  error: (status: 'UNAUTHORIZED', body: { message: string }) => Error;
};

/** The player behind `Authorization: Bearer <token>`: the same check as joining a table. */
async function playerOf(ctx: Ctx): Promise<string> {
  const header = ctx.headers?.get('authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '') || undefined;
  try {
    return (await OchnoRoom.verify(token)).userId;
  } catch {
    throw ctx.error('UNAUTHORIZED', { message: 'Please sign in again' });
  }
}

const health = createEndpoint('/health', { method: 'GET' }, async (): Promise<HealthResponse> => ({
  ok: true,
  protocolVersion: PROTOCOL_VERSION,
  uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
  rooms: matchMaker.stats.local.roomCount,
  players: matchMaker.stats.local.ccu,
  memoryMb: Math.round(process.memoryUsage().rss / 1e6),
  eventLoopLagMs: Math.round(loopDelay.percentile(99) / 1e6),
}));

const getMe = createEndpoint(API.me, { method: 'GET' }, async (ctx): Promise<MeResponse> => {
  const id = await playerOf(ctx);
  return (await getStore()).getMe(id);
});

const updateMe = createEndpoint(API.me, { method: 'PUT', body: UpdateMeRequest }, async (ctx) => {
  const id = await playerOf(ctx);
  await (await getStore()).saveProfile(id, ctx.body);
  return { ok: true };
});

const deleteMe = createEndpoint(API.me, { method: 'DELETE' }, async (ctx) => {
  const id = await playerOf(ctx);
  const store = await getStore();
  const photoUrl = (await store.getProfile(id))?.photoUrl;
  await store.deleteAccount(id);
  removePhoto(photoUrl);
  logger.info(`account deleted ${id}`);
  return { ok: true };
});

/**
 * Your profile photo: a JPEG (base64, at most PHOTO_MAX_BYTES) that the server checks and
 * stores; the old one is deleted. 400 bad base64, 413 too big, 415 not a JPEG, 403 for
 * identities without an account, 503 where photos can't be stored (development).
 */
const uploadPhoto = createEndpoint(
  API.photo,
  { method: 'PUT', body: UploadPhotoRequest },
  async (ctx): Promise<PhotoResponse> => {
    const id = await playerOf(ctx);
    const photo = parseJpeg(ctx.body.image);
    if (!photo.ok) {
      if (photo.error === 'tooLarge') {
        throw ctx.error('PAYLOAD_TOO_LARGE', { message: 'That photo is too big' });
      }
      if (photo.error === 'notJpeg') {
        throw ctx.error('UNSUPPORTED_MEDIA_TYPE', { message: 'Photos must be JPEGs' });
      }
      throw ctx.error('BAD_REQUEST', { message: 'Invalid photo' });
    }
    const storage = getPhotoStorage();
    if (!storage) {
      throw ctx.error('SERVICE_UNAVAILABLE', { message: 'Photos are not available here' });
    }

    const store = await getStore();
    const previous = (await store.getProfile(id))?.photoUrl;
    const photoUrl = await storage.upload(id, photo.jpeg);
    if (!(await store.setPhotoUrl(id, photoUrl))) {
      removePhoto(photoUrl, storage);
      throw ctx.error('FORBIDDEN', { message: 'Save your account to add a photo' });
    }
    if (previous !== photoUrl) removePhoto(previous, storage);
    return { photoUrl };
  },
);

const deletePhoto = createEndpoint(
  API.photo,
  { method: 'DELETE' },
  async (ctx): Promise<PhotoResponse> => {
    const id = await playerOf(ctx);
    const store = await getStore();
    const previous = (await store.getProfile(id))?.photoUrl;
    if (previous) {
      await store.setPhotoUrl(id, null);
      removePhoto(previous);
    }
    return { photoUrl: null };
  },
);

/** Deletes an old photo in the background; a failure only leaves an unused file behind. */
function removePhoto(
  url: string | null | undefined,
  storage: PhotoStorage | null = getPhotoStorage(),
): void {
  if (!url || !storage) return;
  storage.remove(url).catch((error: unknown) => reportError(error, 'photo delete'));
}

/**
 * The public tables of one game, for anyone (no sign-in): those still in the lobby first,
 * then the ones playing. Tables keep their listing in their matchmaking metadata.
 */
const rooms = createEndpoint(
  API.rooms,
  { method: 'GET', query: RoomListQuery },
  async (ctx): Promise<RoomListResponse> => {
    const { game } = ctx.query;
    const listed = await matchMaker.query({ name: GAME_ROOMS[game].private });
    const summaries = listed.flatMap((room): RoomSummary[] => {
      const t = room.metadata as TableListing | undefined;
      if (t?.visibility !== 'public' || t.game !== game || !t.host) return [];
      const { name, host, players, maxPlayers, status } = t;
      const goal = t.goal ?? null;
      const domino = t.dominoTable ? dominoRulesOf(t.dominoTable) : null;
      return [{ code: room.roomId, game, name, host, players, maxPlayers, goal, domino, status }];
    });
    summaries.sort((a, b) => Number(a.status === 'playing') - Number(b.status === 'playing'));
    return { rooms: summaries.slice(0, ROOM_LIST_LIMIT) };
  },
);

const block = createEndpoint(API.blocks, { method: 'POST', body: BlockRequest }, async (ctx) => {
  const id = await playerOf(ctx);
  await (await getStore()).block(id, ctx.body);
  return { ok: true };
});

const unblock = createEndpoint('/me/blocks/:playerId', { method: 'DELETE' }, async (ctx) => {
  const id = await playerOf(ctx);
  await (await getStore()).unblock(id, ctx.params.playerId);
  return { ok: true };
});

const report = createEndpoint(API.reports, { method: 'POST', body: ReportRequest }, async (ctx) => {
  const id = await playerOf(ctx);
  await (await getStore()).report(id, ctx.body);
  logger.info(`report filed by ${id} about ${ctx.body.playerId} (${ctx.body.reason})`);
  return { ok: true };
});

/**
 * Google Play asks apps that create accounts for a web page explaining how to delete one.
 * Served here until the app has its own website.
 */
const deleteAccountPage = createEndpoint(API.deleteAccountPage, { method: 'GET' }, async () => {
  const contact = process.env.SUPPORT_EMAIL;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Delete your Ochno account</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem;line-height:1.55;color:#0e0f14;background:#f6f5ec}h1{font-size:1.6rem}</style>
</head><body>
<h1>Delete your Ochno account</h1>
<p>In the app: open <strong>Settings</strong>, then tap <strong>Delete account</strong> and confirm.</p>
<p>This deletes your account straight away, with your name, stats, match history and block list.
Reports you filed about other players are kept, without your account, so they can still be reviewed.</p>
${contact ? `<p>Can't open the app? Email <a href="mailto:${contact}">${contact}</a> from the address you want us to reply to, with your player name, and we'll delete your account within 30 days.</p>` : ''}
</body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
});

/** The link in the "confirm your email" message lands here. */
const emailConfirmedPage = createEndpoint(API.emailConfirmedPage, { method: 'GET' }, async () => {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ochno: email confirmed</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1.2rem;line-height:1.55;color:#f6f5ec;background:#0e0f14;text-align:center}h1{font-size:1.7rem}b{color:#fcc419}</style>
</head><body>
<h1>Email confirmed</h1>
<p>Your Ochno account is saved. Go back to <b>Ochno</b>: your profile shows it within a few seconds.</p>
<p>If the link said it expired, send a new one from your profile.</p>
</body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
});

export const routes = createRouter({
  health,
  getMe,
  updateMe,
  deleteMe,
  block,
  unblock,
  report,
  uploadPhoto,
  deletePhoto,
  rooms,
  deleteAccountPage,
  emailConfirmedPage,
});
