import { ColyseusSDK, type Room as ClientRoom } from '@colyseus/sdk';
import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { chooseBotAction, createRandom, type PlayerView } from '@ochno/engine';
import {
  HealthResponse,
  isRoomCode,
  PROTOCOL_VERSION,
  QUICK_FILL_SECONDS,
  QUICK_ROOM_NAME,
  ROOM_NAME,
  TURN_SECONDS,
  type EmoteMessage,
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
  emotes: EmoteMessage[] = [];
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

  async quick() {
    this.attach(await this.sdk.joinOrCreate(QUICK_ROOM_NAME, this.joinOptions()));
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
    OchnoRoom.turnMs = TURN_SECONDS * 1000;
    OchnoRoom.quickFillMs = QUICK_FILL_SECONDS * 1000;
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
