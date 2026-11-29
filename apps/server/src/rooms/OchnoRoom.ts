import {
  applyAction,
  chooseBotAction,
  createMatch,
  createRandom,
  currentPlayerId,
  eventsFor,
  timeoutAction,
  viewFor,
  type Action,
  type BotLevel,
  type GameEvent,
  type GameState,
} from '@ochno/engine';
import {
  DEAL_PAUSE_MS,
  EMOTE_COOLDOWN_MS,
  errorMessage,
  JOIN_BLOCKED,
  JoinOptions,
  LobbyMessages,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  QUICK_FILL_SECONDS,
  QUICK_ROOM_NAME,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ServerMessageType,
  TableSize,
  TIMEOUTS_BEFORE_TAKEOVER,
  TURN_SECONDS,
  parseClientMessage,
  type AwayReason,
  type EmoteMessage,
  type ErrorCode,
  type LobbyState,
  type StartMessage,
  type StateMessage,
  type TableMode,
  type TurnClock,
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
  type RoomException,
  type RoomMethodName,
} from 'colyseus';

import { authConfigFromEnv, createVerifier, type Verifier } from '../auth';
import { reportError } from '../monitoring';
import { getStore, type MatchRecord } from '../store';

/** Seconds a dropped player's seat is held for them to reconnect with the same session. */
export const RECONNECT_SECONDS = 60;
/** Bot "thinking" time before a turn, in ms. */
const BOT_TURN_DELAY: [number, number] = [700, 1300];
/** How long each bot level takes to notice a missed "Ochno!", in ms. */
const BOT_CATCH_DELAY: Record<BotLevel, number> = { easy: 2600, normal: 1700, hard: 1100 };
/** Bots are the people in the app's profile pictures: name and picture index. */
const BOTS: readonly [string, number][] = [
  ['Karim', 0],
  ['Omar', 1],
  ['Layla', 2],
  ['Sara', 3],
  ['Yusuf', 4],
  ['Adam', 5],
  ['Mina', 6],
  ['Nour', 7],
];
/** Messages one client may send per second before it's disconnected. */
export const MAX_MESSAGES_PER_SECOND = 20;
const QUICK_RULES: StartMessage['rules'] = { stackDraws: false, drawUntilPlayable: false };

/** Development only: a lower winning score, to reach the end of a match quickly. */
const DEV_TARGET_SCORE =
  process.env.NODE_ENV !== 'production' && process.env.DEV_TARGET_SCORE
    ? Number(process.env.DEV_TARGET_SCORE)
    : null;

export type Seat = {
  /** Player id: the account id for people, `bot:<n>` for bots. */
  id: string;
  name: string;
  /** Profile picture index, null when the app didn't send one. */
  avatar: number | null;
  /** Current Colyseus session, null when not connected. */
  sessionId: string | null;
  connected: boolean;
  /** A real bot. */
  bot: boolean;
  /** A person whose seat a bot is playing for, and why. */
  away: AwayReason | null;
  botLevel: BotLevel;
};

type AuthResult = JoinOptions & { userId: string };

/** True when the server plays this seat: bots, and people a bot is standing in for. */
const botPlays = (seat: Seat) => seat.bot || seat.away !== null;

/**
 * One Ochno table. Private tables are joined by their 6-character code (the room id) and
 * started by the host; quick-match tables are public and start on their own, with bots
 * filling the seats nobody took.
 *
 * The server runs the shared engine. Every client only ever receives its own PlayerView
 * and redacted events; the full state never leaves here.
 */
export class OchnoRoom extends Room {
  /** Swappable in tests. */
  static verify: Verifier = createVerifier(authConfigFromEnv());
  /** Multiplies bot delays; tests set it near 0. */
  static botSpeed = 1;
  /** Turn length in ms; tests shorten it. */
  static turnMs = TURN_SECONDS * 1000;
  /** How long a quick-match table waits for people, in ms; tests shorten it. */
  static quickFillMs = QUICK_FILL_SECONDS * 1000;
  static reconnectSeconds = RECONNECT_SECONDS;

  override maxClients = MAX_PLAYERS;
  /** A player taps a few times a second at most; a flood is a broken or hostile client. */
  override maxMessagesPerSecond = MAX_MESSAGES_PER_SECOND;

