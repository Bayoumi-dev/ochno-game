import { ColyseusSDK, type Room } from '@colyseus/sdk';
import {
  CHAT_MAX_LENGTH,
  EMOTE_COOLDOWN_MS,
  GAME_ROOMS,
  JOIN_BLOCKED,
  PROTOCOL_VERSION,
  ServerMessageType,
  type ChatHistoryMessage,
  type ChatMessage,
  type DominoStateMessage,
  type DominoTableId,
  type Emote,
  type EmoteMessage,
  type FightStateMessage,
  type Visibility,
  type ErrorMessage,
  type GameId,
  type LobbyState,
  type LudoStartMessage,
  type LudoStateMessage,
  type StartMessage,
  type StateMessage,
  type WelcomeMessage,
} from '@ochno/protocol';

import { EMOTE_SHOW_MS } from '@/feel/emotes';
import { useSettings } from '@/feel/settings';
import { playSound } from '@/feel/sound';
import { isFight } from '@/game/games';
import { clearActiveTable, saveActiveTable, type ActiveTable } from '@/net/activeTable';
import { getAuthToken, loadAvatar } from '@/net/identity';
import { getServerUrl } from '@/net/serverUrl';

import { useAccount } from './account';
import type { GameClient, GameListener, Move } from './client';
import type { DominoClient, DominoListener } from './dominoClient';
import { OnlineFight, type FightClient } from './fightClient';
import type { LudoClient, LudoListener, LudoMove } from './ludoClient';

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
  /** The table's chat, oldest first (the last CHAT_KEEP lines). */
  chat: ChatMessage[];
  /** Chat lines that arrived since the chat was last open. */
  unread: number;
  /** Chat lines on screen over a player right now, by player. */
  bubbles: Record<string, { text: string; n: number }>;
};

