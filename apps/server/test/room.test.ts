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
  PRESENCE_ROOM_NAME,
  PROTOCOL_VERSION,
  QUICK_FILL_SECONDS,
  QUICK_ROOM_NAME,
  ROOM_NAME,
  TURN_SECONDS,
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
import { OchnoRoom } from '../src/rooms/OchnoRoom';
import { PresenceRoom } from '../src/rooms/PresenceRoom';
import { openLocalDatabase, setStore, SqlStore } from '../src/store';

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

  async create(players?: number) {
    this.attach(await this.sdk.create(ROOM_NAME, this.joinOptions(players)));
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
    room.onMessage('state', (m: StateMessage) => {
      this.views.push(m);
      if (this.autoplay) this.move(m.view);
    });
  }

  /** Plays like a normal-level bot, through the real protocol. */
  private move(view: PlayerView) {
    const action = chooseBotAction(view, 'normal', this.random);
    if (!action || action.type === 'nextRound') return;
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
    server = await boot(app);
  });
  afterAll(async () => {
    await server.shutdown();
  });
  afterEach(async () => {
    await server.cleanup();
    OchnoRoom.turnMs = TURN_SECONDS * 1000;
    OchnoRoom.quickFillMs = QUICK_FILL_SECONDS * 1000;
    PresenceRoom.inviteMs = INVITE_SECONDS * 1000;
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

  it('lets a bot take over when a player leaves mid-game', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    maya.autoplay = true;
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);
    await omar.room.leave();

    await until(() => maya.lobby?.seats[1]?.away === 'left');
    await until(() => roundOver(maya), 30_000);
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

  it('lets a player who left rejoin their seat with the table code', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);
    await omar.room.leave();
    await until(() => maya.lobby?.seats[1]?.away === 'left');

    const again = new Player('Omar');
    await again.join(code);
    await until(() => maya.lobby?.seats[1]?.away === null);
    await until(() => again.view !== undefined);
    expect(again.view!.you).toBe(omar.id);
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

    maya.room.send('emote', { emote: 'gg' });
    maya.room.send('emote', { emote: 'wow' }); // inside the cooldown
    maya.room.send('emote', { emote: 'shout in caps' }); // not a preset
    omar.room.send('emote', { emote: 'haha' });
    await until(() => omar.emotes.length === 2);
    await new Promise((r) => setTimeout(r, 100));

    expect(omar.emotes).toEqual([
      { playerId: maya.id, emote: 'gg' },
      { playerId: omar.id, emote: 'haha' },
    ]);
    expect(maya.emotes).toHaveLength(2);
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