  mode: TableMode = 'private';
  readonly seats: Seat[] = [];
  hostId: string | null = null;
  game: GameState | null = null;

  private rules: StartMessage['rules'] = QUICK_RULES;
  private random = createRandom(Date.now() | 0);

  /** The pending bot move. */
  private botTimer: Delayed | null = null;
  /** The running turn clock of a person. */
  private turnTimer: Delayed | null = null;
  private turnDeadline: number | null = null;
  private turnOwner: string | null = null;
  /** Timeouts in a row, per person. */
  private timeouts = new Map<string, number>();

  private watchedVulnerable: string | null = null;
  private catchTimers: Delayed[] = [];

  private fillTimer: Delayed | null = null;
  private fillAt: number | null = null;
  private starting = false;
  /** When each player last reacted, for rate limiting. */
  private lastEmoteAt = new Map<string, number>();
  private rematchVotes = new Set<string>();
  /** This match so far, for the stats: when it began and each player's round wins and catches. */
  private matchStartedAt = new Date();
  private tally = new Map<string, { roundsWon: number; catches: number }>();

  override async onCreate(options?: unknown) {
    this.mode = this.roomName === QUICK_ROOM_NAME ? 'quick' : 'private';
    // The creator picks the table size; quick match only joins tables of the size you asked for.
    const size = TableSize.safeParse((options as { players?: unknown } | undefined)?.players);
    this.maxClients = size.success ? size.data : MAX_PLAYERS;
    this.roomId = await uniqueRoomCode();
    if (this.mode === 'private') await this.setPrivate(true);

    this.onMessage('start', (client, payload) => this.handleStart(client, payload));
    this.onMessage('nextRound', (client) => this.handleNextRound(client));
    this.onMessage('rematch', (client) => this.handleRematch(client));
    this.onMessage('resume', (client) => this.handleResume(client));
    this.onMessage('emote', (client, payload) => this.handleEmote(client, payload));
    for (const type of ['play', 'draw', 'pass', 'callOchno', 'catchOchno']) {
      this.onMessage(type, (client, payload) => this.handleMove(client, type, payload));
    }
  }

  override async onAuth(
    _client: Client,
    options: unknown,
    context: AuthContext,
  ): Promise<AuthResult> {
    // Check the version before the shape: a newer app may send options we don't know.
    const version = (options as { protocolVersion?: unknown } | undefined)?.protocolVersion;
    if (version !== PROTOCOL_VERSION) {
      throw new ServerError(426, 'Please update Ochno to play online');
    }
    const parsed = JoinOptions.safeParse(options);
    if (!parsed.success) throw new ServerError(400, 'Invalid join options');

    let userId: string;
    try {
      ({ userId } = await OchnoRoom.verify(context.token));
    } catch {
      throw new ServerError(401, 'Please sign in again');
    }

    const seat = this.seats.find((s) => s.id === userId);
    if (seat?.connected) throw new ServerError(409, "You're already at this table");
    if (this.game && !seat) throw new ServerError(403, 'This game has already started');
    if (!this.game && !seat && this.seats.length >= this.maxClients) {
      throw new ServerError(403, 'This table is full');
    }
    // Nobody sits down with someone they blocked, or who blocked them.
    if (!seat) {
      const people = this.seats.filter((s) => !s.bot).map((s) => s.id);
      if (await this.safely('block check', (store) => store.blockedWith(userId, people))) {
        throw new ServerError(JOIN_BLOCKED, "You can't join this table");
      }
    }
    return { ...parsed.data, userId };
  }

  override onJoin(client: Client, _options: unknown, auth: AuthResult) {
    let seat = this.seats.find((s) => s.id === auth.userId);
    if (seat) {
      // Coming back to a seat (e.g. after the app restarted): take it back from the bot.
      Object.assign(seat, { sessionId: client.sessionId, connected: true, away: null });
      if (auth.avatar !== undefined) seat.avatar = auth.avatar;
      this.timeouts.delete(seat.id);
    } else {
      seat = {
        id: auth.userId,
        name: auth.displayName,
        avatar: auth.avatar ?? null,
        sessionId: client.sessionId,
        connected: true,
        bot: false,
        away: null,
        botLevel: 'normal',
      };
      this.seats.push(seat);
    }
    if (this.mode === 'private') this.hostId ??= seat.id;

    this.log('join', seat);
    const profile = { displayName: auth.displayName, avatar: auth.avatar };
    void this.safely('profile', (store) => store.saveProfile(auth.userId, profile));
    this.sendWelcome(client, seat);
    this.broadcastLobby();
    if (this.game) this.publish([]);
    else if (this.mode === 'quick') this.quickJoined();
  }

