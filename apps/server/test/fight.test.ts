import { createHash } from 'node:crypto';

import { ColyseusSDK, type Room as ClientRoom } from '@colyseus/sdk';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import {
  NO_INPUT,
  packInput,
  unpackFight,
  type FighterInput,
  type FightEvent,
  type Fighter,
  type FightState,
} from '@ochno/fight';
import {
  CATFIGHT_QUICK_ROOM_NAME,
  FIGHT_QUICK_ROOM_NAME,
  FIGHT_ROOM_NAME,
  LUDO_QUICK_ROOM_NAME,
  PROTOCOL_VERSION,
  QUICK_FILL_SECONDS,
  QUICK_ROOM_NAME,
  RoomListResponse,
  type ErrorMessage,
  type FightStartMessage,
  type FightStateMessage,
  type LobbyState,
  type WelcomeMessage,
} from '@ochno/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import app from '../src/app.config';
import { FightRoom } from '../src/rooms/FightRoom';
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
const START: FightStartMessage = { fillWithBots: false, botLevel: 'normal' };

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

/** A phone at a fight table. */
class Player {
  sdk = new ColyseusSDK(ENDPOINT);
  room!: ClientRoom;
  id = '';
  code = '';
  lobby: LobbyState | null = null;
  states: FightStateMessage[] = [];
  errors: ErrorMessage[] = [];

  constructor(
    readonly name: string,
    readonly fighter?: Fighter,
  ) {
    this.sdk.auth.token = devToken(name);
  }

  get view(): FightState | undefined {
    const last = this.states.at(-1);
    return last && unpackFight(last.fight);
  }

  get events(): FightEvent[] {
    return this.states.flatMap((m) => m.events);
  }

  me(view = this.view) {
    return view?.fighters.find((f) => f.id === this.id);
  }

  async create(extra: Record<string, unknown> = {}) {
    this.attach(await this.sdk.create(FIGHT_ROOM_NAME, { ...this.joinOptions(), ...extra }));
    await until(() => this.code !== '' && this.lobby !== null);
    return this.code;
  }

  async join(code: string) {
    this.attach(await this.sdk.joinById(code, this.joinOptions()));
    await until(() => this.code !== '' && this.lobby !== null);
  }

  async quick(roomName = FIGHT_QUICK_ROOM_NAME, players = 2) {
    const options = { ...this.joinOptions(), players, maxClients: players };
    this.attach(await this.sdk.joinOrCreate(roomName, options));
    await until(() => this.code !== '' && this.lobby !== null);
    return this.code;
  }

  private n = 0;

  /** Plays `frames` frames of input; a press is only in the first. */
  play(input: Partial<FighterInput>, frames = 1) {
    const list = Array.from({ length: frames }, (_, i) =>
      packInput({ ...NO_INPUT, ...input, press: i === 0 ? (input.press ?? null) : null }),
    );
    this.room.send('input', { n: this.n + 1, frames: list });
    this.n += frames;
  }

  async kill() {
    this.room.reconnection.enabled = false;
    await this.room.leave(false);
  }

  private joinOptions() {
    const options = { protocolVersion: PROTOCOL_VERSION, displayName: this.name };
    return this.fighter ? { ...options, fighter: this.fighter } : options;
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
    room.onMessage('state', (m: FightStateMessage) => this.states.push(m));
  }
}

