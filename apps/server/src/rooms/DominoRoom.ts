import {
  applyAction,
  chooseBotAction,
  createMatch,
  currentPlayerId,
  DEFAULT_DOMINO_RULES,
  duty,
  eventsFor,
  placementOf,
  timeoutAction,
  viewFor,
  type DominoAction,
  type DominoEvent,
  type DominoRules,
  type DominoState,
} from '@ochno/dominoes';
import { createRandom, type BotLevel } from '@ochno/engine';
import {
  DOMINO_ROUND_SECONDS,
  DOMINO_TURN_SECONDS,
  DominoLobbyMessages,
  DOMINOES_QUICK_ROOM_NAME,
  dominoRulesOf,
  DominoTableId,
  EMOTE_COOLDOWN_MS,
  errorMessage,
  JOIN_BLOCKED,
  JoinOptions,
  MAX_PLAYERS,
  parseDominoMessage,
  PROTOCOL_VERSION,
  QUICK_FILL_SECONDS,
  ServerMessageType,
  TIMEOUTS_BEFORE_TAKEOVER,
  type AwayReason,
  type ChatHistoryMessage,
  type DominoStateMessage,
  type EmoteMessage,
  type ErrorCode,
  type LobbyState,
  type TableMode,
  type TurnClock,
  type Visibility,
  type WelcomeMessage,
} from '@ochno/protocol';
import {
  logger,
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
import { MAX_MESSAGES_PER_SECOND, RECONNECT_SECONDS } from './OchnoRoom';
import {
  botPlays,
  deliverChat,
  dropLeavers,
  fillWithBots,
  seatInfo,
  TableChat,
  tableListing,
  tableName,
  tableSettings,
  uniqueRoomCode,
  type Seat,
} from './table';

/** Bot "thinking" time before playing a tile, in ms: long enough for the last one to land. */
const BOT_PLAY_DELAY: [number, number] = [1100, 1800];
/** Between a bot's draws, and before it passes. */
const BOT_DRAW_DELAY: [number, number] = [550, 750];
/** Extra time after a deal, so everyone sees the tiles go round. */
const DEAL_PAUSE_MS = 1900;

type AuthResult = JoinOptions & { userId: string; photoUrl: string | null };

/**
 * One domino table. Works like a Ludo table (LudoRoom), with two differences: hands and the
 * pile are hidden, so every player gets their own view; and a match to points has rounds.
 *
 * Every tile played, drawn or passed is its own action with its own turn clock.
 *
 * Leaving a started match is a forfeit: the player's tiles leave the game, they are skipped
 * from then on and place last; nobody plays for them.
 */
export class DominoRoom extends Room {
  /** Swappable in tests. */
  static verify: Verifier = createVerifier(authConfigFromEnv());
  /** Multiplies bot delays; tests set it near 0. */
  static botSpeed = 1;
  /** Time for each move, in ms; tests shorten it. */
  static turnMs = DOMINO_TURN_SECONDS * 1000;
  /** How long a quick-match table waits for people, in ms; tests shorten it. */
  static quickFillMs = QUICK_FILL_SECONDS * 1000;
  /** How long a round's result stays, in ms; tests shorten it. */
  static roundMs = DOMINO_ROUND_SECONDS * 1000;
  static reconnectSeconds = RECONNECT_SECONDS;

  override maxClients = MAX_PLAYERS;
  override maxMessagesPerSecond = MAX_MESSAGES_PER_SECOND;

  mode: TableMode = 'private';
  visibility: Visibility = 'private';
  /** Chosen when the table was made. */
  rules: DominoRules = DEFAULT_DOMINO_RULES;
  /** The host's name for the table, if they gave one. */
  private customName: string | null = null;
  readonly seats: Seat[] = [];
  hostId: string | null = null;
  game: DominoState | null = null;
  private readonly chat = new TableChat();
  /** This match is in the stats already (so it isn't recorded twice). */
  private recorded = false;
  private closing = false;

  private random = createRandom(Date.now() | 0);

  private botTimer: Delayed | null = null;
  private turnTimer: Delayed | null = null;
  private turnDeadline: number | null = null;
  private turnOwner: string | null = null;
  private roundTimer: Delayed | null = null;
  private nextRoundAt: number | null = null;
  /** Turns in a row each person let the clock run out on. */
  private timeouts = new Map<string, number>();
  /** The person whose current turn already counted as a timeout. */
  private timedOutTurn: string | null = null;

  private fillTimer: Delayed | null = null;
  private fillAt: number | null = null;
  private starting = false;
  private lastEmoteAt = new Map<string, number>();
  private rematchVotes = new Set<string>();
  private matchStartedAt = new Date();

  override async onCreate(options?: unknown) {
    this.mode = this.roomName === DOMINOES_QUICK_ROOM_NAME ? 'quick' : 'private';
    const settings = tableSettings(options, this.mode);
    this.maxClients = settings.size ?? MAX_PLAYERS;
    this.visibility = settings.visibility;
    this.customName = settings.customName;
    const table = DominoTableId.safeParse(
      (options as { dominoTable?: unknown } | undefined)?.dominoTable,
    );
    if (table.success) this.rules = dominoRulesOf(table.data);
    this.roomId = await uniqueRoomCode();
    if (this.mode === 'private') await this.setPrivate(true);

    this.onMessage('start', (client, payload) => this.handleStart(client, payload));
    this.onMessage('rematch', (client) => this.handleRematch(client));
    this.onMessage('resume', (client) => this.handleResume(client));
    this.onMessage('emote', (client, payload) => this.handleEmote(client, payload));
    this.onMessage('chat', (client, payload) => this.handleChat(client, payload));
    for (const type of ['play', 'draw', 'pass', 'nextRound']) {
      this.onMessage(type, (client, payload) => this.handleMove(client, type, payload));
    }
  }

  override async onAuth(
    _client: Client,
    options: unknown,
    context: AuthContext,
  ): Promise<AuthResult> {
    const version = (options as { protocolVersion?: unknown } | undefined)?.protocolVersion;
    if (version !== PROTOCOL_VERSION) {
      throw new ServerError(426, 'Please update Ochno to play online');
    }
    const parsed = JoinOptions.safeParse(options);
    if (!parsed.success) throw new ServerError(400, 'Invalid join options');

    let userId: string;
    try {
      ({ userId } = await DominoRoom.verify(context.token));
    } catch {
      throw new ServerError(401, 'Please sign in again');
    }

    const seat = this.seats.find((s) => s.id === userId);
    if (seat?.left) throw new ServerError(403, 'You left this game');
    if (seat?.connected) throw new ServerError(409, "You're already at this table");
    if (this.game && !seat) throw new ServerError(403, 'This game has already started');
    if (!this.game && !seat && this.seats.length >= this.maxClients) {
      throw new ServerError(403, 'This table is full');
    }
    if (!seat) {
      const people = this.seats.filter((s) => !s.bot).map((s) => s.id);
      if (await this.safely('block check', (store) => store.blockedWith(userId, people))) {
        throw new ServerError(JOIN_BLOCKED, "You can't join this table");
      }
    }
    // The photo comes from the saved profile, so nobody can show someone else's.
    const profile = await this.safely('profile', (store) => store.getProfile(userId));
    return { ...parsed.data, userId, photoUrl: profile?.photoUrl ?? null };
  }

  override onJoin(client: Client, _options: unknown, auth: AuthResult) {
    let seat = this.seats.find((s) => s.id === auth.userId);
    if (seat) {
      // Coming back to a seat (e.g. after the app restarted): take it back from the bot.
      Object.assign(seat, {
        sessionId: client.sessionId,
        connected: true,
        away: null,
        photoUrl: auth.photoUrl,
      });
      if (auth.avatar !== undefined) seat.avatar = auth.avatar;
      this.timeouts.delete(seat.id);
    } else {
      seat = {
        id: auth.userId,
        name: auth.displayName,
        avatar: auth.avatar ?? null,
        photoUrl: auth.photoUrl,
        sessionId: client.sessionId,
        connected: true,
        bot: false,
        away: null,
        left: false,
        botLevel: 'normal',
      };
      this.seats.push(seat);
    }
    if (this.mode === 'private') this.hostId ??= seat.id;

    this.log('join', seat);
    const profile = { displayName: auth.displayName, avatar: auth.avatar };
    void this.safely('profile', (store) => store.saveProfile(auth.userId, profile));
    this.sendWelcome(client, seat);
    void this.sendChatHistory(client, seat.id);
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
      await this.allowReconnection(client, DominoRoom.reconnectSeconds);
    } catch {
      // Expired: Colyseus calls onLeave next.
    }
  }

  override onReconnect(client: Client) {
    const seat = this.seatOf(client);
    if (!seat) return;
    seat.connected = true;
    if (seat.away === 'offline') seat.away = null;
    this.log('reconnect', seat);
    this.sendWelcome(client, seat);
    void this.sendChatHistory(client, seat.id);
    this.broadcastLobby();
    if (this.game) this.publish([]);
  }

  /** Leaving on purpose, or not coming back in time after a drop. */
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
    } else if (!this.closing) {
      this.leaveMatch(seat);
    }
    this.broadcastLobby();
  }

  /** The table is closing (e.g. the server restarts): being sent away isn't a forfeit. */
  override disconnect(closeCode?: number) {
    this.closing = true;
    return super.disconnect(closeCode);
  }

  /**
   * Leaving a started match is a forfeit: the player is out, nobody plays their seat, and
   * the match is recorded with them last. If only bots are left playing, the match is
   * recorded right away (the room closes once the last person is gone).
   */
  private leaveMatch(seat: Seat) {
    seat.left = true;
    seat.away = null;
    if (this.matchGoingOn()) {
      this.apply({ type: 'forfeit', playerId: seat.id });
      const peoplePlaying = this.seats.some((s) => !s.bot && !s.left);
      if (this.matchGoingOn() && !peoplePlaying) void this.recordMatch();
    }
    this.maybeRematch();
  }

  private matchGoingOn(): boolean {
    return this.game !== null && this.game.status !== 'over';
  }

  override onUncaughtException(error: RoomException, methodName: RoomMethodName) {
    const cause = error.cause ?? error;
    if (cause instanceof ServerError) return;
    reportError(cause, `dominoes.${methodName}`, { room: this.roomId, mode: this.mode });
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
    const parsed = DominoLobbyMessages.start.safeParse(payload);
    if (!parsed.success) return this.sendError(client, 'invalidMessage');

    if (parsed.data.fillWithBots) this.fillWithBots(parsed.data.botLevel);
    if (this.seats.length < 2) return this.sendError(client, 'notEnoughPlayers');
    this.startMatch();
  }

  private quickJoined() {
    if (this.seats.length >= this.maxClients) {
      void this.startQuick();
    } else if (!this.fillTimer) {
      this.fillAt = Date.now() + DominoRoom.quickFillMs;
      this.fillTimer = this.clock.setTimeout(() => void this.startQuick(), DominoRoom.quickFillMs);
      this.broadcastLobby();
    }
  }

  private async startQuick() {
    this.fillTimer?.clear();
    this.fillTimer = null;
    this.fillAt = null;
    if (this.game || this.starting || this.seats.length === 0) return;
    this.starting = true;
    await this.setPrivate(true);
    this.fillWithBots('normal');
    this.startMatch();
  }

  private fillWithBots(level: BotLevel) {
    fillWithBots(this.seats, this.maxClients, level, this.random);
  }

  private startMatch() {
    // A rematch goes on without the players who left.
    this.hostId = dropLeavers(this.seats, this.hostId);
    const { state, events } = createMatch({
      players: this.seats.map((s) => ({ id: s.id, name: s.name })),
      seed: Math.floor(this.random() * 2 ** 31),
      rules: this.rules,
    });
    this.game = state;
    this.recorded = false;
    this.matchStartedAt = new Date();
    this.rematchVotes.clear();
    this.timeouts.clear();
    this.timedOutTurn = null;
    this.log('start', undefined);
    this.broadcastLobby();
    this.publish(events);
  }

  private handleRematch(client: Client) {
    const seat = this.seatOf(client);
    if (!seat || this.game?.status !== 'over') return;
    if (seat.away !== null) this.takeBack(seat);
    if (this.seats.filter((s) => !s.left).length < 2) {
      return this.sendError(client, 'notEnoughPlayers');
    }
    this.rematchVotes.add(seat.id);
    this.broadcastLobby();
    this.maybeRematch();
  }

  private maybeRematch() {
    if (this.game?.status !== 'over' || this.rematchVotes.size === 0) return;
    if (this.seats.filter((s) => !s.left).length < 2) return;
    const playing = this.seats.filter((s) => !s.bot && !s.left && s.connected && s.away === null);
    if (playing.every((s) => this.rematchVotes.has(s.id))) this.startMatch();
  }

  private handleEmote(client: Client, payload: unknown) {
    const seat = this.seatOf(client);
    const parsed = DominoLobbyMessages.emote.safeParse(payload);
    if (!seat || !parsed.success) return;
    const now = Date.now();
    if (now - (this.lastEmoteAt.get(seat.id) ?? 0) < EMOTE_COOLDOWN_MS) return;
    this.lastEmoteAt.set(seat.id, now);
    const message: EmoteMessage = { playerId: seat.id, emote: parsed.data.emote };
    this.broadcast(ServerMessageType.emote, message);
  }

  /** A chat line to the table; too fast and it's dropped with `chatTooFast`. */
  private async handleChat(client: Client, payload: unknown) {
    const seat = this.seatOf(client);
    if (!seat) return;
    const parsed = DominoLobbyMessages.chat.safeParse(payload);
    if (!parsed.success) return this.sendError(client, 'invalidMessage');
    const message = this.chat.post(seat, parsed.data.text);
    if (!message) return this.sendError(client, 'chatTooFast');
    // Blocks are read fresh: a player may block someone mid-game.
    const blocked = await this.safely('chat blocks', (store) => store.blockedIds(seat.id));
    deliverChat(this.clients, this.seats, message, blocked ?? new Set());
  }

  private async sendChatHistory(client: Client, playerId: string) {
    const blocked = await this.safely('chat blocks', (store) => store.blockedIds(playerId));
    const message: ChatHistoryMessage = { messages: this.chat.history(blocked ?? new Set()) };
    client.send(ServerMessageType.chatHistory, message);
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

    const parsed = parseDominoMessage(type, payload, seat.id);
    if (!parsed.ok) return this.sendError(client, parsed.error);
    // Two people asking for the next round at once: the second one already has it.
    if (type === 'nextRound' && this.game.status !== 'roundOver') return;
    if (parsed.stateVersion !== this.game.version) {
      this.sendError(client, 'staleState');
      this.sendState(client, seat.id, []);
      return;
    }
    if (seat.away !== null) this.takeBack(seat);
    if (this.apply(parsed.action, client)) this.timeouts.delete(seat.id);
  }

  private apply(action: DominoAction, client?: Client): boolean {
    if (!this.game) return false;
    const result = applyAction(this.game, action);
    if (!result.ok) {
      if (client) this.sendError(client, result.error);
      return false;
    }
    this.game = result.state;
    if (result.events.some((e) => e.type === 'turnStarted')) this.timedOutTurn = null;
    if (result.state.status === 'roundOver') this.awaitNextRound();
    else this.stopRoundTimer();
    if (result.state.status === 'over') void this.recordMatch();
    this.publish(result.events);
    return true;
  }

  /**
   * The store keeps one kind of match: the winner counts as having won one round. Players
   * who left come last (see `placementOf`).
   */
  private async recordMatch() {
    const game = this.game;
    if (!game || this.recorded) return;
    this.recorded = true;
    const record: MatchRecord = {
      tableCode: this.roomId,
      mode: this.mode,
      rounds: game.round,
      startedAt: this.matchStartedAt,
      players: game.players.map((p, seat) => {
        const won = p.id === game.winner;
        return {
          seat,
          playerId: this.seats[seat]?.bot ? null : p.id,
          name: p.name,
          score: game.scores[p.id] ?? 0,
          placement: placementOf(game, p.id),
          won,
          roundsWon: won ? 1 : 0,
          catches: 0,
        };
      }),
    };
    await this.safely('record match', (store) => store.recordMatch(record));
  }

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

  /** Starts the clock or the bot, then sends everyone the table. */
  private publish(events: DominoEvent[]) {
    // Someone else leaving doesn't give the player on turn a fresh clock.
    this.scheduleTurn(
      events.some((e) => e.type !== 'playerLeft'),
      events,
    );
    for (const seat of this.seats) {
      const client = seat.sessionId ? this.clients.getById(seat.sessionId) : undefined;
      if (client) this.sendState(client, seat.id, events);
    }
  }

  private sendState(client: Client, playerId: string, events: DominoEvent[]) {
    if (!this.game) return;
    const message: DominoStateMessage = {
      view: viewFor(this.game, playerId),
      events: eventsFor(events, playerId),
      clock: this.turnClock(),
      nextRoundInMs: this.nextRoundAt === null ? null : Math.max(0, this.nextRoundAt - Date.now()),
    };
    client.send(ServerMessageType.state, message);
  }

  private turnClock(): TurnClock | null {
    if (this.turnDeadline === null || this.turnOwner === null) return null;
    return {
      playerId: this.turnOwner,
      msLeft: Math.max(0, this.turnDeadline - Date.now()),
      totalMs: DominoRoom.turnMs,
    };
  }

  /**
   * Whoever acts next: a bot after a short think, a person on the clock. The clock
   * restarts after every action (each tile played or drawn gets the full time) and keeps
   * running when nothing happened (someone joined or came back).
   */
  private scheduleTurn(acted: boolean, events: DominoEvent[] = []) {
    this.botTimer?.clear();
    this.botTimer = null;
    const game = this.game;
    if (!game || game.status !== 'playing') {
      this.stopClock();
      return;
    }

    const seat = this.seats[game.turn]!;
    if (botPlays(seat)) {
      this.stopClock();
      const must = duty(game.chain, game.hands[seat.id]!, game.pile.length, game.rules);
      const [min, max] = must === 'play' ? BOT_PLAY_DELAY : BOT_DRAW_DELAY;
      const dealt = events.some((e) => e.type === 'roundStarted');
      const think = min + this.random() * (max - min) + (dealt ? DEAL_PAUSE_MS : 0);
      this.botTimer = this.clock.setTimeout(() => this.botAct(seat), think * DominoRoom.botSpeed);
    } else if (acted || this.turnOwner !== seat.id || this.turnDeadline === null) {
      this.stopClock();
      this.turnOwner = seat.id;
      this.turnDeadline = Date.now() + DominoRoom.turnMs;
      this.turnTimer = this.clock.setTimeout(() => this.turnTimedOut(seat), DominoRoom.turnMs);
    }
  }

  /**
   * Out of time: play, draw or pass for them. Letting the clock run out in too many turns in
   * a row (draws and the tile they lead to count as one turn), or while offline, hands the
   * seat to a bot.
   */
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

    let count = this.timeouts.get(seat.id) ?? 0;
    if (this.timedOutTurn !== seat.id) {
      count++;
      this.timeouts.set(seat.id, count);
      this.timedOutTurn = seat.id;
    }
    this.log(`timeout ${count}`, seat);
    // Applying it may start the next player's turn, which clears `timedOutTurn`.
    this.apply(timeoutAction(game));
    if (count >= TIMEOUTS_BEFORE_TAKEOVER) this.handOver(seat, 'idle');
  }

  private handOver(seat: Seat, reason: AwayReason) {
    seat.away = reason;
    this.broadcastLobby();
    this.scheduleTurn(false);
    this.maybeRematch();
  }

  private takeBack(seat: Seat) {
    seat.away = null;
    this.timeouts.delete(seat.id);
    this.log('back', seat);
    this.broadcastLobby();
    if (this.game) this.publish([]);
  }

  private botAct(seat: Seat) {
    this.botTimer = null;
    if (!this.game || !botPlays(seat)) return;
    const action = chooseBotAction(this.game, seat.id, seat.botLevel, this.random);
    if (action) this.apply(action);
  }

  /** Between rounds: deal again after a while, unless someone asks sooner. */
  private awaitNextRound() {
    this.stopRoundTimer();
    this.nextRoundAt = Date.now() + DominoRoom.roundMs;
    this.roundTimer = this.clock.setTimeout(
      () => this.apply({ type: 'nextRound' }),
      DominoRoom.roundMs,
    );
  }

  private stopRoundTimer() {
    this.roundTimer?.clear();
    this.roundTimer = null;
    this.nextRoundAt = null;
  }

  private stopClock() {
    this.turnTimer?.clear();
    this.turnTimer = null;
    this.turnDeadline = null;
    this.turnOwner = null;
  }

  private clearTimers() {
    this.botTimer?.clear();
    this.botTimer = null;
    this.stopClock();
    this.stopRoundTimer();
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private log(event: string, seat: Seat | undefined) {
    logger.info(
      `[dominoes ${this.roomId}] ${event}${seat ? ` ${seat.name} (${seat.sessionId})` : ''}`,
    );
  }

  private seatOf(client: Client): Seat | undefined {
    return this.seats.find((s) => s.sessionId === client.sessionId);
  }

  lobbyState(): LobbyState {
    return {
      game: 'dominoes',
      goal: null,
      domino: this.rules,
      code: this.roomId,
      mode: this.mode,
      visibility: this.visibility,
      name: tableName(this.mode, this.customName, this.seats, this.hostId),
      status: this.game ? 'playing' : 'lobby',
      hostId: this.hostId ?? '',
      maxPlayers: this.maxClients,
      seats: this.seats.map((s) => seatInfo(s, this.hostId)),
      fillInMs: this.fillAt === null ? null : Math.max(0, this.fillAt - Date.now()),
      rematchVotes: [...this.rematchVotes],
    };
  }

  private sendWelcome(client: Client, seat: Seat) {
    const welcome: WelcomeMessage = { playerId: seat.id, code: this.roomId };
    client.send(ServerMessageType.welcome, welcome);
  }

  /** Sends everyone the lobby, and keeps the room list's copy of it up to date. */
  private broadcastLobby() {
    const lobby = this.lobbyState();
    this.broadcast(ServerMessageType.lobby, lobby);
    this.setMetadata(tableListing(lobby)).catch((error: unknown) =>
      reportError(error, 'room listing', { room: this.roomId }),
    );
  }

  private sendError(client: Client, code: ErrorCode) {
    client.send(ServerMessageType.error, errorMessage(code));
  }
}
