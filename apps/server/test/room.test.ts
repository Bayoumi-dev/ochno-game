import { ColyseusSDK, type Room as ClientRoom } from '@colyseus/sdk';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { chooseBotAction, createRandom, type PlayerView } from '@ochno/engine';
import {
  HealthResponse,
  isRoomCode,
  PROTOCOL_VERSION,
  ROOM_NAME,
  type ErrorMessage,
  type LobbyState,
  type StartMessage,
  type StateMessage,
  type WelcomeMessage,
} from '@ochno/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import app from '../src/app.config';
import { OchnoRoom } from '../src/rooms/OchnoRoom';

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
  private random = createRandom(7);
  autoplay = false;

  constructor(
    readonly name: string,
    token = `dev:${name.toLowerCase()}-device-1`,
  ) {
    this.sdk.auth.token = token;
  }

  get view(): PlayerView | undefined {
    return this.views.at(-1)?.view;
  }

  async create() {
    this.attach(await this.sdk.create(ROOM_NAME, this.joinOptions()));
    await until(() => this.code !== '');
    return this.code;
  }

  async join(code: string) {
    this.attach(await this.sdk.joinById(code, this.joinOptions()));
    await until(() => this.code !== '');
  }

  private joinOptions() {
    return { protocolVersion: PROTOCOL_VERSION, displayName: this.name };
  }

  private attach(room: ClientRoom) {
    this.room = room;
    room.onMessage('welcome', (m: WelcomeMessage) => {
      this.id = m.playerId;
      this.code = m.code;
    });
    room.onMessage('lobby', (m: LobbyState) => (this.lobby = m));
    room.onMessage('error', (m: ErrorMessage) => this.errors.push(m));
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

  beforeAll(async () => {
    OchnoRoom.botSpeed = 0.005;
    server = await boot(app);
  });
  afterAll(async () => {
    await server.shutdown();
  });
  afterEach(async () => {
    await server.cleanup();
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
    await expect(join('dev:someone-else', PROTOCOL_VERSION + 1)).rejects.toThrow(/update/i);
    await expect(join(undefined)).rejects.toThrow(/sign in/i);
    await expect(join('not-a-real-jwt')).rejects.toThrow(/sign in/i);
    await expect(join('dev:maya-device-1')).rejects.toThrow(/already/i);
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

    await until(() => maya.lobby?.seats[1]?.isBot === true);
    await until(() => roundOver(maya), 30_000);
  });
});
