import { createHash } from 'node:crypto';

import { ColyseusSDK, type Room as ClientRoom } from '@colyseus/sdk';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { createRandom } from '@ochno/engine';
import {
  chooseBotAction,
  HOME_PROGRESS,
  LAST_TRACK_PROGRESS,
  movableTokens,
  type LudoState,
} from '@ochno/ludo';
import {
  LUDO_QUICK_ROOM_NAME,
  LUDO_ROOM_NAME,
  LUDO_TURN_SECONDS,
  PRESENCE_ROOM_NAME,
  PROTOCOL_VERSION,
  QUICK_FILL_SECONDS,
  QUICK_ROOM_NAME,
  RoomListResponse,
  type ErrorMessage,
  type GameId,
  type InviteMessage,
  type LobbyState,
  type LudoStartMessage,
  type LudoStateMessage,
  type LudoView,
  type OnlineList,
  type WelcomeMessage,
} from '@ochno/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import app from '../src/app.config';
import { LudoRoom } from '../src/rooms/LudoRoom';
import { OchnoRoom, RECONNECT_SECONDS } from '../src/rooms/OchnoRoom';
import { openLocalDatabase, setStore, SqlStore } from '../src/store';

function devToken(name: string): string {
  const h = createHash('sha256').update(name).digest('hex');
  return `dev:${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const ENDPOINT = 'ws://127.0.0.1:2568';
const HTTP = 'http://127.0.0.1:2568';

async function roomList(game: string) {
  const res = await fetch(`${HTTP}/rooms?game=${game}`);
  return RoomListResponse.parse(await res.json()).rooms;
}
const START: LudoStartMessage = { fillWithBots: false, botLevel: 'normal' };

async function until(check: () => boolean, timeoutMs = 10_000) {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting');
    await new Promise((r) => setTimeout(r, 10));
  }
}

async function eventually(check: () => Promise<boolean>, timeoutMs = 10_000) {
  const started = Date.now();
  while (!(await check())) {
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting');
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** A phone at a Ludo (or Ochno) table. */
class Player {
  sdk = new ColyseusSDK(ENDPOINT);
  room!: ClientRoom;
  id = '';
  code = '';
  lobby: LobbyState | null = null;
  states: LudoStateMessage[] = [];
  errors: ErrorMessage[] = [];
  autoplay = false;
  private random = createRandom(11);

  constructor(readonly name: string) {
    this.sdk.auth.token = devToken(name);
  }

  get view(): LudoView | undefined {
    return this.states.at(-1)?.view;
  }

  get myTurn(): boolean {
    const v = this.view;
    return v?.status === 'playing' && v.players[v.turn]?.id === this.id;
  }

  async create(players?: number, extra: Record<string, unknown> = {}) {
    this.attach(await this.sdk.create(LUDO_ROOM_NAME, { ...this.joinOptions(players), ...extra }));
    await until(() => this.code !== '' && this.lobby !== null);
    return this.code;
  }

  async join(code: string) {
    this.attach(await this.sdk.joinById(code, this.joinOptions()));
    await until(() => this.code !== '');
  }

  async quick(players: number, roomName = LUDO_QUICK_ROOM_NAME, goal?: 2 | 4) {
    const options = { ...this.joinOptions(players), maxClients: players };
    this.attach(await this.sdk.joinOrCreate(roomName, goal ? { ...options, goal } : options));
    await until(() => this.code !== '' && this.lobby !== null);
    return this.code;
  }

  roll() {
    this.room.send('roll', { stateVersion: this.view!.version });
  }

  /** Like the app being killed: the connection drops and nothing retries. */
  async kill() {
    this.room.reconnection.enabled = false;
    await this.room.leave(false);
  }

  move(token: number) {
    this.room.send('move', { stateVersion: this.view!.version, token });
  }

  private joinOptions(players?: number) {
    return { protocolVersion: PROTOCOL_VERSION, displayName: this.name, players };
  }

  private attach(room: ClientRoom) {
    this.room = room;
    room.onMessage('welcome', (m: WelcomeMessage) => {
      this.id = m.playerId;
      this.code = m.code;
    });
    room.onMessage('lobby', (m: LobbyState) => (this.lobby = m));
    room.onMessage('error', (m: ErrorMessage) => this.errors.push(m));
    room.onMessage('emote', () => {});
    room.onMessage('chat', () => {});
    room.onMessage('chatHistory', () => {});
    room.onMessage('state', (m: LudoStateMessage) => {
      this.states.push(m);
      if (this.autoplay && this.myTurn) this.play(m.view);
    });
  }

  /** Plays like a normal bot, through the real protocol. */
  private play(view: LudoView) {
    const action = chooseBotAction(
      { ...view, rng: 0 } as LudoState,
      this.id,
      'normal',
      this.random,
    );
    if (action?.type === 'roll') this.roll();
    else if (action?.type === 'move') this.move(action.token);
  }
}

class Online {
  sdk = new ColyseusSDK(ENDPOINT);
  room!: ClientRoom;
  list: OnlineList | null = null;
  invites: InviteMessage[] = [];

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
    this.room.onMessage('inviteUpdate', () => {});
    this.room.onMessage('inviteGone', () => {});
    await until(() => this.list !== null);
    return this;
  }

  gameOf(name: string): GameId | null | undefined {
    return this.list?.players.find((p) => p.name === name)?.game;
  }
}

describe('Ludo server', () => {
  let server: ColyseusTestServer;
  let store: SqlStore;

  beforeAll(async () => {
    store = new SqlStore(await openLocalDatabase(), { localAccounts: true });
    setStore(store);
    LudoRoom.botSpeed = 0.005;
    OchnoRoom.botSpeed = 0.005;
    server = await boot(app);
  });
  afterAll(async () => {
    await server.shutdown();
  });
  afterEach(async () => {
    await server.cleanup();
    LudoRoom.turnMs = LUDO_TURN_SECONDS * 1000;
    LudoRoom.quickFillMs = QUICK_FILL_SECONDS * 1000;
    LudoRoom.reconnectSeconds = RECONNECT_SECONDS;
    OchnoRoom.quickFillMs = QUICK_FILL_SECONDS * 1000;
  });

  it('ends a two-player match when one leaves: the other wins, the leaver places last', async () => {
    const maya = new Player('Maya Stays');
    const omar = new Player('Omar Leaves');
    const code = await maya.create(2);
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);
    await omar.room.leave();

    await until(() => maya.view?.status === 'over');
    expect(maya.view).toMatchObject({ winner: maya.id, out: [omar.id], ranking: [maya.id] });
    expect(maya.states.at(-1)!.events.map((e) => e.type)).toEqual(['playerLeft', 'matchWon']);
    expect(maya.states.at(-1)!.clock).toBeNull();
    await until(() => maya.lobby?.seats[1]?.left === true);

    await eventually(async () => (await store.getMe(omar.id)).history[0]?.tableCode === code);
    expect((await store.getMe(omar.id)).history[0]).toMatchObject({ won: false, placement: 2 });
    expect((await store.getMe(maya.id)).history[0]).toMatchObject({ won: true, placement: 1 });
    await expect(new Player('Omar Leaves').join(code)).rejects.toMatchObject({ code: 403 });
  });

  it('lets the other two race on when one of three leaves', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const lin = new Player('Lin');
    maya.autoplay = omar.autoplay = true;
    const code = await maya.create(3);
    await omar.join(code);
    await lin.join(code);
    maya.room.send('start', START);
    await until(() => lin.view !== undefined);
    await lin.room.leave();

    await until(() => maya.view?.out.includes(lin.id) === true);
    expect(maya.view!.status).toBe('playing');
    expect(maya.view!.tokens[lin.id]).toEqual([-1, -1, -1, -1]);
    expect(maya.lobby?.seats[2]).toMatchObject({ left: true, away: null });
    // Turns keep going round Maya and Omar only.
    const before = maya.states.length;
    await until(() => maya.states.length > before + 6);
    const turns = maya.states.slice(before).flatMap((m) => m.events);
    expect(turns.some((e) => e.type === 'turnStarted' && e.playerId === lin.id)).toBe(false);
    expect(code).toBeTruthy();
  });

  it('counts a disconnect that never comes back as leaving', async () => {
    LudoRoom.reconnectSeconds = 0.5;
    const maya = new Player('Maya Drop');
    const omar = new Player('Omar Drop');
    const code = await maya.create(2);
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);

    await omar.kill();
    await until(() => maya.lobby?.seats[1]?.connected === false);
    expect(maya.lobby!.seats[1]!.left).toBe(false);
    await until(() => maya.view?.status === 'over');
    expect(maya.view!.winner).toBe(maya.id);
    expect(maya.lobby!.seats[1]!.left).toBe(true);
    expect(code).toBeTruthy();
  });

  it('lists public tables in the room list, with their seats and status', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const lin = new Player('Lin');
    const open = await maya.create(4, { visibility: 'public' });
    await omar.join(open);
    const hidden = await lin.create(2);
    await until(() => maya.lobby?.seats.length === 2);
    expect(maya.lobby).toMatchObject({ visibility: 'public', name: "Maya's table" });

    let rooms = await roomList('ludo');
    expect(rooms).toEqual([
      {
        code: open,
        game: 'ludo',
        name: "Maya's table",
        host: { name: 'Maya', avatar: null, photoUrl: null },
        players: 2,
        maxPlayers: 4,
        goal: 4,
        domino: null,
        status: 'lobby',
      },
    ]);
    expect(rooms.some((r) => r.code === hidden)).toBe(false);
    expect(await roomList('ochno')).toEqual([]);

    // A second public table: still in the lobby, so it comes before the started one.
    const sara = new Player('Sara');
    const waiting = await sara.create(2, { visibility: 'public', roomName: 'Sara plays' });
    maya.room.send('start', { ...START, fillWithBots: true });
    await until(() => maya.view !== undefined);
    await eventually(async () => (await roomList('ludo'))[1]?.status === 'playing');
    rooms = await roomList('ludo');
    expect(rooms.map((r) => [r.code, r.status, r.players])).toEqual([
      [waiting, 'lobby', 1],
      [open, 'playing', 4],
    ]);
    // A started table turns newcomers away.
    await expect(new Player('Nour').join(open)).rejects.toMatchObject({ code: 403 });
  });

  it('starts a private table with bots and sends the whole board, minus the dice seed', async () => {
    const maya = new Player('Maya');
    await maya.create(4);
    expect(maya.lobby).toMatchObject({ game: 'ludo', mode: 'private', hostId: maya.id });
    maya.room.send('start', { ...START, fillWithBots: true });
    await until(() => maya.view !== undefined);

    expect(maya.lobby?.seats.map((s) => s.isBot)).toEqual([false, true, true, true]);
    const first = maya.states[0]!;
    expect(first.view.players).toHaveLength(4);
    expect(first.view).not.toHaveProperty('rng');
    expect(first.events).toEqual([
      { type: 'turnStarted', playerId: first.view.players[first.view.turn]!.id },
    ]);
    expect(
      Object.values(first.view.tokens)
        .flat()
        .every((t) => t === -1),
    ).toBe(true);

    // Bots play their turns on their own (Maya plays hers, in case she goes first).
    maya.autoplay = true;
    if (maya.myTurn) maya.roll();
    await until(() =>
      maya.states.some((m) => m.events.some((e) => e.type === 'rolled' && e.playerId !== maya.id)),
    );
    expect(maya.states.every((m) => !('rng' in m.view))).toBe(true);
  });

  it('rolls and moves for a person, and rejects moves on an old board', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.create(2);
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => maya.view !== undefined && omar.view !== undefined);

    const room = server.getRoomById<LudoRoom>(code);
    const turn = maya.myTurn ? maya : omar;
    const other = turn === maya ? omar : maya;
    expect(turn.states.at(-1)!.clock).toMatchObject({
      playerId: turn.id,
      totalMs: LudoRoom.turnMs,
    });

    // Out of turn, and from an old board.
    other.roll();
    await until(() => other.errors.length === 1);
    expect(other.errors[0]!.code).toBe('notYourTurn');
    const before = turn.states.length;
    turn.room.send('roll', { stateVersion: turn.view!.version + 5 });
    await until(() => turn.errors.length === 1 && turn.states.length === before + 1);
    expect(turn.errors[0]!.code).toBe('staleState');
    expect(turn.states.at(-1)!.events).toEqual([]);
    turn.move(0);
    await until(() => turn.errors.length === 2);
    expect(turn.errors[1]!.code).toBe('mustRoll');

    // Every token out on the track, so any roll can move.
    room.game!.tokens[turn.id] = [0, 5, 10, 15];
    turn.roll();
    await until(() => turn.view?.phase === 'move');
    const rolled = turn.states.at(-1)!;
    expect(rolled.events).toEqual([{ type: 'rolled', playerId: turn.id, value: rolled.view.dice }]);
    // A fresh clock for the move.
    expect(rolled.clock).toMatchObject({ playerId: turn.id });
    expect(rolled.clock!.msLeft).toBeGreaterThan(LudoRoom.turnMs - 1000);

    const token = movableTokens(rolled.view.tokens[turn.id]!, rolled.view.dice!)[0]!;
    turn.move(token);
    await until(() => other.states.some((m) => m.events.some((e) => e.type === 'moved')));
    const moved = other.states.flatMap((m) => m.events).find((e) => e.type === 'moved');
    expect(moved).toMatchObject({
      playerId: turn.id,
      token,
      to: [0, 5, 10, 15][token]! + rolled.view.dice!,
    });
  });

  it('rolls and moves for a person who runs out of time, then lets a bot take over', async () => {
    LudoRoom.turnMs = 150;
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.create(2);
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => maya.view !== undefined);
    expect(maya.states[0]!.clock).toMatchObject({ totalMs: 150 });

    // Nobody plays: the server rolls for them, and after two idle turns each, bots play.
    await until(() => maya.lobby?.seats.every((s) => s.away === 'idle') === true);
    const rolls = maya.states.flatMap((m) => m.events).filter((e) => e.type === 'rolled');
    expect(rolls.length).toBeGreaterThanOrEqual(4);

    maya.room.send('resume', {});
    await until(() => maya.lobby?.seats[0]?.away === null);
    expect(maya.lobby?.seats[1]?.away).toBe('idle');
  });

  it('quick match fills a two-seat table with a bot and starts', async () => {
    LudoRoom.quickFillMs = 300;
    const maya = new Player('Maya');
    await maya.quick(2);
    expect(maya.lobby).toMatchObject({ game: 'ludo', mode: 'quick', maxPlayers: 2, hostId: '' });
    expect(maya.lobby!.fillInMs).toBeGreaterThan(0);
    await until(() => maya.view !== undefined);
    expect(maya.lobby?.seats.map((s) => s.isBot)).toEqual([false, true]);
    expect(maya.view!.players).toHaveLength(2);
  });

  it('plays to the goal the table was made with, and quick match pairs equal goals', async () => {
    LudoRoom.quickFillMs = 60_000;
    const maya = new Player('Maya');
    const code = await maya.create(2, { goal: 2 });
    expect(maya.lobby!.goal).toBe(2);
    maya.room.send('start', { fillWithBots: true, botLevel: 'normal' });
    await until(() => maya.view !== undefined);
    expect(maya.view!.rules.goal).toBe(2);
    expect(code).toBeTruthy();

    const omar = new Player('Omar');
    const lin = new Player('Lin');
    const sam = new Player('Sam');
    const quick2 = await omar.quick(3, LUDO_QUICK_ROOM_NAME, 2);
    const quick4 = await lin.quick(3, LUDO_QUICK_ROOM_NAME, 4);
    expect(quick4).not.toBe(quick2);
    expect(omar.lobby!.goal).toBe(2);
    expect(lin.lobby!.goal).toBe(4);
    expect(await sam.quick(3, LUDO_QUICK_ROOM_NAME, 2)).toBe(quick2);
  });

  it('keeps Ochno and Ludo quick matches apart', async () => {
    LudoRoom.quickFillMs = 60_000;
    OchnoRoom.quickFillMs = 60_000;
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const lin = new Player('Lin');
    const ludo = await maya.quick(3);
    const ochno = await omar.quick(3, QUICK_ROOM_NAME);
    expect(ochno).not.toBe(ludo);
    expect(omar.lobby!.game).toBe('ochno');
    expect(await lin.quick(3)).toBe(ludo);
    expect(lin.lobby!.game).toBe('ludo');
  });

  it('plays a match to the end, records it, and starts a rematch', async () => {
    const maya = new Player('Maya');
    const code = await maya.create(2);
    maya.room.send('start', { ...START, fillWithBots: true, botLevel: 'easy' });
    await until(() => maya.view !== undefined);

    // Skip ahead: everyone has one token left to bring home.
    const game = server.getRoomById<LudoRoom>(code).game!;
    for (const id of Object.keys(game.tokens))
      game.tokens[id] = [HOME_PROGRESS, HOME_PROGRESS, HOME_PROGRESS, LAST_TRACK_PROGRESS];
    maya.autoplay = true;
    if (maya.myTurn) maya.roll();
    await until(() => maya.view?.status === 'over', 30_000);

    const last = maya.states.at(-1)!;
    expect(last.clock).toBeNull();
    expect(last.events.some((e) => e.type === 'matchWon')).toBe(true);
    expect(maya.errors.filter((e) => e.code !== 'staleState')).toEqual([]);

    await eventually(async () => (await store.getMe(maya.id)).history[0]?.tableCode === code);
    const me = await store.getMe(maya.id);
    const won = last.view.winner === maya.id;
    expect(me.history[0]).toMatchObject({ won, placement: won ? 1 : 2, score: won ? 1 : 0 });
    expect(me.history[0]!.players).toHaveLength(2);

    maya.autoplay = false;
    maya.room.send('rematch', {});
    await until(() => maya.view?.status === 'playing');
    expect(
      Object.values(maya.view!.tokens)
        .flat()
        .every((t) => t === -1),
    ).toBe(true);
  });

  it('shows which game people play in the online list, and invites say which game', async () => {
    const maya = await new Online('Maya').connect();
    const omar = await new Online('Omar').connect();
    await until(() => maya.gameOf('Omar') === null && omar.gameOf('Maya') === null);

    omar.room.send('status', { status: 'playing', game: 'ludo' });
    await until(() => maya.gameOf('Omar') === 'ludo');
    expect(maya.list!.players[0]!.status).toBe('playing');
    omar.room.send('status', { status: 'menu', game: 'ludo' });
    await until(() => maya.gameOf('Omar') === null);

    maya.room.send('invite', { to: omar.id, code: 'ABC234', players: 2, game: 'ludo' });
    await until(() => omar.invites.length === 1);
    expect(omar.invites[0]).toMatchObject({ code: 'ABC234', players: 2, game: 'ludo' });
    // Older apps don't say: their invites are to Ochno.
    const lin = await new Online('Lin').connect();
    lin.room.send('invite', { to: omar.id, code: 'ABC236', players: 3 });
    await until(() => omar.invites.length === 2);
    expect(omar.invites[1]).toMatchObject({ code: 'ABC236', game: 'ochno' });
  });
});
