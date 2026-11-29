import { ColyseusSDK, type Room } from '@colyseus/sdk';
import {
  EMOTE_COOLDOWN_MS,
  JOIN_BLOCKED,
  PROTOCOL_VERSION,
  QUICK_ROOM_NAME,
  ROOM_NAME,
  ServerMessageType,
  type Emote,
  type EmoteMessage,
  type ErrorMessage,
  type LobbyState,
  type StartMessage,
  type StateMessage,
  type WelcomeMessage,
} from '@ochno/protocol';

import { EMOTE_SHOW_MS } from '@/feel/emotes';
import { useSettings } from '@/feel/settings';
import { playSound } from '@/feel/sound';
import { clearActiveTable, saveActiveTable, type ActiveTable } from '@/net/activeTable';
import { getAuthToken, loadAvatar } from '@/net/identity';
import { getServerUrl } from '@/net/serverUrl';

import { useAccount } from './account';
import type { GameClient, GameListener, Move } from './client';

export type SessionSnapshot = {
  code: string;
  playerId: string;
  lobby: LobbyState | null;
  /** Quick match: when (Date.now() ms) bots fill the empty seats. */
  fillDeadline: number | null;
  /** Lobby-level error (game errors go to the game screen). */
  error: string | null;
  /** The connection dropped and the client is trying to get back in. */
  reconnecting: boolean;
  /** The connection ended (server closed the table or the network dropped for good). */
  closed: boolean;
  /** Reactions on screen right now, by player; `n` tells repeats apart. */
  emotes: Record<string, { emote: Emote; n: number }>;
};

/**
 * One connection to an online table. Buffers what the server sends, so the lobby and
 * game screens can attach at any time, and exposes the game as a GameClient.
 */
export class OnlineSession {
  private snapshot: SessionSnapshot = {
    code: '',
    playerId: '',
    lobby: null,
    fillDeadline: null,
    error: null,
    reconnecting: false,
    closed: false,
    emotes: {},
  };
  private emoteCount = 0;
  private lastEmoteAt = 0;
  private lastState: StateMessage | null = null;
  private lastStateAt = 0;
  private watchers = new Set<(s: SessionSnapshot) => void>();
  private gameListener: GameListener | null = null;
  private leaving = false;

  private constructor(private readonly room: Room) {
    room.onMessage(ServerMessageType.welcome, (m: WelcomeMessage) => {
      this.update({ code: m.code, playerId: m.playerId });
      this.remember();
    });
    room.onMessage(ServerMessageType.lobby, (m: LobbyState) =>
      this.update({
        lobby: m,
        fillDeadline: m.fillInMs === null ? null : Date.now() + m.fillInMs,
      }),
    );
    room.onMessage(ServerMessageType.state, (m: StateMessage) => {
      this.lastState = m;
      this.lastStateAt = Date.now();
      this.gameListener?.onUpdate(m);
    });
    room.onMessage(ServerMessageType.emote, (m: EmoteMessage) => this.showEmote(m));
    room.onMessage(ServerMessageType.error, (m: ErrorMessage) => {
      if (this.gameListener) this.gameListener.onError(m);
      else this.update({ error: m.message });
    });
    room.onDrop((code: number, reason?: string) => {
      console.log(
        `[ochno] connection dropped (${code}${reason ? `: ${reason}` : ''}), reconnecting`,
      );
      this.update({ reconnecting: true });
    });
    room.onReconnect(() => {
      console.log('[ochno] reconnected');
      this.update({ reconnecting: false });
      this.remember();
    });
    room.onError((code: number, message?: string) => {
      console.log(`[ochno] room error ${code}: ${message ?? ''}`);
    });
    room.onLeave((code: number) => {
      console.log(`[ochno] left table (${code})`);
      if (!this.leaving) this.update({ closed: true, reconnecting: false });
      void clearActiveTable();
    });
  }

  /** Creates a new private table; you become its host. */
  static async create(displayName: string, players: number): Promise<OnlineSession> {
    const sdk = await connectSdk();
    return new OnlineSession(await sdk.create(ROOM_NAME, await joinOptions(displayName, players)));
  }

  /** Joins a table by its 6-character code. */
  static async join(code: string, displayName: string): Promise<OnlineSession> {
    const sdk = await connectSdk();
    return new OnlineSession(await sdk.joinById(code, await joinOptions(displayName)));
  }

  /** Quick match: a public table that starts on its own, with bots in the empty seats. */
  static async quick(displayName: string, players: number): Promise<OnlineSession> {
    const sdk = await connectSdk();
    // The server only matches tables of this size (it filters on maxClients).
    const options = { ...(await joinOptions(displayName, players)), maxClients: players };
    try {
      return new OnlineSession(await sdk.joinOrCreate(QUICK_ROOM_NAME, options));
    } catch (error) {
      // The open table has someone you blocked (or who blocked you): start a fresh one.
      if ((error as { code?: number }).code !== JOIN_BLOCKED) throw error;
      return new OnlineSession(await sdk.create(QUICK_ROOM_NAME, options));
    }
  }