/** Chat lines the app keeps for a table. */
const CHAT_KEEP = 60;
/** How long a chat line stays over the sender's picture. */
const BUBBLE_SHOW_MS = 3500;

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
    chat: [],
    unread: 0,
    bubbles: {},
  };
  private chatOpen = false;
  private emoteCount = 0;
  private lastEmoteAt = 0;
  private waitingEmote: ReturnType<typeof setTimeout> | null = null;
  private lastState: StateMessage | null = null;
  private lastLudo: LudoStateMessage | null = null;
  private ludoListener: LudoListener | null = null;
  private lastDomino: DominoStateMessage | null = null;
  private dominoListener: DominoListener | null = null;
  private lastFight: FightStateMessage | null = null;
  private fight: OnlineFight | null = null;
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
    room.onMessage(
      ServerMessageType.state,
      (m: StateMessage | LudoStateMessage | DominoStateMessage | FightStateMessage) => {
        this.lastStateAt = Date.now();
        // Fights are packed, Ludo views have tokens, domino views a chain; the rest is Ochno.
        if ('fight' in m) {
          this.lastFight = m;
          this.fight?.receive(m);
        } else if ('chain' in m.view) {
          this.lastDomino = m as DominoStateMessage;
          this.dominoListener?.onUpdate(this.lastDomino);
        } else if ('tokens' in m.view) {
          this.lastLudo = m as LudoStateMessage;
          this.ludoListener?.onUpdate(this.lastLudo);
        } else {
          this.lastState = m as StateMessage;
          this.gameListener?.onUpdate(this.lastState);
        }
      },
    );
    room.onMessage(ServerMessageType.emote, (m: EmoteMessage) => this.showEmote(m));
    room.onMessage(ServerMessageType.chat, (m: ChatMessage) => this.receiveChat(m));
    room.onMessage(ServerMessageType.chatHistory, (m: ChatHistoryMessage) =>
      this.update({ chat: m.messages.slice(-CHAT_KEEP) }),
    );
    room.onMessage(ServerMessageType.error, (m: ErrorMessage) => {
      if (this.gameListener) this.gameListener.onError(m);
      else if (this.ludoListener) this.ludoListener.onError(m);
      else if (this.dominoListener) this.dominoListener.onError(m);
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

  /**
   * Creates a new table of `game`; you become its host. Public tables are listed in the
   * room list for anyone to join; private ones are joined by code or invite.
   */
  static async create(
    game: GameId,
    displayName: string,
    players: number,
    table: {
      visibility?: Visibility;
      roomName?: string;
      goal?: 2 | 4;
      dominoTable?: DominoTableId;
      fighter?: 'dudu' | 'bubu';
    } = {},
  ): Promise<OnlineSession> {
    const sdk = await connectSdk();
    const options = { ...(await joinOptions(displayName, players)), ...table };
    return new OnlineSession(await sdk.create(GAME_ROOMS[game].private, options));
  }

  /** Joins a table by its 6-character code. */
  static async join(code: string, displayName: string): Promise<OnlineSession> {
    const sdk = await connectSdk();
    return new OnlineSession(await sdk.joinById(code, await joinOptions(displayName)));
  }

  /** Quick match: a public table that starts on its own, with bots in the empty seats. */
  static async quick(
    game: GameId,
    displayName: string,
    players: number,
    /** Ludo: quick match only pairs people who chose the same goal. */
    goal?: 2 | 4,
    /** Dudu Bubu fight: the character you'd like to play. */
    fighter?: 'dudu' | 'bubu',
    /** Dominoes: quick match only pairs people who chose the same rules. */
    dominoTable?: DominoTableId,
  ): Promise<OnlineSession> {
    const room = GAME_ROOMS[game].quick;
    const sdk = await connectSdk();
    // The server only matches tables of this size (it filters on maxClients).
    const options = {
      ...(await joinOptions(displayName, players)),
      maxClients: players,
      ...(game === 'ludo' ? { goal: goal ?? 4 } : {}),
      ...(game === 'dominoes' ? { dominoTable: dominoTable ?? 'draw-0' } : {}),
      ...(isFight(game) && fighter ? { fighter } : {}),
    };
    try {
      return new OnlineSession(await sdk.joinOrCreate(room, options));
    } catch (error) {
      // The open table has someone you blocked (or who blocked you): start a fresh one.
      if ((error as { code?: number }).code !== JOIN_BLOCKED) throw error;
      return new OnlineSession(await sdk.create(room, options));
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

  /** The game this table plays (known once the first lobby message arrives). */
  get game(): GameId | null {
    return this.snapshot.lobby?.game ?? null;
  }

  /** Host only: deal the first round. */
  start(options: StartMessage | LudoStartMessage) {
    this.update({ error: null });
    this.room.send('start', options);
  }

  /** After the match: ask for another one with the same seats. */
  rematch() {
    this.room.send('rematch', {});
  }

  /** Sends a reaction. While the last one is cooling down, the newest waits its turn. */
  sendEmote(emote: Emote): void {
    if (this.waitingEmote) clearTimeout(this.waitingEmote);
    this.waitingEmote = null;
    // Too soon after the last one, and the server would drop it: it goes as soon as it may.
    const wait = this.lastEmoteAt + EMOTE_COOLDOWN_MS + 100 - Date.now();
    if (wait > 0) {
      this.waitingEmote = setTimeout(() => this.sendEmote(emote), wait);
      return;
    }
    this.lastEmoteAt = Date.now();
    if (!this.leaving) this.room.send('emote', { emote });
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

  /** Sends a chat line to the table. Returns false if it's empty. */
  sendChat(text: string): boolean {
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LENGTH);
    if (!clean) return false;
    this.room.send('chat', { text: clean });
    return true;
  }

  /** The chat is open (nothing is unread) or closed (new lines count as unread). */
  setChatOpen(open: boolean) {
    this.chatOpen = open;
    if (open && this.snapshot.unread) this.update({ unread: 0 });
  }

  private receiveChat(m: ChatMessage) {
    const mine = m.playerId === this.snapshot.playerId;
    if (!mine && useAccount.getState().blockedIds.has(m.playerId)) return;
    const n = ++this.emoteCount;
    if (!mine) playSound('emote');
    this.update({
      chat: [...this.snapshot.chat, m].slice(-CHAT_KEEP),
      unread: this.chatOpen || mine ? 0 : this.snapshot.unread + 1,
      bubbles: { ...this.snapshot.bubbles, [m.playerId]: { text: m.text, n } },
    });
    setTimeout(() => {
      if (this.snapshot.bubbles[m.playerId]?.n !== n) return;
      const { [m.playerId]: _gone, ...rest } = this.snapshot.bubbles;
      this.update({ bubbles: rest });
    }, BUBBLE_SHOW_MS);
  }

  /** Take your seat back from the bot that played while you were away. */
  resume() {
    this.room.send('resume', {});
  }

  leave() {
    this.leaving = true;
    this.gameListener = null;
    this.ludoListener = null;
    this.dominoListener = null;
    this.fight = null;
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

  /** The fight screen's view of this table. Disposing it leaves the table. */
  fightClient(): FightClient {
    const fight = new OnlineFight(
      this.snapshot.playerId ?? '',
      (message) => this.room.send('input', message),
      () => this.leave(),
    );
    this.fight = fight;
    if (this.lastFight) fight.receive({ ...this.lastFight, events: [] });
    return fight;
  }

  /** The Ludo screen's view of this table. Disposing it leaves the table. */
  ludoClient(): LudoClient {
    return {
      start: (listener) => {
        this.ludoListener = listener;
        const last = this.lastLudo;
        if (last) {
          const elapsed = Date.now() - this.lastStateAt;
          const clock = last.clock && { ...last.clock, msLeft: last.clock.msLeft - elapsed };
          listener.onUpdate({ ...last, events: [], clock });
        }
      },
      send: (move: LudoMove) => {
        const stateVersion = this.lastLudo?.view.version ?? 0;
        if (move.type === 'roll') this.room.send('roll', { stateVersion });
        else this.room.send('move', { stateVersion, token: move.token });
      },
      dispose: () => this.leave(),
    };
  }

  /** The domino screen's view of this table. Disposing it leaves the table. */
  dominoClient(): DominoClient {
    return {
      start: (listener) => {
        this.dominoListener = listener;
        const last = this.lastDomino;
        if (last) {
          const elapsed = Date.now() - this.lastStateAt;
          const clock = last.clock && { ...last.clock, msLeft: last.clock.msLeft - elapsed };
          const nextRoundInMs = last.nextRoundInMs === null ? null : last.nextRoundInMs - elapsed;
          // Straight from the lobby, the deal is still news; later it isn't.
          const events = elapsed < 2500 ? last.events : [];
          listener.onUpdate({ ...last, events, clock, nextRoundInMs });
        }
      },
      send: ({ type, ...move }) => {
        const stateVersion = this.lastDomino?.view.version ?? 0;
        this.room.send(type, { stateVersion, ...move });
      },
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
