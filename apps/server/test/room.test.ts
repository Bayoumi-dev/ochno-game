import { createHash } from 'node:crypto';

import { ColyseusSDK, type Room as ClientRoom } from '@colyseus/sdk';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { chooseBotAction, createRandom, type PlayerView } from '@ochno/engine';
import {
  HealthResponse,
  INVITE_SECONDS,
  isRoomCode,
  JOIN_BLOCKED,
  MeResponse,
  PHOTO_MAX_BYTES,
  PhotoResponse,
  RoomListResponse,
  PRESENCE_ROOM_NAME,
  PROTOCOL_VERSION,
  QUICK_FILL_SECONDS,
  QUICK_ROOM_NAME,
  ROOM_NAME,
  TURN_SECONDS,
  type ChatHistoryMessage,
  type ChatMessage,
  type EmoteMessage,
  type ErrorMessage,
  type InviteMessage,
  type InviteUpdate,
  type OnlineList,
  type LobbyState,
  type StartMessage,
  type StateMessage,
  type WelcomeMessage,
} from '@ochno/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import app from '../src/app.config';
import { OchnoRoom, RECONNECT_SECONDS } from '../src/rooms/OchnoRoom';
import { PresenceRoom } from '../src/rooms/PresenceRoom';
import {
  openLocalDatabase,
  setPhotoStorage,
  setStore,
  SqlStore,
  type PhotoStorage,
} from '../src/store';