  override async onDrop(client: Client) {
    const seat = this.seatOf(client);
    if (seat) seat.connected = false;
    this.log('drop', seat);
    this.broadcastLobby();
    try {
      await this.allowReconnection(client, OchnoRoom.reconnectSeconds);
    } catch {
      // Expired: Colyseus calls onLeave next.
    }
  }

  override onReconnect(client: Client) {
    const seat = this.seatOf(client);
    if (!seat) return;
    seat.connected = true;
    // A bot covered while they were offline; an idle player still has to tap "I'm back".
    if (seat.away === 'offline') seat.away = null;
    this.log('reconnect', seat);
    this.sendWelcome(client, seat);
    this.broadcastLobby();
    if (this.game) this.publish([]);
  }

  override onLeave(client: Client) {
    const seat = this.seatOf(client);
    if (!seat) return;
    this.log('leave', seat);
    seat.sessionId = null;
    seat.connected = false;
    this.rematchVotes.delete(seat.id);

    if (!this.game) {
      this.seats.splice(this.seats.indexOf(seat), 1);
      if (this.hostId === seat.id) this.hostId = this.seats.find((s) => !s.bot)?.id ?? null;
    } else {
      // Mid-game, a bot keeps the seat warm so the others can finish.
      seat.away = 'left';
      this.scheduleTurn(false);
      this.maybeRematch();
    }
    this.broadcastLobby();
  }

  /**
   * A bug in a handler or timer: report it and keep the table going. (Without this, an
   * error in a timer would stop the whole server.)
   */
  override onUncaughtException(error: RoomException, methodName: RoomMethodName) {
    const cause = error.cause ?? error;
    // Refusing a join (wrong version, full, blocked) is expected, not a bug.
    if (cause instanceof ServerError) return;
    reportError(cause, `room.${methodName}`, { room: this.roomId, mode: this.mode });
  }

  override onDispose() {
    this.clearTimers();
    this.fillTimer?.clear();
  }

  // -------------------------------------------------------------------------
  // Lobby
  // -------------------------------------------------------------------------

  private handleStart(client: Client, payload: unknown) {
    const seat = this.seatOf(client);
    if (this.mode === 'quick') return this.sendError(client, 'notQuickMatch');
    if (!seat || seat.id !== this.hostId) return this.sendError(client, 'notHost');
    if (this.game) return this.sendError(client, 'alreadyStarted');
    const parsed = LobbyMessages.start.safeParse(payload);
    if (!parsed.success) return this.sendError(client, 'invalidMessage');
    const options: StartMessage = parsed.data;

    if (options.fillWithBots) this.fillWithBots(options.botLevel);
    if (this.seats.length < 2) return this.sendError(client, 'notEnoughPlayers');
    this.rules = options.rules;
    this.startMatch();
  }

  /** Quick match: start when the table is full, or once the wait runs out. */
  private quickJoined() {
    if (this.seats.length >= this.maxClients) {
      void this.startQuick();
    } else if (!this.fillTimer) {
      this.fillAt = Date.now() + OchnoRoom.quickFillMs;
      this.fillTimer = this.clock.setTimeout(() => void this.startQuick(), OchnoRoom.quickFillMs);
      this.broadcastLobby();
    }
  }

  private async startQuick() {
    this.fillTimer?.clear();
    this.fillTimer = null;
    this.fillAt = null;
    if (this.game || this.starting || this.seats.length === 0) return;
    this.starting = true;
    // Stop matchmaking from sending anyone else here; returning players still get in by code.
    await this.setPrivate(true);
    this.fillWithBots('normal');
    this.startMatch();
  }

