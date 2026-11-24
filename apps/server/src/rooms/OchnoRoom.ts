import {
  applyAction,
  chooseBotAction,
  createMatch,
  createRandom,
  eventsFor,
  viewFor,
  type Action,
  type BotLevel,
  type GameEvent,
  type GameState,
} from '@ochno/engine';
import {
  errorMessage,
  JoinOptions,
  LobbyMessages,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ServerMessageType,
  parseClientMessage,
  type ErrorCode,
  type LobbyState,
  type StartMessage,
  type StateMessage,
  type WelcomeMessage,
} from '@ochno/protocol';
import {
  logger,
  matchMaker,
  Room,
  ServerError,
  type AuthContext,
  type Client,
  type Delayed,
} from 'colyseus';

import { authConfigFromEnv, createVerifier, type Verifier } from '../auth';

/** Seconds a dropped player's seat is held before a bot takes it over. */
export const RECONNECT_SECONDS = 60;
/** Bot "thinking" time before a turn, in ms. */
const BOT_TURN_DELAY: [number, number] = [700, 1300];
/** How long each bot level takes to notice a missed "Ochno!", in ms. */
const BOT_CATCH_DELAY: Record<BotLevel, number> = { easy: 2600, normal: 1700, hard: 1100 };
const BOT_NAMES = ['Maya', 'Omar', 'Lin', 'Ravi', 'Zoe', 'Kai'];

export type Seat = {
  /** Player id: the account id for people, `bot:<n>` for bots. */
  id: string;
  name: string;
  /** Current Colyseus session, null when not connected. */
  sessionId: string | null;
  connected: boolean;
  /** True for bots, and for people whose seat a bot has taken over. */
  isBot: boolean;
  botLevel: BotLevel;
};

type AuthResult = JoinOptions & { userId: string };

/**
 * One private Ochno table, joined by its 6-character code (the room id).
 * Lobby → host starts → the server runs the shared engine. Every client only ever
 * receives its own PlayerView and redacted events; the full state never leaves here.
 */
export class OchnoRoom extends Room {
  /** Swappable in tests. */
  static verify: Verifier = createVerifier(authConfigFromEnv());
  /** Multiplies bot delays; tests set it near 0. */
  static botSpeed = 1;

  override maxClients = MAX_PLAYERS;

  readonly seats: Seat[] = [];
  hostId: string | null = null;
  game: GameState | null = null;

  private random = createRandom(Date.now() | 0);
  private turnTimer: Delayed | null = null;
  private watchedVulnerable: string | null = null;
  private catchTimers: Delayed[] = [];

  override async onCreate() {
    this.roomId = await uniqueRoomCode();
    await this.setPrivate(true);

    this.onMessage('start', (client, payload) => this.handleStart(client, payload));
    this.onMessage('nextRound', (client) => this.handleNextRound(client));
    for (const type of ['play', 'draw', 'pass', 'callOchno', 'catchOchno']) {
      this.onMessage(type, (client, payload) => this.handleMove(client, type, payload));
    }
  }

  override async onAuth(
    _client: Client,
    options: unknown,
    context: AuthContext,
  ): Promise<AuthResult> {
    const parsed = JoinOptions.safeParse(options);
    if (!parsed.success) throw new ServerError(400, 'Invalid join options');
    if (parsed.data.protocolVersion !== PROTOCOL_VERSION) {
      throw new ServerError(426, 'Please update Ochno to play online');
    }

    let userId: string;
    try {
      ({ userId } = await OchnoRoom.verify(context.token));
    } catch {
      throw new ServerError(401, 'Please sign in again');
    }

    const seat = this.seats.find((s) => s.id === userId);
    if (seat?.connected) throw new ServerError(409, "You're already at this table");
    if (this.game && !seat) throw new ServerError(403, 'This game has already started');
    if (!this.game && !seat && this.seats.length >= MAX_PLAYERS) {
      throw new ServerError(403, 'This table is full');
    }
    return { ...parsed.data, userId };
  }

