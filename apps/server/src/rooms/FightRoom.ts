import { createRandom, type BotLevel } from '@ochno/engine';
import {
  createFight,
  FightBot,
  FIGHTERS,
  forfeitFight,
  FRAME_MS,
  NO_INPUT,
  packFight,
  stepFight,
  unpackInput,
  type Fighter,
  type FighterInput,
  type FightEvent,
  type FightState,
} from '@ochno/fight';
import {
  EMOTE_COOLDOWN_MS,
  errorMessage,
  CATFIGHT_QUICK_ROOM_NAME,
  CATFIGHT_ROOM_NAME,
  FIGHT_QUICK_ROOM_NAME,
  FIGHT_TICK_MS,
  FightInputMessage,
  FightLobbyMessages,
  JOIN_BLOCKED,
  JoinOptions,
  PROTOCOL_VERSION,
  QUICK_FILL_SECONDS,
  ServerMessageType,
  type AwayReason,
  type ChatHistoryMessage,
  type EmoteMessage,
  type ErrorCode,
  type FightStateMessage,
  type LobbyState,
  type TableMode,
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
import { RECONNECT_SECONDS } from './OchnoRoom';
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

/** A fight table always has two seats. */
const FIGHT_SEATS = 2;
/** The longest real time one tick may cover; a stalled server doesn't jump the fight ahead. */
const MAX_TICK_MS = 250;
/** Colyseus closes a client that sends more messages than this per second. */
const MAX_FIGHT_MESSAGES_PER_SECOND = 120;
/** Frames of input waiting beyond this are played faster, to keep the delay short. */
const QUEUE_LONG = 8;
/** The most frames of input kept waiting; older ones are dropped. */
const QUEUE_MAX = 30;

/** What a person has sent and what of it has been played. */
type PlayerInputs = {
  queue: { n: number; input: FighterInput }[];
  /** Number of the newest frame received. */
  received: number;
  /** Number of the last frame played. */
  played: number;
  /** What to go on with while nothing new arrives. */
  last: FighterInput;
};

type AuthResult = JoinOptions & { userId: string; photoUrl: string | null };

/**
 * One Dudu Bubu (or Cat & Caty) fight table. Joins, lobby, chat, quick match and rematches work like a Ludo
 * table (LudoRoom); the match itself runs in real time, 60 frames a second: phones send what
 * their player did in each frame, and every FIGHT_TICK_MS the server plays the frames due
 * and sends everyone the fight.
 *
 * A bot plays the seat of a person who dropped (until they're back or the reconnection
 * window ends: then they forfeit) or who sent nothing for a whole round (until they send
 * anything or `resume`). Leaving a started match is a forfeit: the other player wins.
 */
export class FightRoom extends Room {
  /** Swappable in tests. */
  static verify: Verifier = createVerifier(authConfigFromEnv());
  /** How long a quick-match table waits for a person, in ms; tests shorten it. */
  static quickFillMs = QUICK_FILL_SECONDS * 1000;
  static reconnectSeconds = RECONNECT_SECONDS;
  /** Fight time per real time; tests speed whole matches up. */
  static timeScale = 1;

  override maxClients = FIGHT_SEATS;
  override maxMessagesPerSecond = MAX_FIGHT_MESSAGES_PER_SECOND;

  /** Dudu Bubu fight, or the same fight with the cats. */
  private gameId: 'fight' | 'catfight' = 'fight';
  mode: TableMode = 'private';
  visibility: Visibility = 'private';
  private customName: string | null = null;
  readonly seats: Seat[] = [];
  hostId: string | null = null;
  game: FightState | null = null;
  private readonly chat = new TableChat();
  /** The character each person asked for (from their join options). */
  private readonly fighterChoice = new Map<string, Fighter>();
  private recorded = false;
  private closing = false;

  private random = createRandom(Date.now() | 0);

  private tickTimer: Delayed | null = null;
  private lastTickAt = 0;
  /** Real time not yet played, in ms. */
  private owed = 0;
  private playerInputs = new Map<string, PlayerInputs>();
  private bots = new Map<string, FightBot>();
  /** People who did anything since the last round ended. */
  private activeThisRound = new Set<string>();

  private fillTimer: Delayed | null = null;
  private fillAt: number | null = null;
  private starting = false;
  private lastEmoteAt = new Map<string, number>();
  private rematchVotes = new Set<string>();
  private matchStartedAt = new Date();

  override async onCreate(options?: unknown) {
    const quick: string[] = [FIGHT_QUICK_ROOM_NAME, CATFIGHT_QUICK_ROOM_NAME];
    const cats: string[] = [CATFIGHT_ROOM_NAME, CATFIGHT_QUICK_ROOM_NAME];
    this.mode = quick.includes(this.roomName) ? 'quick' : 'private';
    this.gameId = cats.includes(this.roomName) ? 'catfight' : 'fight';
    const settings = tableSettings(options, this.mode);
    this.maxClients = FIGHT_SEATS;
    this.visibility = settings.visibility;
    this.customName = settings.customName;
    this.roomId = await uniqueRoomCode();
    if (this.mode === 'private') await this.setPrivate(true);

    this.onMessage('start', (client, payload) => this.handleStart(client, payload));
    this.onMessage('rematch', (client) => this.handleRematch(client));
    this.onMessage('resume', (client) => this.handleResume(client));
    this.onMessage('emote', (client, payload) => this.handleEmote(client, payload));
    this.onMessage('chat', (client, payload) => this.handleChat(client, payload));
    this.onMessage('input', (client, payload) => this.handleInput(client, payload));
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
      ({ userId } = await FightRoom.verify(context.token));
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
      this.activeThisRound.add(seat.id);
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
    if (auth.fighter !== undefined || !this.fighterChoice.has(seat.id)) {
      this.fighterChoice.set(seat.id, auth.fighter ?? 'dudu');
    }
    if (this.mode === 'private') this.hostId ??= seat.id;

    this.log('join', seat);
    const profile = { displayName: auth.displayName, avatar: auth.avatar };
    void this.safely('profile', (store) => store.saveProfile(auth.userId, profile));
    this.sendWelcome(client, seat);
    void this.sendChatHistory(client, seat.id);
    this.broadcastLobby();
    if (this.game) this.sendState(client, []);
    else if (this.mode === 'quick') this.quickJoined();
  }

  override async onDrop(client: Client) {
    const seat = this.seatOf(client);
    if (seat) {
      seat.connected = false;
      // A bot fights for them until they're back.
      if (this.matchGoingOn() && !seat.left) seat.away = 'offline';
    }
    this.log('drop', seat);
    this.broadcastLobby();
    try {
      await this.allowReconnection(client, FightRoom.reconnectSeconds);
    } catch {
      // Expired: Colyseus calls onLeave next.
    }
  }

  override onReconnect(client: Client) {
    const seat = this.seatOf(client);
    if (!seat) return;
    seat.connected = true;
    if (seat.away === 'offline') seat.away = null;
    this.activeThisRound.add(seat.id);
    this.log('reconnect', seat);
    this.sendWelcome(client, seat);
    void this.sendChatHistory(client, seat.id);
    this.broadcastLobby();
    if (this.game) this.sendState(client, []);
    this.maybeRematch();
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
      this.fighterChoice.delete(seat.id);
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

  /** Leaving a started match is a forfeit: the other player wins at once. */
  private leaveMatch(seat: Seat) {
    seat.left = true;
    seat.away = null;
    if (this.game && this.matchGoingOn()) {
      const { state, events } = forfeitFight(this.game, seat.id);
      this.game = state;
      this.broadcastState(events);
      this.matchOver();
    }
    this.maybeRematch();
  }

  private matchGoingOn(): boolean {
    return this.game !== null && this.game.phase !== 'over';
  }

  override onUncaughtException(error: RoomException, methodName: RoomMethodName) {
    const cause = error.cause ?? error;
    if (cause instanceof ServerError) return;
    reportError(cause, `fight.${methodName}`, { room: this.roomId, mode: this.mode });
  }

  override onDispose() {
    this.stopTicking();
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
    const parsed = FightLobbyMessages.start.safeParse(payload);
    if (!parsed.success) return this.sendError(client, 'invalidMessage');

    if (parsed.data.fillWithBots) this.fillWithBots(parsed.data.botLevel);
    if (this.seats.length < FIGHT_SEATS) return this.sendError(client, 'notEnoughPlayers');
    this.startMatch();
  }

  private quickJoined() {
    if (this.seats.length >= this.maxClients) {
      void this.startQuick();
    } else if (!this.fillTimer) {
      this.fillAt = Date.now() + FightRoom.quickFillMs;
      this.fillTimer = this.clock.setTimeout(() => void this.startQuick(), FightRoom.quickFillMs);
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

  /**
   * The first seat gets the character they asked for; the second gets theirs unless it's
   * taken, else the other one. Bots take whatever is left.
   */
  private assignFighters(): [Fighter, Fighter] {
    const taken = new Set<Fighter>();
    const picks = this.seats.map((s): Fighter | null => {
      if (s.bot) return null;
      const wanted = this.fighterChoice.get(s.id) ?? 'dudu';
      if (taken.has(wanted)) return null;
      taken.add(wanted);
      return wanted;
    });
    const result = picks.map((pick) => {
      if (pick) return pick;
      const free = FIGHTERS.find((f) => !taken.has(f)) ?? 'dudu';
      taken.add(free);
      return free;
    });
    return [result[0]!, result[1]!];
  }

  private startMatch() {
    // A rematch goes on without the players who left.
    this.hostId = dropLeavers(this.seats, this.hostId);
    const fighters = this.assignFighters();
    const [a, b] = this.seats;
    const { state, events } = createFight({
      players: [
        { id: a!.id, name: a!.name, fighter: fighters[0] },
        { id: b!.id, name: b!.name, fighter: fighters[1] },
      ],
      seed: Math.floor(this.random() * 2 ** 31),
    });
    this.game = state;
    this.recorded = false;
    this.matchStartedAt = new Date();
    this.rematchVotes.clear();
    for (const inputs of this.playerInputs.values()) {
      inputs.queue = [];
      inputs.last = NO_INPUT;
    }
    this.bots.clear();
    this.owed = 0;
    this.activeThisRound = new Set(this.seats.map((s) => s.id));
    this.log(`start ${fighters.join(' vs ')}`, undefined);
    this.broadcastLobby();
    this.broadcastState(events);

    this.stopTicking();
    this.lastTickAt = Date.now();
    this.tickTimer = this.clock.setInterval(() => this.tick(), FIGHT_TICK_MS);
  }

  private handleRematch(client: Client) {
    const seat = this.seatOf(client);
    if (!seat || this.game?.phase !== 'over') return;
    if (seat.away !== null) this.takeBack(seat);
    if (this.seats.filter((s) => !s.left).length < FIGHT_SEATS) {
      return this.sendError(client, 'notEnoughPlayers');
    }
    this.rematchVotes.add(seat.id);
    this.broadcastLobby();
    this.maybeRematch();
  }

  private maybeRematch() {
    if (this.game?.phase !== 'over' || this.rematchVotes.size === 0) return;
    if (this.seats.filter((s) => !s.left).length < FIGHT_SEATS) return;
    const playing = this.seats.filter((s) => !s.bot && !s.left && s.connected && s.away === null);
    if (playing.every((s) => this.rematchVotes.has(s.id))) this.startMatch();
  }

  private handleEmote(client: Client, payload: unknown) {
    const seat = this.seatOf(client);
    const parsed = FightLobbyMessages.emote.safeParse(payload);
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
    const parsed = FightLobbyMessages.chat.safeParse(payload);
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
  // Fight
  // -------------------------------------------------------------------------

  /**
   * Frames of a person's input, queued to be played one by one. Nothing is ever sent back:
   * malformed messages and frames received twice are just dropped.
   */
  private handleInput(client: Client, payload: unknown) {
    const seat = this.seatOf(client);
    if (!seat || seat.left || !this.matchGoingOn()) return;
    const parsed = FightInputMessage.safeParse(payload);
    if (!parsed.success) return;
    const mine = this.inputsOf(seat.id);
    let active = false;
    parsed.data.frames.forEach((packed, i) => {
      const n = parsed.data.n + i;
      if (n <= mine.received) return;
      const input = unpackInput(packed);
      mine.received = n;
      mine.queue.push({ n, input });
      active ||= input.press !== null || input.guard || input.mx !== 0 || input.mz !== 0;
    });
    while (mine.queue.length > QUEUE_MAX) mine.played = mine.queue.shift()!.n;
    if (!active) return;
    this.activeThisRound.add(seat.id);
    // Doing anything takes the seat back from the bot.
    if (seat.away !== null) this.takeBack(seat);
  }

  private inputsOf(playerId: string): PlayerInputs {
    let inputs = this.playerInputs.get(playerId);
    if (!inputs) {
      inputs = { queue: [], received: 0, played: 0, last: NO_INPUT };
      this.playerInputs.set(playerId, inputs);
    }
    return inputs;
  }

  /** The next frame of input for a fighter: the person's, or the bot's playing the seat. */
  private nextInput(game: FightState, i: 0 | 1): FighterInput {
    const id = game.fighters[i].id;
    const seat = this.seats.find((s) => s.id === id);
    if (!seat || seat.left) return NO_INPUT;
    const mine = this.inputsOf(id);
    const take = () => {
      const next = mine.queue.shift();
      if (next) {
        mine.played = next.n;
        mine.last = { ...next.input, press: null };
      }
      return next?.input;
    };
    const input = take();
    let press = input?.press ?? null;
    if (mine.queue.length > QUEUE_LONG) press ??= take()?.press ?? null;
    if (botPlays(seat)) {
      let bot = this.bots.get(id);
      if (!bot) {
        bot = new FightBot(seat.botLevel, Math.floor(this.random() * 2 ** 31));
        this.bots.set(id, bot);
      }
      return bot.input(game, i);
    }
    return { ...mine.last, press };
  }

  /** Plays the frames due since the last tick and sends the fight. */
  private tick() {
    const now = Date.now();
    const elapsed = Math.min(MAX_TICK_MS, Math.max(0, now - this.lastTickAt));
    this.lastTickAt = now;
    this.owed += elapsed * FightRoom.timeScale;
    const events: FightEvent[] = [];
    while (this.owed >= FRAME_MS && this.game && this.game.phase !== 'over') {
      this.owed -= FRAME_MS;
      const game = this.game;
      const result = stepFight(game, [this.nextInput(game, 0), this.nextInput(game, 1)]);
      this.game = result.state;
      events.push(...result.events);
      this.afterEvents(result.events);
    }
    this.broadcastState(events);
    if (this.game?.phase === 'over') this.matchOver();
  }

  private matchOver() {
    this.stopTicking();
    void this.recordMatch();
    this.maybeRematch();
  }

  /** A person who sent nothing for a whole round is away: a bot fights for them. */
  private afterEvents(events: FightEvent[]) {
    if (!events.some((e) => e.type === 'roundWon')) return;
    for (const seat of this.seats) {
      if (seat.bot || seat.left || seat.away !== null) continue;
      if (!this.activeThisRound.has(seat.id)) {
        this.log('idle', seat);
        this.handOver(seat, 'idle');
      }
    }
    this.activeThisRound.clear();
  }

  private handOver(seat: Seat, reason: AwayReason) {
    seat.away = reason;
    this.broadcastLobby();
    this.maybeRematch();
  }

  private takeBack(seat: Seat) {
    seat.away = null;
    this.activeThisRound.add(seat.id);
    this.log('back', seat);
    this.broadcastLobby();
  }

  private stopTicking() {
    this.tickTimer?.clear();
    this.tickTimer = null;
  }

  /** The winner places 1st (score 1), the other 2nd; `rounds` is the rounds started. */
  private async recordMatch() {
    const game = this.game;
    if (!game || game.phase !== 'over' || this.recorded) return;
    this.recorded = true;
    const record: MatchRecord = {
      tableCode: this.roomId,
      mode: this.mode,
      rounds: game.round,
      startedAt: this.matchStartedAt,
      players: game.fighters.map((f, seat) => {
        const won = f.id === game.winner;
        return {
          seat,
          playerId: this.seats[seat]?.bot ? null : f.id,
          name: f.name,
          score: won ? 1 : 0,
          placement: won ? 1 : 2,
          won,
          roundsWon: f.roundWins,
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

  private message(events: FightEvent[]): FightStateMessage | null {
    if (!this.game) return null;
    const [a, b] = this.game.fighters;
    const ack: [number, number] = [this.inputsOf(a.id).played, this.inputsOf(b.id).played];
    return { fight: packFight(this.game), ack, events };
  }

  private broadcastState(events: FightEvent[]) {
    const message = this.message(events);
    if (!message) return;
    this.broadcast(ServerMessageType.state, message);
  }

  private sendState(client: Client, events: FightEvent[]) {
    const message = this.message(events);
    if (message) client.send(ServerMessageType.state, message);
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private log(event: string, seat: Seat | undefined) {
    logger.info(
      `[${this.gameId} ${this.roomId}] ${event}${seat ? ` ${seat.name} (${seat.sessionId})` : ''}`,
    );
  }

  private seatOf(client: Client): Seat | undefined {
    return this.seats.find((s) => s.sessionId === client.sessionId);
  }

  lobbyState(): LobbyState {
    return {
      game: this.gameId,
      goal: null,
      domino: null,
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