  /**
   * Back to a table after the app restarted. The reconnection token works for a minute;
   * after that the server still gives your seat back when you join with its code.
   */
  static async rejoin(table: ActiveTable, displayName: string): Promise<OnlineSession> {
    const sdk = await connectSdk();
    try {
      return new OnlineSession(await sdk.reconnect(table.reconnectionToken));
    } catch {
      return new OnlineSession(await sdk.joinById(table.code, await joinOptions(displayName)));
    }
  }

  get current(): SessionSnapshot {
    return this.snapshot;
  }

  watch(fn: (s: SessionSnapshot) => void): () => void {
    this.watchers.add(fn);
    fn(this.snapshot);
    return () => this.watchers.delete(fn);
  }

  /** Host only: deal the first round. */
  start(options: StartMessage) {
    this.update({ error: null });
    this.room.send('start', options);
  }

  /** After the match: ask for another one with the same seats. */
  rematch() {
    this.room.send('rematch', {});
  }

  /** Sends a reaction. Returns false while the last one is cooling down. */
  sendEmote(emote: Emote): boolean {
    const now = Date.now();
    if (now - this.lastEmoteAt < EMOTE_COOLDOWN_MS) return false;
    this.lastEmoteAt = now;
    this.room.send('emote', { emote });
    return true;
  }

  private showEmote({ playerId, emote }: EmoteMessage) {
    const mine = playerId === this.snapshot.playerId;
    if (!mine && !useSettings.getState().emotes) return;
    if (!mine && useAccount.getState().blockedIds.has(playerId)) return;
    const n = ++this.emoteCount;
    if (!mine) playSound('emote');
    this.update({ emotes: { ...this.snapshot.emotes, [playerId]: { emote, n } } });
    setTimeout(() => {
      if (this.snapshot.emotes[playerId]?.n !== n) return;
      const { [playerId]: _gone, ...rest } = this.snapshot.emotes;
      this.update({ emotes: rest });
    }, EMOTE_SHOW_MS);
  }

  /** Take your seat back from the bot that played while you were away. */
  resume() {
    this.room.send('resume', {});
  }

  leave() {
    this.leaving = true;
    this.gameListener = null;
    void clearActiveTable();
    void this.room.leave(true).catch(() => undefined);
  }

  private remember() {
    if (this.leaving || !this.snapshot.code) return;
    void saveActiveTable({
      code: this.snapshot.code,
      reconnectionToken: this.room.reconnectionToken,
    });
  }

  /** The game screen's view of this table. Disposing it leaves the table. */
  gameClient(): GameClient {
    return {
      start: (listener) => {
        this.gameListener = listener;
        const last = this.lastState;
        if (last) {
          // The clock kept running since this arrived.
          const elapsed = Date.now() - this.lastStateAt;
          const clock = last.clock && { ...last.clock, msLeft: last.clock.msLeft - elapsed };
          listener.onUpdate({ ...last, clock });
        }
      },
      send: (move) => this.sendMove(move),
      dispose: () => this.leave(),
    };
  }

  private sendMove(move: Move) {
    const stateVersion = this.lastState?.view.version ?? 0;
    switch (move.type) {
      case 'play':
        this.room.send('play', { stateVersion, cardId: move.cardId, chosenSuit: move.chosenSuit });
        break;
      case 'draw':
      case 'pass':
        this.room.send(move.type, { stateVersion });
        break;
      case 'callOchno':
      case 'nextRound':
        this.room.send(move.type, {});
        break;
      case 'catchOchno':
        this.room.send('catchOchno', { targetId: move.targetId });
        break;
    }
  }

  private update(patch: Partial<SessionSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const fn of this.watchers) fn(this.snapshot);
  }
}

async function joinOptions(displayName: string, players?: number) {
  return { protocolVersion: PROTOCOL_VERSION, displayName, players, avatar: await loadAvatar() };
}

export async function connectSdk(): Promise<ColyseusSDK> {
  const url = new URL(getServerUrl());
  const secure = url.protocol === 'https:';
  const sdk = new ColyseusSDK({
    hostname: url.hostname,
    port: Number(url.port || (secure ? 443 : 80)),
    secure,
    pathname: '',
  });
  sdk.auth.token = await getAuthToken();
  return sdk;
}

/** Turns a join/create failure into words for the player. */
export function describeJoinError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/not found|no rooms|invalid room/i.test(message))
    return 'No table with that code. Check it and try again.';
  if (/is locked|table is full/i.test(message)) return 'That table is full.';
  if (/network|failed to fetch|ECONNREFUSED|timed out/i.test(message)) {
    return "Can't reach the game server. Check your connection.";
  }
  return message || 'Something went wrong. Try again.';
}