describe('Fight server', () => {
  let server: ColyseusTestServer;
  let store: SqlStore;

  beforeAll(async () => {
    store = new SqlStore(await openLocalDatabase(), { localAccounts: true });
    setStore(store);
    server = await boot(app);
  });
  afterAll(async () => {
    await server.shutdown();
  });
  afterEach(async () => {
    await server.cleanup();
    FightRoom.timeScale = 1;
    FightRoom.quickFillMs = QUICK_FILL_SECONDS * 1000;
    FightRoom.reconnectSeconds = RECONNECT_SECONDS;
    LudoRoom.quickFillMs = QUICK_FILL_SECONDS * 1000;
    OchnoRoom.quickFillMs = QUICK_FILL_SECONDS * 1000;
  });

  it('starts a private table with a bot and runs the fight: countdown, then fighting', async () => {
    const maya = new Player('Maya', 'dudu');
    await maya.create();
    expect(maya.lobby).toMatchObject({
      game: 'fight',
      goal: null,
      mode: 'private',
      maxPlayers: 2,
      hostId: maya.id,
    });
    maya.room.send('start', { ...START, fillWithBots: true });
    await until(() => maya.view !== undefined);

    expect(maya.lobby?.seats.map((s) => s.isBot)).toEqual([false, true]);
    expect(maya.lobby?.status).toBe('playing');
    const first = maya.states[0]!;
    const start = unpackFight(first.fight);
    expect(start.phase).toBe('countdown');
    expect(first.events).toEqual([{ type: 'roundStarting', round: 1 }]);
    expect(start.fighters.map((f) => [f.id, f.fighter])).toEqual([
      [maya.id, 'dudu'],
      [maya.lobby!.seats[1]!.id, 'bubu'],
    ]);

    // Time moves on without events too, then the round starts.
    await until(() => maya.states.length >= 5);
    expect(maya.view!.frame).toBeGreaterThan(0);
    await until(() => maya.view?.phase === 'fighting', 5000);
    expect(maya.events).toContainEqual({ type: 'roundStarted', round: 1 });
    // The random seed stays on the server.
    expect(maya.view!.rng).toBe(0);
  });

  it('plays the frames people send, and says which ones it has played', async () => {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.create();
    await omar.join(code);
    FightRoom.timeScale = 4;
    maya.room.send('start', START);
    await until(() => maya.view?.phase === 'fighting' && omar.view?.phase === 'fighting');
    FightRoom.timeScale = 1;

    // Maya walks over (towards +x) until she reaches Omar, then punches.
    const from = maya.me()!.x;
    await until(() => {
      maya.play({ mx: 0.7 }, 2);
      const [a, b] = maya.view!.fighters;
      return Math.hypot(a.x - b.x, a.z - b.z) < 1.3;
    });
    expect(maya.me()!.x).toBeGreaterThan(from + 0.5);
    maya.play({ press: 'punch' }, 4);
    await until(() => omar.events.some((e) => e.type === 'hit'));
    expect(omar.events).toContainEqual({ type: 'attack', who: 0, move: 'jab', serial: 1 });
    const hit = omar.events.find((e) => e.type === 'hit');
    expect(hit).toMatchObject({ who: 0, move: 'jab' });
    expect(omar.me()!.hp).toBeLessThan(100);

    // Holding guard.
    await until(() => {
      omar.play({ guard: true }, 2);
      return omar.me()?.action === 'guard';
    });
    expect(maya.states.at(-1)!.ack[0]).toBeGreaterThan(4);

    // Nonsense is dropped without an answer.
    maya.room.send('input', { n: 1, frames: [[0, 0, 0, 99]] });
    maya.room.send('input', {});
    await new Promise((r) => setTimeout(r, 100));
    expect(maya.errors).toEqual([]);
    expect(maya.lobby!.seats.every((s) => s.away === null)).toBe(true);
  });

  it('gives the host their character, and the other player the other one when both want it', async () => {
    const maya = new Player('Maya', 'bubu');
    const omar = new Player('Omar', 'bubu');
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);
    expect(omar.view!.fighters.map((f) => [f.id, f.fighter])).toEqual([
      [maya.id, 'bubu'],
      [omar.id, 'dudu'],
    ]);
  });

  it('the cat fight is the same fight at its own tables', async () => {
    FightRoom.quickFillMs = 60_000;
    const maya = new Player('Maya Cat', 'bubu');
    const omar = new Player('Omar Cat', 'dudu');
    const sam = new Player('Sam Bear', 'dudu');
    const bears = await sam.quick();
    const cats = await maya.quick(CATFIGHT_QUICK_ROOM_NAME);
    expect(cats).not.toBe(bears);
    expect(maya.lobby).toMatchObject({ game: 'catfight', mode: 'quick', maxPlayers: 2 });
    expect(await omar.quick(CATFIGHT_QUICK_ROOM_NAME)).toBe(cats);
    await until(() => maya.view !== undefined);
    expect(maya.view!.fighters.map((f) => f.fighter)).toEqual(['bubu', 'dudu']);
  });

  it('quick match fills the second seat with a bot, and fight quick tables stay apart', async () => {
    FightRoom.quickFillMs = 300;
    const maya = new Player('Maya', 'bubu');
    await maya.quick();
    expect(maya.lobby).toMatchObject({ game: 'fight', mode: 'quick', maxPlayers: 2, hostId: '' });
    expect(maya.lobby!.fillInMs).toBeGreaterThan(0);
    await until(() => maya.view !== undefined);
    expect(maya.lobby?.seats.map((s) => s.isBot)).toEqual([false, true]);
    expect(maya.view!.fighters.map((f) => f.fighter)).toEqual(['bubu', 'dudu']);

    // Two people: the table starts as soon as the second sits down.
    FightRoom.quickFillMs = 60_000;
    LudoRoom.quickFillMs = 60_000;
    OchnoRoom.quickFillMs = 60_000;
    const omar = new Player('Omar');
    const lin = new Player('Lin');
    const sam = new Player('Sam');
    const ludo = await lin.quick(LUDO_QUICK_ROOM_NAME);
    const ochno = await sam.quick(QUICK_ROOM_NAME);
    const fight = await omar.quick();
    expect(new Set([ludo, ochno, fight]).size).toBe(3);
    expect(omar.lobby!.game).toBe('fight');
    const nour = new Player('Nour');
    expect(await nour.quick()).toBe(fight);
    await until(() => omar.view !== undefined);
    expect(omar.lobby!.seats.map((s) => s.isBot)).toEqual([false, false]);
  });

  it('ends the match when a player leaves: the other wins by forfeit, and it is recorded', async () => {
    const maya = new Player('Maya Stays');
    const omar = new Player('Omar Leaves');
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);
    await omar.room.leave();

    await until(() => maya.view?.phase === 'over');
    expect(maya.view).toMatchObject({ winner: maya.id, out: omar.id });
    expect(maya.states.at(-1)!.events).toEqual([
      { type: 'playerLeft', playerId: omar.id },
      { type: 'matchWon', playerId: maya.id, reason: 'forfeit' },
    ]);
    await until(() => maya.lobby?.seats[1]?.left === true);

    await eventually(async () => (await store.getMe(omar.id)).history[0]?.tableCode === code);
    expect((await store.getMe(omar.id)).history[0]).toMatchObject({ won: false, placement: 2 });
    expect((await store.getMe(maya.id)).history[0]).toMatchObject({
      won: true,
      placement: 1,
      score: 1,
    });
    await expect(new Player('Omar Leaves').join(code)).rejects.toMatchObject({ code: 403 });
  });

  it('lets a bot fight for a dropped player, and counts never coming back as leaving', async () => {
    FightRoom.reconnectSeconds = 0.5;
    const maya = new Player('Maya Drop');
    const omar = new Player('Omar Drop');
    const code = await maya.create();
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => omar.view !== undefined);

    await omar.kill();
    await until(() => maya.lobby?.seats[1]?.away === 'offline');
    expect(maya.lobby!.seats[1]!.left).toBe(false);
    await until(() => maya.view?.phase === 'over');
    expect(maya.view!.winner).toBe(maya.id);
    expect(maya.lobby!.seats[1]!.left).toBe(true);
    expect(code).toBeTruthy();
  });

  it('lists public fight tables in the room list', async () => {
    const maya = new Player('Maya');
    const lin = new Player('Lin');
    const open = await maya.create({ visibility: 'public', roomName: 'Bear fight', players: 4 });
    const hidden = await lin.create();
    expect(maya.lobby).toMatchObject({ visibility: 'public', name: 'Bear fight', maxPlayers: 2 });

    const rooms = await roomList('fight');
    expect(rooms).toEqual([
      {
        code: open,
        game: 'fight',
        name: 'Bear fight',
        host: { name: 'Maya', avatar: null, photoUrl: null },
        players: 1,
        maxPlayers: 2,
        goal: null,
        domino: null,
        status: 'lobby',
      },
    ]);
    expect(rooms.some((r) => r.code === hidden)).toBe(false);
    expect(await roomList('ludo')).toEqual([]);
  });

  it('hands an idle player to a bot, plays the match out, records it and starts a rematch', async () => {
    FightRoom.timeScale = 40;
    const maya = new Player('Maya Idle', 'bubu');
    const code = await maya.create();
    maya.room.send('start', { ...START, fillWithBots: true });

    // Maya sends nothing for a whole round: a bot fights for her.
    await until(() => maya.lobby?.seats[0]?.away === 'idle');
    await until(() => maya.view?.phase === 'over', 12_000);
    const view = maya.view!;
    expect(view.winner).not.toBeNull();
    const won = view.winner === maya.id;
    expect(maya.events).toContainEqual({
      type: 'matchWon',
      playerId: view.winner,
      reason: 'rounds',
    });
    expect(view.fighters.find((f) => f.id === view.winner)!.roundWins).toBeGreaterThan(0);

    await eventually(async () => (await store.getMe(maya.id)).history[0]?.tableCode === code);
    const me = await store.getMe(maya.id);
    expect(me.history[0]).toMatchObject({ won, placement: won ? 1 : 2, score: won ? 1 : 0 });
    expect(me.history[0]!.players).toHaveLength(2);
    expect(me.stats.roundsPlayed).toBe(view.round);
    expect(me.stats.roundsWon).toBe(maya.me(view)!.roundWins);

    // Voting for a rematch takes the seat back; the characters stay.
    FightRoom.timeScale = 1;
    const before = maya.states.length;
    maya.room.send('rematch', {});
    await until(() =>
      maya.states.slice(before).some((m) => unpackFight(m.fight).phase === 'countdown'),
    );
    expect(maya.lobby!.seats[0]!.away).toBeNull();
    expect(maya.view!.fighters.map((f) => f.fighter)).toEqual(['bubu', 'dudu']);
    expect(maya.view!.round).toBe(1);
  });
});
