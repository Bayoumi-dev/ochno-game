import { ColyseusSDK, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  ROOM_NAME,
  ServerMessageType,
  type ErrorMessage,
  type LobbyState,
  type StartMessage,
  type StateMessage,
  type WelcomeMessage,
} from '@ochno/protocol';

import { getAuthToken } from '@/net/identity';
import { getServerUrl } from '@/net/serverUrl';

import type { GameClient, GameListener, Move } from './client';

export type SessionSnapshot = {
  code: string;
  playerId: string;
  lobby: LobbyState | null;
  /** Lobby-level error (game errors go to the game screen). */
  error: string | null;
  /** The connection dropped and the client is trying to get back in. */
  reconnecting: boolean;
  /** The connection ended (server closed the table or the network dropped for good). */
  closed: boolean;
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
    error: null,
    reconnecting: false,
    closed: false,
  };
  private lastState: StateMessage | null = null;
  private watchers = new Set<(s: SessionSnapshot) => void>();
  private gameListener: GameListener | null = null;
  private leaving = false;

  private constructor(private readonly room: Room) {
    room.onMessage(ServerMessageType.welcome, (m: WelcomeMessage) =>
      this.update({ code: m.code, playerId: m.playerId }),
    );
    room.onMessage(ServerMessageType.lobby, (m: LobbyState) => this.update({ lobby: m }));
    room.onMessage(ServerMessageType.state, (m: StateMessage) => {
      this.lastState = m;
      this.gameListener?.onUpdate(m);
    });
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
    });
    room.onError((code: number, message?: string) => {
      console.log(`[ochno] room error ${code}: ${message ?? ''}`);
    });
    room.onLeave((code: number) => {
      console.log(`[ochno] left table (${code})`);
      if (!this.leaving) this.update({ closed: true, reconnecting: false });
    });
  }

  /** Creates a new private table; you become its host. */
  static async create(displayName: string): Promise<OnlineSession> {
    const sdk = await connectSdk();
    return new OnlineSession(await sdk.create(ROOM_NAME, joinOptions(displayName)));
  }

  /** Joins a table by its 6-character code. */
  static async join(code: string, displayName: string): Promise<OnlineSession> {
    const sdk = await connectSdk();
    return new OnlineSession(await sdk.joinById(code, joinOptions(displayName)));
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

  leave() {
    this.leaving = true;
    this.gameListener = null;
    void this.room.leave(true).catch(() => undefined);
  }

  /** The game screen's view of this table. Disposing it leaves the table. */
  gameClient(): GameClient {
    return {
      start: (listener) => {
        this.gameListener = listener;
        if (this.lastState) listener.onUpdate(this.lastState);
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

function joinOptions(displayName: string) {
  return { protocolVersion: PROTOCOL_VERSION, displayName };
}

async function connectSdk(): Promise<ColyseusSDK> {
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
  if (/network|failed to fetch|ECONNREFUSED|timed out/i.test(message)) {
    return "Can't reach the game server. Check your connection.";
  }
  return message || 'Something went wrong. Try again.';
}