  override onJoin(client: Client, _options: unknown, auth: AuthResult) {
    let seat = this.seats.find((s) => s.id === auth.userId);
    if (seat) {
      // Coming back to a seat (e.g. after leaving mid-game): take it back from the bot.
      Object.assign(seat, { sessionId: client.sessionId, connected: true, isBot: false });
    } else {
      seat = {
        id: auth.userId,
        name: auth.displayName,
        sessionId: client.sessionId,
        connected: true,
        isBot: false,
        botLevel: 'normal',
      };
      this.seats.push(seat);
    }
    this.hostId ??= seat.id;

    this.log('join', seat);
    const welcome: WelcomeMessage = { playerId: seat.id, code: this.roomId };
    client.send(ServerMessageType.welcome, welcome);
    this.broadcastLobby();
    if (this.game) this.sendState(client, seat.id, []);
  }

  override async onDrop(client: Client) {
    const seat = this.seatOf(client);
    if (seat) seat.connected = false;
    this.log('drop', seat);
    this.broadcastLobby();
    await this.allowReconnection(client, RECONNECT_SECONDS);
  }

  override onReconnect(client: Client) {
    const seat = this.seatOf(client);
    if (!seat) return;
    seat.connected = true;
    this.log('reconnect', seat);
    this.broadcastLobby();
    if (this.game) this.sendState(client, seat.id, []);
  }

  override onLeave(client: Client) {
    const seat = this.seatOf(client);
    if (!seat) return;
    this.log('leave', seat);
    seat.sessionId = null;
    seat.connected = false;

    if (!this.game) {
      this.seats.splice(this.seats.indexOf(seat), 1);
      if (this.hostId === seat.id) this.hostId = this.seats.find((s) => !s.isBot)?.id ?? null;
    } else {
      // Mid-game, a bot keeps the seat warm so the others can finish.
      seat.isBot = true;
      this.scheduleBots();
    }
    this.broadcastLobby();
  }

  override onDispose() {
    this.clearBotTimers();
  }

  // -------------------------------------------------------------------------
  // Messages
  // -------------------------------------------------------------------------

  private handleStart(client: Client, payload: unknown) {
    const seat = this.seatOf(client);
    if (!seat || seat.id !== this.hostId) return this.sendError(client, 'notHost');
    if (this.game) return this.sendError(client, 'alreadyStarted');
    const parsed = LobbyMessages.start.safeParse(payload);
    if (!parsed.success) return this.sendError(client, 'invalidMessage');
    const options: StartMessage = parsed.data;

    if (options.fillWithBots) {
      const taken = new Set(this.seats.map((s) => s.name));
      const names = BOT_NAMES.filter((n) => !taken.has(n));
      while (this.seats.length < MAX_PLAYERS) {
        const n = this.seats.length;
        this.seats.push({
          id: `bot:${n}`,
          name: names[n % names.length] ?? `Bot ${n}`,
          sessionId: null,
          connected: true,
          isBot: true,
          botLevel: options.botLevel,
        });
      }
    }
    if (this.seats.length < 2) return this.sendError(client, 'notEnoughPlayers');

    const { state, events } = createMatch({
      players: this.seats.map((s) => ({ id: s.id, name: s.name })),
      seed: Math.floor(this.random() * 2 ** 31),
      rules: options.rules,
    });
    this.game = state;
    this.broadcastLobby();
    this.publish(events);
  }

  private handleNextRound(client: Client) {
    if (!this.seatOf(client)) return;
    if (!this.game) return this.sendError(client, 'gameNotStarted');
    if (this.game.status !== 'roundOver') return; // someone else already dealt
    this.apply({ type: 'nextRound' }, client);
  }

  private handleMove(client: Client, type: string, payload: unknown) {
    const seat = this.seatOf(client);
    if (!seat) return;
    if (!this.game) return this.sendError(client, 'gameNotStarted');

    const parsed = parseClientMessage(type, payload, seat.id);
    if (!parsed.ok) return this.sendError(client, parsed.error);
    if (parsed.stateVersion !== null && parsed.stateVersion !== this.game.version) {
      // The player acted on an old table: resync them instead of applying the move.
      this.sendError(client, 'staleState');
      this.sendState(client, seat.id, []);
      return;
    }
    this.apply(parsed.action, client);
  }