  private fillWithBots(level: BotLevel) {
    // Bots avoid the names and pictures already at the table.
    const takenNames = new Set(this.seats.map((s) => s.name));
    const takenPictures = new Set(this.seats.map((s) => s.avatar));
    const free = BOTS.filter(([name, pic]) => !takenNames.has(name) && !takenPictures.has(pic));
    // Start at a random free bot so tables don't always get the same faces; fall back to bots
    // whose picture is taken, then to numbered ones.
    const start = Math.floor(this.random() * Math.max(1, free.length));
    const order = [
      ...free.slice(start),
      ...free.slice(0, start),
      ...BOTS.filter(([name]) => !takenNames.has(name) && !free.some(([f]) => f === name)),
    ];
    let next = 0;
    while (this.seats.length < this.maxClients) {
      const n = this.seats.length;
      const [name, avatar] = order[next++] ?? [`Bot ${n}`, n % BOTS.length];
      this.seats.push({
        id: `bot:${n}`,
        name,
        avatar,
        sessionId: null,
        connected: true,
        bot: true,
        away: null,
        botLevel: level,
      });
    }
  }

  private startMatch() {
    const { state, events } = createMatch({
      players: this.seats.map((s) => ({ id: s.id, name: s.name })),
      seed: Math.floor(this.random() * 2 ** 31),
      rules: DEV_TARGET_SCORE ? { ...this.rules, targetScore: DEV_TARGET_SCORE } : this.rules,
    });
    this.game = state;
    this.matchStartedAt = new Date();
    this.tally.clear();
    this.rematchVotes.clear();
    this.timeouts.clear();
    this.watchedVulnerable = null;
    this.log('start', undefined);
    this.broadcastLobby();
    this.publish(events);
  }

  private handleNextRound(client: Client) {
    if (!this.seatOf(client)) return;
    if (!this.game) return this.sendError(client, 'gameNotStarted');
    if (this.game.status !== 'roundOver') return; // someone else already dealt
    this.apply({ type: 'nextRound' }, client);
  }

  private handleRematch(client: Client) {
    const seat = this.seatOf(client);
    if (!seat || this.game?.status !== 'matchOver') return;
    // Asking for a rematch means you're back at the table.
    if (seat.away !== null) this.takeBack(seat);
    this.rematchVotes.add(seat.id);
    this.broadcastLobby();
    this.maybeRematch();
  }

  /** A new match once every person still playing has asked for one. */
  private maybeRematch() {
    if (this.game?.status !== 'matchOver' || this.rematchVotes.size === 0) return;
    const playing = this.seats.filter((s) => !s.bot && s.connected && s.away === null);
    if (playing.every((s) => this.rematchVotes.has(s.id))) this.startMatch();
  }

  private handleEmote(client: Client, payload: unknown) {
    const seat = this.seatOf(client);
    const parsed = LobbyMessages.emote.safeParse(payload);
    if (!seat || !parsed.success) return;
    const now = Date.now();
    // Too fast: dropped quietly; the app also greys the button out.
    if (now - (this.lastEmoteAt.get(seat.id) ?? 0) < EMOTE_COOLDOWN_MS) return;
    this.lastEmoteAt.set(seat.id, now);
    const message: EmoteMessage = { playerId: seat.id, emote: parsed.data.emote };
    this.broadcast(ServerMessageType.emote, message);
  }

  private handleResume(client: Client) {
    const seat = this.seatOf(client);
    if (!seat || seat.away === null) return;
    this.takeBack(seat);
  }