/** A stable development identity per test player: "dev:<uuid from the name>". */
function devToken(name: string): string {
  const h = createHash('sha256').update(name).digest('hex');
  // Shaped as a version 4 UUID, like the app's and Supabase's.
  return `dev:${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const ENDPOINT = 'ws://127.0.0.1:2568';
const START: StartMessage = {
  fillWithBots: false,
  botLevel: 'normal',
  rules: { stackDraws: false, drawUntilPlayable: false },
};

/** A phone: its own SDK client, identity and message log. */
class Player {
  sdk = new ColyseusSDK(ENDPOINT);
  room!: ClientRoom;
  id = '';
  code = '';
  lobby: LobbyState | null = null;
  views: StateMessage[] = [];
  errors: ErrorMessage[] = [];
  emotes: EmoteMessage[] = [];
  chat: ChatMessage[] = [];
  chatHistory: ChatMessage[] | null = null;
  private random = createRandom(7);
  autoplay = false;

  constructor(
    readonly name: string,
    token = devToken(name),
  ) {
    this.sdk.auth.token = token;
  }

  get view(): PlayerView | undefined {
    return this.views.at(-1)?.view;
  }

  async create(players?: number, extra: Record<string, unknown> = {}) {
    this.attach(await this.sdk.create(ROOM_NAME, { ...this.joinOptions(players), ...extra }));
    await until(() => this.code !== '');
    return this.code;
  }

  async join(code: string) {
    this.attach(await this.sdk.joinById(code, this.joinOptions()));
    await until(() => this.code !== '');
  }

  async quick(players = 4) {
    this.attach(
      await this.sdk.joinOrCreate(QUICK_ROOM_NAME, {
        ...this.joinOptions(players),
        maxClients: players,
      }),
    );
    await until(() => this.code !== '' && this.lobby !== null);
    return this.code;
  }

  /** Comes back with the token a killed app saved. */
  async reconnect(token: string) {
    this.attach(await this.sdk.reconnect(token));
    await until(() => this.code !== '');
  }

  /** Like the app being killed: the connection drops and nothing retries. */
  async kill() {
    this.room.reconnection.enabled = false;
    await this.room.leave(false);
  }

  avatar: number | undefined = undefined;

  private joinOptions(players?: number) {
    return {
      protocolVersion: PROTOCOL_VERSION,
      displayName: this.name,
      players,
      avatar: this.avatar,
    };
  }

  private attach(room: ClientRoom) {
    this.room = room;
    room.onMessage('welcome', (m: WelcomeMessage) => {
      this.id = m.playerId;
      this.code = m.code;
    });
    room.onMessage('lobby', (m: LobbyState) => (this.lobby = m));
    room.onMessage('error', (m: ErrorMessage) => this.errors.push(m));
    room.onMessage('emote', (m: EmoteMessage) => this.emotes.push(m));
    room.onMessage('chat', (m: ChatMessage) => this.chat.push(m));
    room.onMessage('chatHistory', (m: ChatHistoryMessage) => (this.chatHistory = m.messages));
    room.onMessage('state', (m: StateMessage) => {
      this.views.push(m);
      // Acts on the newest table only, after any burst of queued updates.
      if (this.autoplay) setTimeout(() => this.autoplay && this.move(this.view!), 0);
    });
  }

  /** Plays like a normal-level bot, through the real protocol. */
  /** The state version last acted on: once per version, or a slow test floods the server. */
  private actedOn = -1;

  private move(view: PlayerView) {
    if (view.version === this.actedOn) return;
    const action = chooseBotAction(view, 'normal', this.random);
    if (!action || action.type === 'nextRound') return;
    this.actedOn = view.version;
    const stateVersion = view.version;
    switch (action.type) {
      case 'play':
        this.room.send('play', {
          stateVersion,
          cardId: action.cardId,
          chosenSuit: action.chosenSuit,
        });
        break;
      case 'draw':
      case 'pass':
        this.room.send(action.type, { stateVersion });
        break;
      case 'callOchno':
        this.room.send('callOchno', {});
        break;
      case 'catchOchno':
        this.room.send('catchOchno', { targetId: action.targetId });
        break;
    }
  }
}

/** A phone in the menus: connected to presence. */
class Online {
  sdk = new ColyseusSDK(ENDPOINT);
  room!: ClientRoom;
  list: OnlineList | null = null;
  invites: InviteMessage[] = [];
  updates: InviteUpdate[] = [];
  gone: string[] = [];

  constructor(readonly name: string) {
    this.sdk.auth.token = devToken(name);
  }

  get id() {
    return devToken(this.name).slice(4);
  }

  async connect() {
    this.room = await this.sdk.joinOrCreate(PRESENCE_ROOM_NAME, {
      protocolVersion: PROTOCOL_VERSION,
      displayName: this.name,
    });
    this.room.onMessage('online', (m: OnlineList) => (this.list = m));
    this.room.onMessage('invite', (m: InviteMessage) => this.invites.push(m));
    this.room.onMessage('inviteUpdate', (m: InviteUpdate) => this.updates.push(m));
    this.room.onMessage('inviteGone', (m: { inviteId: string }) => this.gone.push(m.inviteId));
    await until(() => this.list !== null);
    return this;
  }

  sees(...names: string[]) {
    return (
      JSON.stringify(this.list?.players.map((p) => p.name).sort()) === JSON.stringify(names.sort())
    );
  }
}

async function eventually(check: () => Promise<boolean>, timeoutMs = 10_000) {
  const started = Date.now();
  while (!(await check())) {
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting');
    await new Promise((r) => setTimeout(r, 25));
  }
}

const HTTP = 'http://127.0.0.1:2568';
const api = (path: string, token: string | null, init: RequestInit = {}) =>
  fetch(`${HTTP}${path}`, {
    ...init,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });

async function until(check: () => boolean, timeoutMs = 10_000) {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting');
    await new Promise((r) => setTimeout(r, 10));
  }
}

const roundOver = (p: Player) => p.view?.status === 'roundOver' || p.view?.status === 'matchOver';

describe('Ochno server', () => {
  let server: ColyseusTestServer;

  let store: SqlStore;

  beforeAll(async () => {
    store = new SqlStore(await openLocalDatabase(), { localAccounts: true });
    setStore(store);
    OchnoRoom.botSpeed = 0.005;
    // Most tests here play several rounds; the one-round match has its own test.
    OchnoRoom.singleRound = false;
    server = await boot(app);
  });
  afterAll(async () => {
    await server.shutdown();
  });
  afterEach(async () => {
    await server.cleanup();
    OchnoRoom.turnMs = TURN_SECONDS * 1000;
    OchnoRoom.quickFillMs = QUICK_FILL_SECONDS * 1000;
    OchnoRoom.reconnectSeconds = RECONNECT_SECONDS;
    PresenceRoom.inviteMs = INVITE_SECONDS * 1000;
    setPhotoStorage(null);
  });

  it('quick match only seats players at tables of the size they chose', async () => {
    OchnoRoom.quickFillMs = 5_000;
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const lin = new Player('Lin');
    const twoSeats = await maya.quick(2);
    expect(maya.lobby!.maxPlayers).toBe(2);
    expect(await omar.quick(3)).not.toBe(twoSeats);
    // Two of two: the table is full, so the game starts at once with no bots.
    expect(await lin.quick(2)).toBe(twoSeats);
    await until(() => maya.view !== undefined && lin.view !== undefined);
    expect(maya.lobby?.seats.map((s) => s.isBot)).toEqual([false, false]);
    expect(maya.view!.players).toHaveLength(2);
  });

  it('shows the player pictures and gives bots their own', async () => {
    const maya = new Player('Maya');
    maya.avatar = 3;
    await maya.create(4);
    maya.room.send('start', { ...START, fillWithBots: true });
    await until(() => maya.view !== undefined);
    const seats = maya.lobby!.seats;
    expect(seats[0]).toMatchObject({ name: 'Maya', avatar: 3 });
    const bots = seats.filter((s) => s.isBot);
    expect(bots).toHaveLength(3);
    // Three different bots, none with Maya's picture.
    expect(new Set(bots.map((b) => b.name)).size).toBe(3);
    expect(bots.every((b) => b.avatar !== null && b.avatar !== 3)).toBe(true);
    const me = MeResponse.parse(await (await api('/me', devToken('Maya'))).json());
    expect(me.avatar).toBe(3);
  });

  it('seats as many players as the host chose at a private table', async () => {
    const maya = new Player('Maya');
    const code = await maya.create(3);
    expect(maya.lobby!.maxPlayers).toBe(3);
    await new Player('Omar').join(code);
    await new Player('Lin').join(code);
    await expect(new Player('Ravi').join(code)).rejects.toThrow(/full|locked/);
    maya.room.send('start', { ...START, fillWithBots: true });
    await until(() => maya.view !== undefined);
    expect(maya.view!.players).toHaveLength(3);
  });

  it('lists who is online and passes invites between them', async () => {
    const maya = await new Online('Maya').connect();
    const omar = await new Online('Omar').connect();
    await until(() => maya.sees('Omar') && omar.sees('Maya'));

    // At a table: still listed, but marked playing and can't be invited.
    omar.room.send('status', { status: 'playing' });
    await until(() => maya.list?.players[0]?.status === 'playing');
    maya.room.send('invite', { to: omar.id, code: 'ABC234', players: 2 });
    await until(() => maya.updates.at(-1)?.status === 'unavailable');

    omar.room.send('status', { status: 'menu', name: 'Omar K' });
    await until(() => maya.sees('Omar K'));
    maya.room.send('invite', { to: omar.id, code: 'ABC234', players: 2 });
    await until(() => omar.invites.length === 1);
    expect(omar.invites[0]).toMatchObject({ from: { name: 'Maya' }, code: 'ABC234', players: 2 });
    expect(maya.updates.at(-1)).toEqual({ to: omar.id, status: 'sent' });
    omar.room.send('reply', { inviteId: omar.invites[0]!.inviteId, accept: true });
    await until(() => maya.updates.at(-1)?.status === 'accepted');

    // Unanswered invites expire for both sides.
    PresenceRoom.inviteMs = 200;
    maya.room.send('invite', { to: omar.id, code: 'ABC235', players: 3 });
    await until(() => omar.invites.length === 2);
    await until(() => maya.updates.at(-1)?.status === 'expired');
    expect(omar.gone).toEqual([omar.invites[1]!.inviteId]);

    // Leaving takes you off everyone's list.
    await omar.room.leave();
    await until(() => maya.sees());
  });

  it('hides blocked players from the online list and their invites', async () => {
    const bea = new Online('Bea');
    const cyd = new Online('Cyd');
    const blocked = await api('/me/blocks', devToken('Bea'), {
      method: 'POST',
      body: JSON.stringify({ playerId: cyd.id, name: 'Cyd' }),
    });
    expect(blocked.status).toBe(200);
    await bea.connect();
    await cyd.connect();
    const dov = await new Online('Dov').connect();
    await until(() => dov.sees('Bea', 'Cyd') && bea.sees('Dov') && cyd.sees('Dov'));
    cyd.room.send('invite', { to: bea.id, code: 'ABC234', players: 2 });
    await until(() => cyd.updates.at(-1)?.status === 'unavailable');
    expect(bea.invites).toHaveLength(0);
  });

  it('serves /health', async () => {
    const res = await server.http.get('/health');
    expect(HealthResponse.parse(res.data).protocolVersion).toBe(PROTOCOL_VERSION);
  });

  it('creates a private table with a code that others can join', async () => {
    const maya = new Player('Maya');
    const code = await maya.create();
    expect(isRoomCode(code)).toBe(true);

    const omar = new Player('Omar');
    await omar.join(code);
    await until(() => maya.lobby?.seats.length === 2);
    expect(maya.lobby).toMatchObject({
      code,
      status: 'lobby',
      hostId: maya.id,
      seats: [
        { name: 'Maya', isHost: true, isBot: false },
        { name: 'Omar', isHost: false, isBot: false },
      ],
    });
  });

  it('turns away outdated apps, missing and bad tokens, and duplicate players', async () => {
    const maya = new Player('Maya');
    const code = await maya.create();
    const join = (token: string | undefined, version = PROTOCOL_VERSION) => {
      const sdk = new ColyseusSDK(ENDPOINT);
      if (token) sdk.auth.token = token;
      return sdk.joinById(code, { protocolVersion: version, displayName: 'X' });
    };
    await expect(join(devToken('Someone else'), PROTOCOL_VERSION + 1)).rejects.toThrow(/update/i);
    await expect(join(undefined)).rejects.toThrow(/sign in/i);
    await expect(join('not-a-real-jwt')).rejects.toThrow(/sign in/i);
    await expect(join(devToken('Maya'))).rejects.toThrow(/already/i);
  });

  it('only lets the host start, and needs two players or bots', async () => {
    const maya = new Player('Maya');
    const code = await maya.create();
    maya.room.send('start', START);
    await until(() => maya.errors.length === 1);
    expect(maya.errors[0]!.code).toBe('notEnoughPlayers');

    const omar = new Player('Omar');
    await omar.join(code);
    omar.room.send('start', START);
    await until(() => omar.errors.length === 1);
    expect(omar.errors[0]!.code).toBe('notHost');
  });

  it('plays a full round between two phones and two bots', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    maya.autoplay = omar.autoplay = true;
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', { ...START, fillWithBots: true, botLevel: 'hard' });

    await until(() => roundOver(maya) && roundOver(omar), 30_000);
    expect(maya.lobby?.seats.map((s) => s.isBot)).toEqual([false, false, true, true]);
    expect(maya.errors.filter((e) => e.code !== 'staleState')).toEqual([]);
    expect(omar.errors.filter((e) => e.code !== 'staleState')).toEqual([]);

    // Each phone only ever saw its own hand, and never another player's drawn cards.
    for (const p of [maya, omar]) {
      for (const { view, events } of p.views) {
        expect(view.you).toBe(p.id);
        for (const e of events) {
          if (e.type === 'cardsDrawn' && e.playerId !== p.id) expect(e.cards).toEqual([]);
        }
      }
    }
    // Either player can deal the next round.
    omar.room.send('nextRound', {});
    await until(() => maya.view?.round === 2 && maya.view.status === 'playing');
  });

  it('rejects moves made on an out-of-date table', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => maya.view !== undefined && omar.view !== undefined);

    const turn = maya.view!.turnPlayerId === maya.id ? maya : omar;
    turn.room.send('draw', { stateVersion: turn.view!.version + 5 });
    await until(() => turn.errors.length === 1);
    expect(turn.errors[0]!.code).toBe('staleState');
  });

  it('ends a two-player match when one leaves: the other wins, the leaver loses', async () => {
    const maya = new Player('Maya Stays');
    const omar = new Player('Omar Leaves');
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);
    await omar.room.leave();

    await until(() => maya.view?.status === 'matchOver');
    expect(maya.view!.matchWinnerId).toBe(maya.id);
    expect(maya.view!.players[1]).toMatchObject({ id: omar.id, left: true, cardCount: 0 });
    const events = maya.views.at(-1)!.events;
    expect(events.map((e) => e.type)).toEqual(['playerLeft', 'matchWon']);
    await until(() => maya.lobby?.seats[1]?.left === true);
    expect(maya.lobby!.seats[1]).toMatchObject({ away: null, connected: false });

    // Recorded: a win for Maya, a loss (last place) for Omar.
    await eventually(async () => (await store.getMe(omar.id)).history[0]?.tableCode === code);
    expect((await store.getMe(omar.id)).history[0]).toMatchObject({ won: false, placement: 2 });
    expect((await store.getMe(maya.id)).history[0]).toMatchObject({ won: true, placement: 1 });

    // He can't sit back down, and a rematch needs a second player.
    await expect(new Player('Omar Leaves').join(code)).rejects.toMatchObject({ code: 403 });
    maya.room.send('rematch', {});
    await until(() => maya.errors.some((e) => e.code === 'notEnoughPlayers'));
  });

  it('lets the other two play on when one of three leaves', async () => {
    // A short clock keeps the round going if a flooding test client gets disconnected.
    OchnoRoom.turnMs = 400;
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const lin = new Player('Lin');
    maya.autoplay = omar.autoplay = true;
    const code = await maya.create();
    await omar.join(code);
    await lin.join(code);
    maya.room.send('start', START);
    await until(() => lin.view !== undefined);
    await lin.room.leave();

    await until(() => maya.lobby?.seats[2]?.left === true);
    await until(() => maya.views.some((m) => m.events.some((e) => e.type === 'playerLeft')));
    expect(maya.view!.players[2]!.left).toBe(true);
    expect(maya.view!.status).not.toBe('matchOver');
    // Nobody plays Lin's seat: the round goes on between Maya and Omar. (Watched on the
    // server: on a busy machine a test phone may drop and miss the last update.)
    const room = server.getRoomById<OchnoRoom>(code);
    await until(() => room.game!.status === 'roundOver', 30_000);
    expect(room.game!.round.hands[lin.id]).toEqual([]);
    const events = maya.views.flatMap((m) => m.events);
    const afterLeaving = events.slice(events.findIndex((e) => e.type === 'playerLeft'));
    const turns = afterLeaving.filter((e) => e.type === 'turnStarted');
    expect(turns.length).toBeGreaterThan(0);
    expect(turns.every((e) => e.type === 'turnStarted' && e.playerId !== lin.id)).toBe(true);
  }, 40_000);

  it('counts a disconnect that never comes back as leaving', async () => {
    OchnoRoom.reconnectSeconds = 0.5;
    const maya = new Player('Maya Drop');
    const omar = new Player('Omar Drop');
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);

    await omar.kill();
    await until(() => maya.lobby?.seats[1]?.connected === false);
    expect(maya.lobby!.seats[1]!.left).toBe(false);
    await until(() => maya.view?.status === 'matchOver');
    expect(maya.view!.matchWinnerId).toBe(maya.id);
    expect(maya.lobby!.seats[1]!.left).toBe(true);
    expect(code).toBeTruthy();
  });

  it('draws and passes for a player who runs out of time, then lets a bot take over', async () => {
    OchnoRoom.turnMs = 150;
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => maya.view !== undefined);
    const first = maya.views.at(-1)!;
    expect(first.clock).toMatchObject({ playerId: first.view.turnPlayerId, totalMs: 150 });

    // Nobody plays: each times out twice, then bots play both seats.
    await until(() => maya.lobby?.seats.every((s) => s.away === 'idle') === true);
    const autoDraws = maya.views
      .flatMap((m) => m.events)
      .filter((e) => e.type === 'cardsDrawn' && e.reason === 'draw');
    expect(autoDraws.length).toBeGreaterThanOrEqual(4);

    maya.room.send('resume', {});
    await until(() => maya.lobby?.seats[0]?.away === null);
    expect(maya.lobby?.seats[1]?.away).toBe('idle');
  });

  it('covers a dropped player with a bot and gives the seat back when they reconnect', async () => {
    OchnoRoom.turnMs = 150;
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    maya.autoplay = true;
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);

    const token = omar.room.reconnectionToken;
    await omar.kill();
    await until(() => maya.lobby?.seats[1]?.connected === false);
    // Omar's turn runs out while he is gone, so a bot plays for him.
    await until(() => maya.lobby?.seats[1]?.away === 'offline');

    const back = new Player('Omar');
    await back.reconnect(token);
    await until(() => maya.lobby?.seats[1]?.connected === true);
    expect(maya.lobby?.seats[1]?.away).toBeNull();
    await until(() => back.view !== undefined);
    expect(back.view!.you).toBe(omar.id);
    expect(back.view!.hand.length).toBeGreaterThan(0);
  });

  it('records only bots left playing at once, with the leaver last', async () => {
    const maya = new Player('Maya Alone');
    const code = await maya.create(3);
    maya.room.send('start', { ...START, fillWithBots: true });
    await until(() => maya.view !== undefined);
    await maya.room.leave();

    await eventually(async () => (await store.getMe(maya.id)).history[0]?.tableCode === code);
    const entry = (await store.getMe(maya.id)).history[0]!;
    expect(entry).toMatchObject({ won: false, placement: 3 });
    expect(entry.players.at(-1)).toMatchObject({ id: maya.id });
  });

  it('quick match seats players together and fills the rest with bots', async () => {
    OchnoRoom.quickFillMs = 400;
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.quick();
    expect(maya.lobby).toMatchObject({ mode: 'quick', status: 'lobby', hostId: '' });
    expect(maya.lobby!.fillInMs).toBeGreaterThan(0);
    expect(await omar.quick()).toBe(code);

    maya.room.send('start', START);
    await until(() => maya.errors.length === 1);
    expect(maya.errors[0]!.code).toBe('notQuickMatch');

    await until(() => maya.view !== undefined && omar.view !== undefined);
    expect(maya.lobby?.seats.map((s) => s.isBot)).toEqual([false, false, true, true]);

    // A started table is out of matchmaking.
    const lin = new Player('Lin');
    expect(await lin.quick()).not.toBe(code);
  });

  it('starts a rematch once everyone asks for one', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    maya.autoplay = omar.autoplay = true;
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', { ...START, fillWithBots: true });
    const room = server.getRoomById<OchnoRoom>(code);
    await until(() => room.game !== null);
    room.game!.rules.targetScore = 1; // the first round decides the match

    await until(() => maya.view?.status === 'matchOver' && omar.view?.status === 'matchOver');

    // The finished match is in both players' stats and history.
    await eventually(async () => (await store.getMe(maya.id)).stats.matchesPlayed === 1);
    const mayas = await store.getMe(maya.id);
    const omars = await store.getMe(omar.id);
    expect(mayas.stats.matchesWon + omars.stats.matchesWon).toBeLessThanOrEqual(1);
    expect(mayas.history[0]!.players).toHaveLength(4);
    expect(mayas.history[0]!.players.filter((p) => p.id === null)).toHaveLength(2);
    expect(mayas.history[0]!.tableCode).toBe(code);

    maya.room.send('rematch', {});
    await until(() => maya.lobby?.rematchVotes.length === 1);
    expect(maya.view!.status).toBe('matchOver');

    // Omar had timed out and a bot plays for him: asking for a rematch takes his seat back.
    room.seats[1]!.away = 'idle';
    omar.room.send('rematch', {});
    await until(() => maya.view?.status === 'playing' && maya.view.round === 1);
    expect(room.seats[1]!.away).toBeNull();
    expect(maya.view!.players.every((p) => p.score === 0)).toBe(true);
    expect(maya.view!.rules.targetScore).toBe(500);
  });

  it('shares emotes with the table and drops ones sent too fast', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.create();
    await omar.join(code);

    maya.room.send('emote', { emote: 'clap' });
    maya.room.send('emote', { emote: 'wow' }); // inside the cooldown
    maya.room.send('emote', { emote: 'gg' }); // an old text emote: not on the list any more
    omar.room.send('emote', { emote: 'laugh' });
    await until(() => omar.emotes.length === 2);
    await new Promise((r) => setTimeout(r, 100));

    expect(omar.emotes).toEqual([
      { playerId: maya.id, emote: 'clap' },
      { playerId: omar.id, emote: 'laugh' },
    ]);
    expect(maya.emotes).toHaveLength(2);
  });

  it('chats at the table, with a rate limit and the history for newcomers', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.create();
    await omar.join(code);
    await until(() => omar.chatHistory !== null);
    expect(omar.chatHistory).toEqual([]);

    maya.room.send('chat', { text: '  hello table  ' });
    maya.room.send('chat', { text: 'again' }); // inside 1.5 s
    maya.room.send('chat', { text: 'two\nlines' }); // invalid
    maya.room.send('chat', { text: 'x'.repeat(121) }); // invalid
    await until(() => omar.chat.length === 1 && maya.errors.length === 3);
    expect(omar.chat[0]).toMatchObject({ playerId: maya.id, name: 'Maya', text: 'hello table' });
    expect(typeof omar.chat[0]!.at).toBe('number');
    expect(maya.chat).toEqual(omar.chat);
    expect(maya.errors.map((e) => e.code).sort()).toEqual([
      'chatTooFast',
      'invalidMessage',
      'invalidMessage',
    ]);

    // Someone sitting down gets what was said so far.
    const lin = new Player('Lin');
    await lin.join(code);
    await until(() => lin.chatHistory !== null);
    expect(lin.chatHistory).toEqual(omar.chat);
  });

  it("doesn't deliver chat between players who blocked each other", async () => {
    const maya = new Player('Maya Chat Blocker');
    const omar = new Player('Omar Chat Blocked');
    const lin = new Player('Lin Chat');
    const code = await maya.create();
    await omar.join(code);
    await lin.join(code);
    // Blocked once already seated together.
    await store.block(maya.id, { playerId: omar.id, name: 'Omar' });

    omar.room.send('chat', { text: 'hi all' });
    maya.room.send('chat', { text: 'hi lin' });
    await until(() => lin.chat.length === 2);
    await new Promise((r) => setTimeout(r, 100));
    expect(maya.chat.map((m) => m.text)).toEqual(['hi lin']);
    expect(omar.chat.map((m) => m.text)).toEqual(['hi all']);

    // Nor in the history when one of them comes back.
    await omar.kill();
    const back = new Player('Omar Chat Blocked');
    await back.join(code);
    await until(() => back.chatHistory !== null);
    expect(back.chatHistory!.map((m) => m.text)).toEqual(['hi all']);
  });

  it('names tables and keeps quick match out of the room list', async () => {
    const maya = new Player('Maya');
    await maya.create(2, { visibility: 'public', roomName: 'Friday cards' });
    await until(() => maya.lobby !== null);
    expect(maya.lobby).toMatchObject({ visibility: 'public', name: 'Friday cards' });

    const omar = new Player('Omar');
    await omar.create(2);
    await until(() => omar.lobby !== null);
    expect(omar.lobby).toMatchObject({ visibility: 'private', name: "Omar's table" });

    const res = await api('/rooms?game=ochno', null);
    const list = RoomListResponse.parse(await res.json());
    expect(list.rooms.map((r) => r.name)).toEqual(['Friday cards']);
    expect((await api('/rooms?game=chess', null)).status).toBe(400);
  });

  it('shows profile photos at tables and in the online list, from the profile only', async () => {
    const url = 'https://photos.example/maya.jpg';
    const mayaId = devToken('Maya Photo').slice(4);
    await store.setPhotoUrl(mayaId, url);

    const maya = new Player('Maya Photo');
    const omar = new Player('Omar No Photo');
    const code = await maya.create(2, { photoUrl: 'https://evil.example/x.jpg' });
    await omar.join(code);
    await until(() => omar.lobby?.seats.length === 2);
    expect(omar.lobby!.seats.map((s) => s.photoUrl)).toEqual([url, null]);

    const online = await new Online('Omar No Photo').connect();
    const mayaOnline = await new Online('Maya Photo').connect();
    await until(() => online.list?.players.some((p) => p.name === 'Maya Photo') === true);
    expect(online.list!.players.find((p) => p.name === 'Maya Photo')!.photoUrl).toBe(url);
    mayaOnline.room.send('invite', { to: online.id, code, players: 2 });
    await until(() => online.invites.length === 1);
    expect(online.invites[0]!.from.photoUrl).toBe(url);
  });

  it('takes a JPEG profile photo, turns away anything else, and replaces the old one', async () => {
    const stored = new Map<string, Uint8Array>();
    const storage: PhotoStorage = {
      upload: async (userId, jpeg) => {
        const url = `https://photos.example/${userId}/${stored.size}.jpg`;
        stored.set(url, jpeg);
        return url;
      },
      remove: async (url) => void stored.delete(url),
    };
    const token = devToken('Photo Maya');
    const put = (image: string, t: string | null = token) =>
      api('/me/photo', t, { method: 'PUT', body: JSON.stringify({ image }) });
    const jpeg = (size: number) => {
      const bytes = Buffer.alloc(size, 7);
      bytes.set([0xff, 0xd8, 0xff, 0xe0]);
      return bytes.toString('base64');
    };

    expect((await put(jpeg(100), null)).status).toBe(401);
    // No storage configured (development): photos aren't available.
    expect((await put(jpeg(100))).status).toBe(503);
    setPhotoStorage(storage);

    expect((await put(jpeg(PHOTO_MAX_BYTES + 1))).status).toBe(413);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64');
    expect((await put(png)).status).toBe(415);
    expect((await put('not base64!')).status).toBe(400);
    expect(stored.size).toBe(0);

    let res = await put(`data:image/jpeg;base64,${jpeg(PHOTO_MAX_BYTES)}`);
    expect(res.status).toBe(200);
    const first = PhotoResponse.parse(await res.json()).photoUrl!;
    expect(stored.has(first)).toBe(true);
    expect(MeResponse.parse(await (await api('/me', token)).json()).photoUrl).toBe(first);

    res = await put(jpeg(2000));
    const second = PhotoResponse.parse(await res.json()).photoUrl!;
    await until(() => !stored.has(first));
    expect([...stored.keys()]).toEqual([second]);

    res = await api('/me/photo', token, { method: 'DELETE' });
    expect(PhotoResponse.parse(await res.json())).toEqual({ photoUrl: null });
    await until(() => stored.size === 0);
    expect(MeResponse.parse(await (await api('/me', token)).json()).photoUrl).toBeNull();
  });

  it('keeps blocked players apart, at private tables and in quick match', async () => {
    const maya = new Player('Maya Blocker');
    const omar = new Player('Omar Blocked');
    const code = await maya.create();
    await omar.join(code);
    await until(() => maya.lobby?.seats.length === 2);
    await store.block(maya.id, { playerId: omar.id, name: 'Omar' });
    await omar.room.leave();
    await until(() => maya.lobby?.seats.length === 1);

    const again = new Player('Omar Blocked');
    await expect(again.join(code)).rejects.toMatchObject({ code: JOIN_BLOCKED });

    OchnoRoom.quickFillMs = 60_000;
    const quickMaya = new Player('Maya Blocker');
    const quickCode = await quickMaya.quick();
    const quickOmar = new Player('Omar Blocked');
    await expect(quickOmar.quick()).rejects.toMatchObject({ code: JOIN_BLOCKED });
    expect(quickCode).toBeTruthy();
  });

  it('serves the account API to signed-in players only', async () => {
    const me = devToken('Api Maya');
    const meId = me.slice(4);
    const other = devToken('Api Omar').slice(4);

    expect((await api('/me', null)).status).toBe(401);
    expect((await api('/me', 'dev:nope')).status).toBe(401);

    let res = await api('/me', me, {
      method: 'PUT',
      body: JSON.stringify({ displayName: 'Maya' }),
    });
    expect(res.status).toBe(200);
    res = await api('/me', me, { method: 'PUT', body: JSON.stringify({ displayName: '' }) });
    expect(res.status).toBe(400);

    res = await api('/me/blocks', me, {
      method: 'POST',
      body: JSON.stringify({ playerId: other, name: 'Omar' }),
    });
    expect(res.status).toBe(200);
    res = await api('/me/blocks', me, {
      method: 'POST',
      body: JSON.stringify({ playerId: 'bot:2', name: 'Zoe' }),
    });
    expect(res.status).toBe(400);
    res = await api('/reports', me, {
      method: 'POST',
      body: JSON.stringify({
        playerId: other,
        name: 'Omar',
        tableCode: 'ABC234',
        reason: 'cheating',
      }),
    });
    expect(res.status).toBe(200);

    const body = MeResponse.parse(await (await api('/me', me)).json());
    expect(body).toMatchObject({
      id: meId,
      displayName: 'Maya',
      blocked: [{ id: other, name: 'Omar' }],
    });

    expect((await api(`/me/blocks/${other}`, me, { method: 'DELETE' })).status).toBe(200);
    expect((await api('/me', me, { method: 'DELETE' })).status).toBe(200);
    const gone = MeResponse.parse(await (await api('/me', me)).json());
    expect(gone).toMatchObject({ displayName: null, blocked: [] });

    const page = await api('/account/delete', null);
    expect(page.headers.get('content-type')).toMatch(/text\/html/);
    expect(await page.text()).toMatch(/Delete account/);
  });

  it('takes only the first catch when two players catch at once', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const lin = new Player('Lin');
    const code = await maya.create();
    await omar.join(code);
    await lin.join(code);
    maya.room.send('start', START);
    await until(() => [maya, omar, lin].every((p) => p.view !== undefined));

    // Maya is down to one card and forgot to call.
    const game = server.getRoomById<OchnoRoom>(code).game!;
    game.round.hands[maya.id] = game.round.hands[maya.id]!.slice(0, 1);
    game.round.ochnoVulnerable = maya.id;

    omar.room.send('catchOchno', { targetId: maya.id });
    lin.room.send('catchOchno', { targetId: maya.id });
    await until(() => omar.errors.length + lin.errors.length === 1);
    await until(() => maya.views.some((m) => m.events.some((e) => e.type === 'ochnoCaught')));

    const caught = maya.views.flatMap((m) => m.events).filter((e) => e.type === 'ochnoCaught');
    expect(caught).toHaveLength(1);
    expect([...omar.errors, ...lin.errors].map((e) => e.code)).toEqual(['cannotCatch']);
    expect(maya.view!.hand).toHaveLength(3);
  });
});