  // -------------------------------------------------------------------------
  // Game
  // -------------------------------------------------------------------------

  private apply(action: Action, client?: Client): boolean {
    if (!this.game) return false;
    const result = applyAction(this.game, action);
    if (!result.ok) {
      if (client) this.sendError(client, result.error);
      return false;
    }
    this.game = result.state;
    this.publish(result.events);
    return true;
  }

  /** Sends every connected player their own view, then lets bots react. */
  private publish(events: GameEvent[]) {
    for (const seat of this.seats) {
      const client = seat.sessionId ? this.clients.getById(seat.sessionId) : undefined;
      if (client) this.sendState(client, seat.id, events);
    }
    this.scheduleBots();
  }

  private sendState(client: Client, playerId: string, events: GameEvent[]) {
    if (!this.game) return;
    const message: StateMessage = {
      view: viewFor(this.game, playerId),
      events: eventsFor(events, playerId),
    };
    client.send(ServerMessageType.state, message);
  }

  private scheduleBots() {
    this.turnTimer?.clear();
    this.turnTimer = null;
    const game = this.game;
    if (!game || game.status !== 'playing') {
      this.clearBotTimers();
      return;
    }

    const turnSeat = this.seats[game.round.turn];
    if (turnSeat?.isBot) {
      const [min, max] = BOT_TURN_DELAY;
      const delay = (min + this.random() * (max - min)) * OchnoRoom.botSpeed;
      this.turnTimer = this.clock.setTimeout(() => this.botAct(turnSeat), delay);
    }

    const vulnerable = game.round.ochnoVulnerable;
    if (vulnerable !== this.watchedVulnerable) {
      this.watchedVulnerable = vulnerable;
      if (vulnerable) {
        for (const bot of this.seats.filter((s) => s.isBot && s.id !== vulnerable)) {
          const delay =
            BOT_CATCH_DELAY[bot.botLevel] * (0.8 + this.random() * 0.4) * OchnoRoom.botSpeed;
          this.catchTimers.push(this.clock.setTimeout(() => this.botCatch(bot), delay));
        }
      }
    }
  }

  private botAct(seat: Seat) {
    this.turnTimer = null;
    if (!this.game || !seat.isBot) return;
    const action = chooseBotAction(viewFor(this.game, seat.id), seat.botLevel, this.random);
    if (action) this.apply(action);
  }

  private botCatch(seat: Seat) {
    if (!this.game || !seat.isBot || !this.game.round.ochnoVulnerable) return;
    const action = chooseBotAction(viewFor(this.game, seat.id), seat.botLevel, this.random);
    if (action?.type === 'catchOchno') this.apply(action);
  }

  private clearBotTimers() {
    this.turnTimer?.clear();
    this.turnTimer = null;
    for (const t of this.catchTimers) t.clear();
    this.catchTimers = [];
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private log(event: string, seat: Seat | undefined) {
    logger.info(`[${this.roomId}] ${event} ${seat ? `${seat.name} (${seat.sessionId})` : '?'}`);
  }

  private seatOf(client: Client): Seat | undefined {
    return this.seats.find((s) => s.sessionId === client.sessionId);
  }

  lobbyState(): LobbyState {
    return {
      code: this.roomId,
      status: this.game ? 'playing' : 'lobby',
      hostId: this.hostId ?? '',
      maxPlayers: MAX_PLAYERS,
      seats: this.seats.map((s) => ({
        id: s.id,
        name: s.name,
        isHost: s.id === this.hostId,
        isBot: s.isBot,
        connected: s.connected,
      })),
    };
  }

  private broadcastLobby() {
    this.broadcast(ServerMessageType.lobby, this.lobbyState());
  }

  private sendError(client: Client, code: ErrorCode) {
    client.send(ServerMessageType.error, errorMessage(code));
  }
}

/** A fresh 6-character code not used by any open room. */
async function uniqueRoomCode(): Promise<string> {
  for (;;) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    const existing = await matchMaker.query({ roomId: code });
    if (existing.length === 0) return code;
  }
}