  // -------------------------------------------------------------------------
  // Game
  // -------------------------------------------------------------------------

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
    // Playing a move yourself means you're back.
    if (seat.away !== null) this.takeBack(seat);
    if (this.apply(parsed.action, client)) this.timeouts.delete(seat.id);
  }

  private apply(action: Action, client?: Client): boolean {
    if (!this.game) return false;
    const result = applyAction(this.game, action);
    if (!result.ok) {
      if (client) this.sendError(client, result.error);
      return false;
    }
    this.game = result.state;
    this.count(result.events);
    this.publish(result.events);
    return true;
  }

  /** Keeps score of round wins and catches, and records the match when it's won. */
  private count(events: GameEvent[]) {
    const bump = (id: string, key: 'roundsWon' | 'catches') => {
      const t = this.tally.get(id) ?? { roundsWon: 0, catches: 0 };
      t[key]++;
      this.tally.set(id, t);
    };
    for (const e of events) {
      if (e.type === 'roundWon') bump(e.playerId, 'roundsWon');
      if (e.type === 'ochnoCaught') bump(e.playerId, 'catches');
      if (e.type === 'matchWon') void this.recordMatch();
    }
  }

  private async recordMatch() {
    const game = this.game;
    if (!game) return;
    const score = (id: string) => game.scores[id] ?? 0;
    const record: MatchRecord = {
      tableCode: this.roomId,
      mode: this.mode,
      rounds: game.round.number,
      startedAt: this.matchStartedAt,
      players: game.players.map((p, seat) => ({
        seat,
        playerId: this.seats[seat]?.bot ? null : p.id,
        name: p.name,
        score: score(p.id),
        // Ties share a place.
        placement: 1 + game.players.filter((o) => score(o.id) > score(p.id)).length,
        won: p.id === game.matchWinner,
        roundsWon: this.tally.get(p.id)?.roundsWon ?? 0,
        catches: this.tally.get(p.id)?.catches ?? 0,
      })),
    };
    await this.safely('record match', (store) => store.recordMatch(record));
  }

  /** Runs a store call; a database hiccup is logged and never breaks the table. */
  private async safely<T>(
    what: string,
    run: (store: Awaited<ReturnType<typeof getStore>>) => Promise<T>,
  ): Promise<T | undefined> {
    try {
      return await run(await getStore());
    } catch (error) {
      reportError(error, what, { room: this.roomId });
      return undefined;
    }
  }

  /** Starts the turn clock or the bot, then sends every connected player their own view. */
  private publish(events: GameEvent[]) {
    const newTurn = events.some((e) => e.type === 'turnStarted' || e.type === 'roundStarted');
    const dealt = events.some((e) => e.type === 'roundStarted');
    this.scheduleTurn(newTurn, dealt);
    for (const seat of this.seats) {
      const client = seat.sessionId ? this.clients.getById(seat.sessionId) : undefined;
      if (client) this.sendState(client, seat.id, events);
    }
  }

  private sendState(client: Client, playerId: string, events: GameEvent[]) {
    if (!this.game) return;
    const message: StateMessage = {
      view: viewFor(this.game, playerId),
      events: eventsFor(events, playerId),
      clock: this.turnClock(),
    };
    client.send(ServerMessageType.state, message);
  }

  private turnClock(): TurnClock | null {
    if (this.turnDeadline === null || this.turnOwner === null) return null;
    return {
      playerId: this.turnOwner,
      msLeft: Math.max(0, this.turnDeadline - Date.now()),
      totalMs: OchnoRoom.turnMs,
    };
  }

  /**
   * Whoever's turn it is: a bot gets a short think, a person gets the turn clock.
   * The clock restarts on a new turn, and keeps running when the same turn goes on
   * (e.g. after drawing a playable card).
   */
  private scheduleTurn(newTurn: boolean, dealt = false) {
    this.botTimer?.clear();
    this.botTimer = null;
    const game = this.game;
    if (!game || game.status !== 'playing') {
      this.stopClock();
      this.clearCatchTimers();
      return;
    }

    const seat = this.seats[game.round.turn]!;
    if (botPlays(seat)) {
      this.stopClock();
      const [min, max] = BOT_TURN_DELAY;
      const think = min + this.random() * (max - min) + (dealt ? DEAL_PAUSE_MS : 0);
      this.botTimer = this.clock.setTimeout(() => this.botAct(seat), think * OchnoRoom.botSpeed);
    } else if (newTurn || this.turnOwner !== seat.id || this.turnDeadline === null) {
      this.stopClock();
      this.turnOwner = seat.id;
      this.turnDeadline = Date.now() + OchnoRoom.turnMs;
      this.turnTimer = this.clock.setTimeout(() => this.turnTimedOut(seat), OchnoRoom.turnMs);
    }

    this.watchOchno(game);
  }

  /** Out of time: draw (and pass) for them. Offline or idle too often, a bot takes over. */
  private turnTimedOut(seat: Seat) {
    this.turnTimer = null;
    this.turnDeadline = null;
    const game = this.game;
    if (!game || game.status !== 'playing' || currentPlayerId(game) !== seat.id) return;
    if (botPlays(seat)) return;

    if (!seat.connected) {
      this.log('timeout (offline)', seat);
      this.handOver(seat, 'offline');
      return;
    }

    const count = (this.timeouts.get(seat.id) ?? 0) + 1;
    this.timeouts.set(seat.id, count);
    this.log(`timeout ${count}`, seat);

    // Draw, and if that left them holding a playable card, pass it.
    for (let i = 0; i < 2 && this.game?.status === 'playing'; i++) {
      if (currentPlayerId(this.game) !== seat.id) break;
      if (!this.apply(timeoutAction(this.game))) break;
    }
    if (count >= TIMEOUTS_BEFORE_TAKEOVER) this.handOver(seat, 'idle');
  }

  /** A bot plays for this person from now on. */
  private handOver(seat: Seat, reason: AwayReason) {
    seat.away = reason;
    this.broadcastLobby();
    this.scheduleTurn(false);
    this.maybeRematch();
  }

  /** The person plays their seat again. */
  private takeBack(seat: Seat) {
    seat.away = null;
    this.timeouts.delete(seat.id);
    this.log('back', seat);
    this.broadcastLobby();
    if (this.game) this.publish([]);
  }

  private watchOchno(game: GameState) {
    const vulnerable = game.round.ochnoVulnerable;
    if (vulnerable === this.watchedVulnerable) return;
    this.watchedVulnerable = vulnerable;
    if (!vulnerable) return;
    for (const bot of this.seats.filter((s) => botPlays(s) && s.id !== vulnerable)) {
      const delay =
        BOT_CATCH_DELAY[bot.botLevel] * (0.8 + this.random() * 0.4) * OchnoRoom.botSpeed;
      this.catchTimers.push(this.clock.setTimeout(() => this.botCatch(bot), delay));
    }
  }

  private botAct(seat: Seat) {
    this.botTimer = null;
    if (!this.game || !botPlays(seat)) return;
    const action = chooseBotAction(viewFor(this.game, seat.id), seat.botLevel, this.random);
    if (action) this.apply(action);
  }

  private botCatch(seat: Seat) {
    if (!this.game || !botPlays(seat) || !this.game.round.ochnoVulnerable) return;
    const action = chooseBotAction(viewFor(this.game, seat.id), seat.botLevel, this.random);
    if (action?.type === 'catchOchno') this.apply(action);
  }

  private stopClock() {
    this.turnTimer?.clear();
    this.turnTimer = null;
    this.turnDeadline = null;
    this.turnOwner = null;
  }

  private clearCatchTimers() {
    for (const t of this.catchTimers) t.clear();
    this.catchTimers = [];
  }

  private clearTimers() {
    this.botTimer?.clear();
    this.botTimer = null;
    this.stopClock();
    this.clearCatchTimers();
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private log(event: string, seat: Seat | undefined) {
    logger.info(`[${this.roomId}] ${event}${seat ? ` ${seat.name} (${seat.sessionId})` : ''}`);
  }

  private seatOf(client: Client): Seat | undefined {
    return this.seats.find((s) => s.sessionId === client.sessionId);
  }

  lobbyState(): LobbyState {
    return {
      code: this.roomId,
      mode: this.mode,
      status: this.game ? 'playing' : 'lobby',
      hostId: this.hostId ?? '',
      maxPlayers: this.maxClients,
      seats: this.seats.map((s) => ({
        id: s.id,
        name: s.name,
        avatar: s.avatar,
        isHost: s.id === this.hostId,
        isBot: s.bot,
        away: s.away,
        connected: s.connected,
      })),
      fillInMs: this.fillAt === null ? null : Math.max(0, this.fillAt - Date.now()),
      rematchVotes: [...this.rematchVotes],
    };
  }

  private sendWelcome(client: Client, seat: Seat) {
    const welcome: WelcomeMessage = { playerId: seat.id, code: this.roomId };
    client.send(ServerMessageType.welcome, welcome);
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
