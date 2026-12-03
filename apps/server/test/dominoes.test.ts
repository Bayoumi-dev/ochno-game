import { createHash } from 'node:crypto';

import { ColyseusSDK, type Room as ClientRoom } from '@colyseus/sdk';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { duty, endsFor, playableTiles, type DominoEvent, type DominoView } from '@ochno/dominoes';
import {
  DOMINO_ROUND_SECONDS,
  DOMINO_TURN_SECONDS,
  DOMINOES_QUICK_ROOM_NAME,
  DOMINOES_ROOM_NAME,
  PROTOCOL_VERSION,
  QUICK_FILL_SECONDS,
  RoomListResponse,
  type DominoStartMessage,
  type DominoStateMessage,
  type ErrorMessage,
  type LobbyState,
  type WelcomeMessage,
} from '@ochno/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import app from '../src/app.config';
import { DominoRoom } from '../src/rooms/DominoRoom';
import { RECONNECT_SECONDS } from '../src/rooms/OchnoRoom';
import { openLocalDatabase, setStore, SqlStore } from '../src/store';

function devToken(name: string): string {
  const h = createHash('sha256').update(name).digest('hex');
  return `dev:${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const ENDPOINT = 'ws://127.0.0.1:2568';
const HTTP = 'http://127.0.0.1:2568';
const START: DominoStartMessage = { fillWithBots: false, botLevel: 'normal' };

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

/** A phone at a domino table. */
class Player {
  sdk = new ColyseusSDK(ENDPOINT);
  room!: ClientRoom;
  id = '';
  code = '';
  lobby: LobbyState | null = null;
  states: DominoStateMessage[] = [];
  errors: ErrorMessage[] = [];
  autoplay = false;

  constructor(readonly name: string) {
    this.sdk.auth.token = devToken(name);
  }

  get view(): DominoView | undefined {
    return this.states.at(-1)?.view;
  }

  get events(): DominoEvent[] {
    return this.states.flatMap((m) => m.events);
  }

  get myTurn(): boolean {
    const v = this.view;
    return v?.status === 'playing' && v.players[v.turn]?.id === this.id;
  }

  async create(players: number, extra: Record<string, unknown> = {}) {
    this.attach(
      await this.sdk.create(DOMINOES_ROOM_NAME, { ...this.joinOptions(players), ...extra }),
    );
    await until(() => this.code !== '' && this.lobby !== null);
    return this.code;
  }

  async join(code: string) {
    this.attach(await this.sdk.joinById(code, this.joinOptions()));
    await until(() => this.code !== '');
  }

  async quick(players: number, domino: string) {
    this.attach(
      await this.sdk.joinOrCreate(DOMINOES_QUICK_ROOM_NAME, {
        ...this.joinOptions(players),
        maxClients: players,
        dominoTable: domino,
      }),
    );
    await until(() => this.code !== '' && this.lobby !== null);
    return this.code;
  }

  send(type: string, payload: Record<string, unknown> = {}) {
    this.room.send(type, { stateVersion: this.view!.version, ...payload });
  }

  /** Plays the first tile that fits, or draws, or passes. */
  move() {
    const v = this.view!;
    const must = duty(v.chain, v.hand, v.pile, v.rules);
    if (must !== 'play') return this.send(must);
    const tile = playableTiles(v.chain, v.hand)[0]!;
    this.send('play', { tile, end: endsFor(v.chain, tile)[0] });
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
    for (const type of ['emote', 'chat', 'chatHistory']) room.onMessage(type, () => {});
    room.onMessage('state', (m: DominoStateMessage) => {
      this.states.push(m);
      if (!this.autoplay || !this.myTurn) return;
      // At a person's pace: the server drops messages that come too fast.
      setTimeout(() => {
        if (this.myTurn && this.view!.version === m.view.version) this.move();
      }, 40);
    });
  }
}

describe('Domino server', () => {
  let server: ColyseusTestServer;
  let store: SqlStore;

  beforeAll(async () => {
    store = new SqlStore(await openLocalDatabase(), { localAccounts: true });
    setStore(store);
    DominoRoom.botSpeed = 0.005;
    server = await boot(app);
  });
  afterAll(async () => {
    await server.shutdown();
  });
  afterEach(async () => {
    await server.cleanup();
    DominoRoom.turnMs = DOMINO_TURN_SECONDS * 1000;
    DominoRoom.roundMs = DOMINO_ROUND_SECONDS * 1000;
    DominoRoom.quickFillMs = QUICK_FILL_SECONDS * 1000;
    DominoRoom.reconnectSeconds = RECONNECT_SECONDS;
  });

  async function pair(extra: Record<string, unknown> = {}) {
    const maya = new Player('Maya');
    const omar = new Player('Omar');
    const code = await maya.create(2, extra);
    await omar.join(code);
    maya.room.send('start', START);
    await until(() => maya.view !== undefined && omar.view !== undefined);
    return { maya, omar, code };
  }

  it('deals, and shows each player only their own tiles', async () => {
    const { maya, omar } = await pair();
    expect(maya.lobby).toMatchObject({
      game: 'dominoes',
      goal: null,
      domino: { mode: 'draw', target: 0 },
    });
    const a = maya.view!;
    const b = omar.view!;
    expect(a.chain).toHaveLength(1);
    expect(a.chain).toEqual(b.chain);
    expect(a.hand.length + b.hand.length).toBe(13);
    expect(a.hand.some((t) => b.hand.includes(t))).toBe(false);
    expect(a.pile).toBe(14);
    const text = JSON.stringify(maya.states);
    for (const tile of b.hand) expect(text).not.toContain(`"${tile}"`);
    expect(text).not.toContain('"rng"');
    expect(maya.states[0]!.clock ?? omar.states[0]!.clock).toMatchObject({
      playerId: a.players[a.turn]!.id,
    });
  });

  it('refuses wrong, stale and malformed moves', async () => {
    const { maya, omar } = await pair();
    const [on, off] = maya.myTurn ? [maya, omar] : [omar, maya];
    off.send('draw');
    await until(() => off.errors.length === 1);
    expect(off.errors[0]!.code).toBe('notYourTurn');
    on.send('play', { tile: off.view!.hand[0], end: 'left' });
    await until(() => on.errors.length === 1);
    expect(on.errors[0]!.code).toBe('tileNotInHand');
    on.send('play', { tile: '99', end: 'left' });
    await until(() => on.errors.length === 2);
    expect(on.errors[1]!.code).toBe('invalidMessage');
    on.room.send('pass', { stateVersion: 99 });
    await until(() => on.errors.length === 3);
    expect(on.errors[2]!.code).toBe('staleState');
  });

  it('never tells anyone which tile somebody else drew', async () => {
    const { maya, omar } = await pair();
    maya.autoplay = omar.autoplay = true;
    (maya.myTurn ? maya : omar).move();
    await until(() => maya.view!.status === 'over');
    for (const p of [maya, omar]) {
      for (const e of p.events) {
        if (e.type === 'drew') expect(e.tile === null).toBe(e.playerId !== p.id);
      }
    }
  });

  it('plays a whole round, records it and offers a rematch', async () => {
    const { maya, omar, code } = await pair();
    maya.autoplay = omar.autoplay = true;
    (maya.myTurn ? maya : omar).move();
    await until(() => maya.view!.status === 'over' && omar.view!.status === 'over');
    const { winner, lastRound } = maya.view!;
    expect(lastRound!.winner).toBe(winner);
    expect(Object.keys(lastRound!.hands).sort()).toEqual([maya.id, omar.id].sort());
    await eventually(async () => (await store.getMe(maya.id)).history[0]?.tableCode === code);
    const won = (await store.getMe(winner!)).history[0]!;
    expect(won).toMatchObject({ won: true, placement: 1, score: lastRound!.points });

    maya.autoplay = omar.autoplay = false;
    maya.room.send('rematch', {});
    omar.room.send('rematch', {});
    await until(() => maya.view!.status === 'playing' && omar.view!.status === 'playing');
    expect(maya.view!.chain).toHaveLength(1);
  });

  it('to points: deals again by itself, or when someone asks', async () => {
    const { maya, omar } = await pair({ dominoTable: 'block-100' });
    expect(maya.lobby!.domino).toEqual({ mode: 'block', target: 100 });
    maya.autoplay = omar.autoplay = true;
    (maya.myTurn ? maya : omar).move();
    await until(() => maya.view!.status === 'roundOver');
    expect(maya.states.at(-1)!.nextRoundInMs).toBeGreaterThan(0);
    expect(maya.states.at(-1)!.clock).toBeNull();
    const scores = { ...maya.view!.scores };
    maya.autoplay = omar.autoplay = false;
    maya.send('nextRound');
    omar.send('nextRound');
    await until(() => maya.view!.round === 2 && omar.view!.round === 2);
    expect(maya.view!.scores).toEqual(scores);
    expect(maya.errors).toEqual([]);
    expect(omar.errors).toEqual([]);

    DominoRoom.roundMs = 60;
    maya.autoplay = omar.autoplay = true;
    (maya.myTurn ? maya : omar).move();
    await until(() => maya.view!.status === 'over', 20_000);
    expect(maya.view!.scores[maya.view!.winner!]).toBeGreaterThanOrEqual(100);
    expect(maya.view!.round).toBeGreaterThan(2);
  }, 30_000);

  it('fills a private table with bots, who play by themselves', async () => {
    const maya = new Player('Maya');
    await maya.create(4, { dominoTable: 'fives-0' });
    maya.room.send('start', { ...START, fillWithBots: true, botLevel: 'hard' });
    await until(() => maya.view !== undefined);
    expect(maya.view!.players.map((p) => p.count).sort()).toEqual([6, 7, 7, 7]);
    expect(maya.view!.pile).toBe(0);
    maya.autoplay = true;
    if (maya.myTurn) maya.move();
    await until(() => maya.view!.status === 'over');
    expect(maya.errors).toEqual([]);
  });

  it('plays for someone who runs out of time, then hands the seat to a bot', async () => {
    DominoRoom.turnMs = 60;
    const { maya } = await pair();
    await until(() => maya.lobby!.seats.some((s) => s.away === 'idle'));
    await until(() => maya.view!.status === 'over');
  });

  it('leaving is a forfeit: the other one wins', async () => {
    const { maya, omar, code } = await pair();
    await omar.room.leave();
    await until(() => maya.view!.status === 'over');
    expect(maya.view).toMatchObject({ winner: maya.id, out: [omar.id] });
    await eventually(async () => (await store.getMe(omar.id)).history[0]?.tableCode === code);
    expect((await store.getMe(omar.id)).history[0]).toMatchObject({ won: false, placement: 2 });
    await expect(new Player('Omar').join(code)).rejects.toMatchObject({ code: 403 });
  });

  it('gives a player who drops their own tiles back', async () => {
    const { omar } = await pair();
    const hand = omar.view!.hand;
    const seen = omar.states.length;
    omar.room.reconnection.minUptime = 0;
    (
      omar.room.connection as unknown as { transport: { close(code: number): void } }
    ).transport.close(4010);
    await until(() => omar.states.length > seen);
    expect(omar.view!.hand).toEqual(hand);
  });

  it('quick match only pairs people who chose the same rules', async () => {
    DominoRoom.quickFillMs = 400;
    const [a, b, c] = ['Ana', 'Ben', 'Cas'].map((n) => new Player(n)) as [Player, Player, Player];
    const first = await a.quick(2, 'draw-0');
    const other = await b.quick(2, 'fives-50');
    const same = await c.quick(2, 'draw-0');
    expect(same).toBe(first);
    expect(other).not.toBe(first);
    await until(() => a.view !== undefined && b.view !== undefined);
    expect(b.view!.rules).toEqual({ mode: 'fives', target: 50 });
    expect(b.lobby!.seats.map((s) => s.isBot)).toEqual([false, true]);
  });

  it('lists public tables with their rules', async () => {
    const maya = new Player('Maya');
    const code = await maya.create(3, {
      visibility: 'public',
      dominoTable: 'fives-100',
    });
    const res = await fetch(`${HTTP}/rooms?game=dominoes`);
    const { rooms } = RoomListResponse.parse(await res.json());
    expect(rooms).toEqual([
      expect.objectContaining({
        code,
        game: 'dominoes',
        goal: null,
        domino: { mode: 'fives', target: 100 },
        maxPlayers: 3,
      }),
    ]);
  });
});
