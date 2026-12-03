import { describe, expect, it } from 'vitest';

import {
  applyAction,
  createMatch,
  absoluteSquare,
  currentPlayerId,
  HOME_COLUMN_START,
  HOME_PROGRESS,
  LAST_TRACK_PROGRESS,
  legalMoves,
  placementOf,
  STAR_OFFSET,
  START_OFFSET,
  timeoutAction,
  type LudoEvent,
  type TokenIndex,
} from '../index';
import {
  ok,
  players,
  position,
  progressOn,
  rejects,
  rigNextRoll,
  rollAs,
  turnOf,
  types,
} from './helpers';

const move = (playerId: string, token: number) =>
  ({ type: 'move', playerId, token: token as TokenIndex }) as const;
const roll = (playerId: string) => ({ type: 'roll', playerId }) as const;
const yellowOn = (square: number) => progressOn('yellow', square);
const H = HOME_PROGRESS;
/** Three squares short of home: a roll of 3 finishes. */
const NEAR_HOME = HOME_PROGRESS - 3;

describe('createMatch', () => {
  it.each([
    [2, ['red', 'yellow']],
    [3, ['red', 'green', 'yellow']],
    [4, ['red', 'green', 'yellow', 'blue']],
  ])('gives %i players their colours in seat order', (n, colours) => {
    const { state, events } = createMatch({ players: players(n), seed: 3 });
    expect(state.players.map((p) => p.colour)).toEqual(colours);
    expect(state.players.map((p) => p.id)).toEqual(['a', 'b', 'c', 'd'].slice(0, n));
    for (const p of state.players) expect(state.tokens[p.id]).toEqual([-1, -1, -1, -1]);
    expect(state).toMatchObject({
      version: 0,
      phase: 'roll',
      dice: null,
      sixesInRow: 0,
      status: 'playing',
      winner: null,
      ranking: [],
      rules: { firstWinsOnly: true },
    });
    expect(events).toEqual([{ type: 'turnStarted', playerId: currentPlayerId(state) }]);
  });

  it('rejects bad player lists', () => {
    expect(() => createMatch({ players: players(1), seed: 1 })).toThrow();
    expect(() =>
      createMatch({ players: [...players(4), { id: 'e', name: 'e' }], seed: 1 }),
    ).toThrow();
    expect(() =>
      createMatch({
        players: [
          { id: 'a', name: 'A' },
          { id: 'a', name: 'B' },
        ],
        seed: 1,
      }),
    ).toThrow();
  });

  it('lets the seed pick who starts', () => {
    const starters = new Set<number>();
    for (let seed = 0; seed < 40; seed++) {
      starters.add(createMatch({ players: players(4), seed }).state.turn);
    }
    expect(starters.size).toBe(4);
  });
});

describe('leaving the yard', () => {
  it('passes the turn when a yard-bound player rolls anything but a six', () => {
    for (let value = 1; value <= 5; value++) {
      const { state, events } = rollAs(position(), value);
      expect(events).toEqual<LudoEvent[]>([
        { type: 'rolled', playerId: 'a', value },
        { type: 'turnPassed', playerId: 'a', reason: 'noMoves' },
        { type: 'turnStarted', playerId: 'b' },
      ]);
      expect(state).toMatchObject({ turn: 1, phase: 'roll', dice: null, sixesInRow: 0 });
      expect(state.tokens.a).toEqual([-1, -1, -1, -1]);
    }
  });

  it('brings a token out onto the start square on a six, with an extra roll', () => {
    const rolled = rollAs(position(), 6);
    expect(rolled.state).toMatchObject({ phase: 'move', dice: 6, turn: 0, sixesInRow: 1 });
    expect(legalMoves(rolled.state)).toEqual([0, 1, 2, 3]);

    const { state, events } = ok(rolled.state, move('a', 2));
    expect(state.tokens.a).toEqual([-1, -1, 0, -1]);
    expect(events).toEqual<LudoEvent[]>([
      { type: 'moved', playerId: 'a', token: 2, from: -1, to: 0 },
      { type: 'extraRoll', playerId: 'a', reason: 'six' },
    ]);
    expect(state).toMatchObject({ phase: 'roll', dice: null, turn: 0 });
  });

  it('only offers tokens on the board for other rolls', () => {
    const state = position({ tokens: { a: [-1, 4, -1, 20] }, dice: 3 });
    expect(legalMoves(state)).toEqual([1, 3]);
    rejects(state, move('a', 0), 'illegalMove');
  });
});

describe('moving', () => {
  it('moves forward by the die and passes the turn', () => {
    const { state, events } = ok(position({ tokens: { a: [4] }, dice: 3 }), move('a', 0));
    expect(state.tokens.a).toEqual([7, -1, -1, -1]);
    expect(events).toEqual<LudoEvent[]>([
      { type: 'moved', playerId: 'a', token: 0, from: 4, to: 7 },
      { type: 'turnStarted', playerId: 'b' },
    ]);
    expect(state).toMatchObject({ turn: 1, phase: 'roll', dice: null });
  });

  it('needs an exact roll to finish', () => {
    const tooFar = position({ tokens: { a: [NEAR_HOME, 10] }, dice: 4 });
    expect(legalMoves(tooFar)).toEqual([1]);
    rejects(tooFar, move('a', 0), 'illegalMove');

    // With nothing else to move, an overshooting roll passes the turn.
    const stuck = rollAs(position({ tokens: { a: [NEAR_HOME] } }), 4);
    expect(types(stuck.events)).toEqual(['rolled', 'turnPassed', 'turnStarted']);
    expect(stuck.state.tokens.a).toEqual([NEAR_HOME, -1, -1, -1]);
  });

  it('brings a token home with an extra roll', () => {
    const start = position({ tokens: { a: [NEAR_HOME, 10] }, dice: 3 });
    const { state, events } = ok(start, move('a', 0));
    expect(state.tokens.a![0]).toBe(HOME_PROGRESS);
    expect(events).toEqual<LudoEvent[]>([
      { type: 'moved', playerId: 'a', token: 0, from: NEAR_HOME, to: HOME_PROGRESS },
      { type: 'tokenHome', playerId: 'a', token: 0 },
      { type: 'extraRoll', playerId: 'a', reason: 'home' },
    ]);
    expect(state).toMatchObject({ turn: 0, phase: 'roll' });
  });

  it('lets own tokens stack anywhere', () => {
    const { state } = ok(position({ tokens: { a: [4, 7] }, dice: 3 }), move('a', 0));
    expect(state.tokens.a).toEqual([7, 7, -1, -1]);
  });

  it('turns into the private home column after the last track square', () => {
    const start = position({ tokens: { a: [LAST_TRACK_PROGRESS - 2] }, dice: 5 });
    const { state } = ok(start, move('a', 0));
    expect(state.tokens.a![0]).toBe(HOME_COLUMN_START + 2);
  });
});

describe('capturing', () => {
  // Two players: a is red (start 0, so progress p is square p), b is yellow.
  it('sends every opponent token on the landing square back to the yard', () => {
    // Red 3 + 2 lands on absolute 5, where two yellow tokens stand.
    const start = position({ tokens: { a: [3], b: [yellowOn(5), yellowOn(5), 10] }, dice: 2 });
    const { state, events } = ok(start, move('a', 0));
    expect(state.tokens.a).toEqual([5, -1, -1, -1]);
    expect(state.tokens.b).toEqual([-1, -1, 10, -1]);
    expect(events).toEqual<LudoEvent[]>([
      { type: 'moved', playerId: 'a', token: 0, from: 3, to: 5 },
      { type: 'captured', playerId: 'a', targetId: 'b', token: 0 },
      { type: 'captured', playerId: 'a', targetId: 'b', token: 1 },
      { type: 'extraRoll', playerId: 'a', reason: 'capture' },
    ]);
    expect(state).toMatchObject({ turn: 0, phase: 'roll' });
  });

  it('does not capture on the start square when a token comes out', () => {
    // Yellow on red's start square (safe) survives red coming out.
    const onRedStart = yellowOn(START_OFFSET.red);
    const start = position({ tokens: { b: [onRedStart] }, dice: 6 });
    const { state } = ok(start, move('a', 0));
    expect(state.tokens.a![0]).toBe(0);
    expect(state.tokens.b![0]).toBe(onRedStart);
  });

  it('never captures on a star or start square', () => {
    // Red lands on its first star with a 3, where a yellow token sits.
    const onStar = yellowOn(STAR_OFFSET);
    const starStart = position({ tokens: { a: [STAR_OFFSET - 3], b: [onStar] }, dice: 3 });
    const star = ok(starStart, move('a', 0));
    expect(star.state.tokens.b![0]).toBe(onStar);
    expect(types(star.events)).toEqual(['moved', 'turnStarted']);

    // Red lands on yellow's start square with a 3, where a yellow token sits.
    const onStart = position({ tokens: { a: [START_OFFSET.yellow - 3], b: [0] }, dice: 3 });
    const startSquare = ok(onStart, move('a', 0));
    expect(startSquare.state.tokens.b![0]).toBe(0);
  });

  it('cannot reach a token in its private home column', () => {
    // Red's first home-column square carries on the track's numbering; a yellow token
    // landing on that absolute square doesn't touch it.
    const landing = yellowOn(HOME_COLUMN_START);
    const start = position({
      tokens: { a: [HOME_COLUMN_START], b: [landing - 3] },
      turn: 1,
      dice: 3,
    });
    const { state, events } = ok(start, move('b', 0));
    expect(state.tokens.b![0]).toBe(landing);
    expect(state.tokens.a![0]).toBe(HOME_COLUMN_START);
    expect(types(events)).toEqual(['moved', 'turnStarted']);
  });

  it('works between non-adjacent colours in a four-player game', () => {
    // Green moves 3 onto the square where blue stands at progress 10.
    const target = progressOn('green', absoluteSquare('blue', 10)!);
    const start = position({ players: 4, tokens: { b: [target - 3], d: [10] }, turn: 1, dice: 3 });
    const { state } = ok(start, move('b', 0));
    expect(state.tokens.d![0]).toBe(-1);
  });
});

describe('extra rolls and sixes', () => {
  it('gives an extra roll for a six on the track', () => {
    const { state, events } = ok(position({ tokens: { a: [10] }, dice: 6 }), move('a', 0));
    expect(events.at(-1)).toEqual({ type: 'extraRoll', playerId: 'a', reason: 'six' });
    expect(state).toMatchObject({ turn: 0, phase: 'roll', sixesInRow: 1 });
  });

  it('forfeits the third six in a row and passes the turn', () => {
    let s = position({ tokens: { a: [10] } });
    for (let i = 0; i < 2; i++) {
      s = rollAs(s, 6).state;
      s = ok(s, move('a', 0)).state;
      expect(s).toMatchObject({ turn: 0, sixesInRow: i + 1 });
    }
    const { state, events } = rollAs(s, 6);
    expect(events).toEqual<LudoEvent[]>([
      { type: 'rolled', playerId: 'a', value: 6 },
      { type: 'turnPassed', playerId: 'a', reason: 'threeSixes' },
      { type: 'turnStarted', playerId: 'b' },
    ]);
    expect(state.tokens.a![0]).toBe(22);
    expect(state).toMatchObject({ turn: 1, sixesInRow: 0, phase: 'roll' });
  });

  it('resets the run of sixes after any other roll', () => {
    let s = position({ tokens: { a: [10] } });
    s = ok(rollAs(s, 6).state, move('a', 0)).state; // 16, one six
    // Capture with a 2 gives another roll but breaks the run.
    s = { ...s, tokens: { ...s.tokens, b: [yellowOn(18), -1, -1, -1] } }; // On square 18
    s = ok(rollAs(s, 2).state, move('a', 0)).state;
    expect(s).toMatchObject({ turn: 0, sixesInRow: 0 });
    s = ok(rollAs(s, 6).state, move('a', 0)).state;
    s = ok(rollAs(s, 6).state, move('a', 0)).state;
    expect(s).toMatchObject({ turn: 0, sixesInRow: 2 });
  });

  it('passes the turn on a six with no legal move', () => {
    const { state, events } = rollAs(position({ tokens: { a: [H, H, H, H - 4] } }), 6);
    expect(events).toEqual<LudoEvent[]>([
      { type: 'rolled', playerId: 'a', value: 6 },
      { type: 'turnPassed', playerId: 'a', reason: 'noMoves' },
      { type: 'turnStarted', playerId: 'b' },
    ]);
    expect(state).toMatchObject({ turn: 1, sixesInRow: 0 });
  });
});

describe('finishing', () => {
  it('ends the match when the first player gets all four tokens home', () => {
    const start = position({ tokens: { a: [H, H, NEAR_HOME, H], b: [10] }, dice: 3 });
    const { state, events } = ok(start, move('a', 2));
    expect(events).toEqual<LudoEvent[]>([
      { type: 'moved', playerId: 'a', token: 2, from: NEAR_HOME, to: HOME_PROGRESS },
      { type: 'tokenHome', playerId: 'a', token: 2 },
      { type: 'playerFinished', playerId: 'a', place: 1 },
      { type: 'matchWon', playerId: 'a', ranking: ['a'] },
    ]);
    expect(state).toMatchObject({ status: 'over', winner: 'a', ranking: ['a'] });
    rejects(state, roll('a'), 'notPlaying');
    rejects(state, roll('b'), 'notPlaying');
  });

  it('with a goal of 2, wins with two tokens home while the other two are still out', () => {
    const start = position({
      tokens: { a: [H, -1, NEAR_HOME, 5], b: [10] },
      dice: 3,
      rules: { goal: 2 },
    });
    const { state, events } = ok(start, move('a', 2));
    expect(events.at(-1)).toEqual({ type: 'matchWon', playerId: 'a', ranking: ['a'] });
    expect(state).toMatchObject({ status: 'over', winner: 'a' });
  });

  it('with the classic goal of 4, two tokens home is not enough', () => {
    const start = position({ tokens: { a: [H, -1, NEAR_HOME, 5], b: [10] }, dice: 3 });
    const { state } = ok(start, move('a', 2));
    expect(state.status).toBe('playing');
  });

  it('plays on for the other places when firstWinsOnly is off', () => {
    const rules = { firstWinsOnly: false };
    const start = position({
      players: 3,
      rules,
      tokens: { a: [H, H, H, H - 1], b: [H, H, H, H - 2], c: [5] },
      dice: 1,
    });
    let { state, events } = ok(start, move('a', 3));
    expect(types(events)).toEqual(['moved', 'tokenHome', 'playerFinished', 'turnStarted']);
    expect(state).toMatchObject({ status: 'playing', ranking: ['a'], turn: 1, winner: null });

    // b rolls too high, c misses, and the turn skips the finished a back to b.
    ({ state } = rollAs(state, 5));
    expect(turnOf(state)).toBe('c');
    ({ state } = rollAs(state, 1));
    ({ state } = ok(state, move('c', 0)));
    expect(turnOf(state)).toBe('b');

    ({ state } = rollAs(state, 2));
    ({ state, events } = ok(state, move('b', 3)));
    expect(events.slice(-2)).toEqual<LudoEvent[]>([
      { type: 'playerFinished', playerId: 'b', place: 2 },
      { type: 'matchWon', playerId: 'a', ranking: ['a', 'b', 'c'] },
    ]);
    expect(state).toMatchObject({ status: 'over', winner: 'a', ranking: ['a', 'b', 'c'] });
  });
});

describe('errors', () => {
  const start = position({ tokens: { a: [10] } });

  it('rejects unknown players and players out of turn', () => {
    rejects(start, roll('z'), 'unknownPlayer');
    rejects(start, roll('b'), 'notYourTurn');
    rejects(position({ tokens: { a: [10] }, dice: 3 }), move('b', 0), 'notYourTurn');
  });

  it('rejects actions in the wrong phase', () => {
    rejects(start, move('a', 0), 'mustRoll');
    const rolled = position({ tokens: { a: [10] }, dice: 3 });
    rejects(rolled, roll('a'), 'mustMove');
  });

  it('rejects tokens that cannot move or do not exist', () => {
    const rolled = position({ tokens: { a: [10] }, dice: 3 });
    rejects(rolled, move('a', 1), 'illegalMove');
    rejects(rolled, move('a', 7), 'illegalMove');
    rejects(rolled, move('a', -1), 'illegalMove');
  });

  it('never mutates the input and bumps the version only on success', () => {
    // A capture, so the move touches the other player's tokens too.
    const rolled = position({ tokens: { a: [3], b: [yellowOn(5)] }, dice: 2 });
    const before = JSON.stringify(rolled);
    const result = ok(rolled, move('a', 0));
    expect(JSON.stringify(rolled)).toBe(before);
    expect(result.state.version).toBe(rolled.version + 1);

    const failed = applyAction(rolled, roll('a'));
    expect(failed).toEqual({ ok: false, error: 'mustMove' });
    expect(JSON.stringify(rolled)).toBe(before);
  });
});

describe('timeoutAction', () => {
  it('rolls in the roll phase', () => {
    expect(timeoutAction(position())).toEqual({ type: 'roll', playerId: 'a' });
  });

  it('moves the token the normal bot would pick in the move phase', () => {
    // Token 1 can capture yellow on absolute 5; token 0 is further along.
    const state = position({ tokens: { a: [20, 3], b: [yellowOn(5)] }, dice: 2 });
    expect(timeoutAction(state)).toEqual({ type: 'move', playerId: 'a', token: 1 });
    ok(state, timeoutAction(state));
  });
});

describe('determinism', () => {
  it('replays the same rolls from the same seed', () => {
    const play = (seed: number) => {
      let { state } = createMatch({ players: players(3), seed });
      const values: number[] = [];
      for (let i = 0; i < 200 && state.status === 'playing'; i++) {
        const action = timeoutAction(state);
        const result = ok(state, action);
        for (const e of result.events) if (e.type === 'rolled') values.push(e.value);
        state = result.state;
      }
      return { state, values };
    };
    expect(play(99)).toEqual(play(99));
    expect(play(99).values).not.toEqual(play(100).values);
  });

  it('rigNextRoll helper forces the next die', () => {
    for (let value = 1; value <= 6; value++) {
      const { events } = ok(rigNextRoll(position(), value), roll('a'));
      expect(events[0]).toEqual({ type: 'rolled', playerId: 'a', value });
    }
  });
});

describe('leaving the match (forfeit)', () => {
  const forfeit = (playerId: string) => ({ type: 'forfeit', playerId }) as const;

  it('ends a two-player match at once: the other player wins', () => {
    const s = position({ tokens: { a: [10, 20], b: [5] } });
    const { state, events } = ok(s, forfeit('b'));
    expect(events).toEqual([
      { type: 'playerLeft', playerId: 'b' },
      { type: 'matchWon', playerId: 'a', ranking: ['a'] },
    ]);
    expect(state).toMatchObject({ status: 'over', winner: 'a', ranking: ['a'], out: ['b'] });
    expect(state.tokens.b).toEqual([-1, -1, -1, -1]);
    expect(placementOf(state, 'a')).toBe(1);
    expect(placementOf(state, 'b')).toBe(2);
    rejects(state, forfeit('a'), 'notPlaying');
  });

  it('works on their own turn, mid-move', () => {
    const s = position({ tokens: { a: [10], b: [5] }, dice: 4 });
    const { state } = ok(s, forfeit('a'));
    expect(state).toMatchObject({ status: 'over', winner: 'b', phase: 'roll', dice: null });
  });

  it('lets three players go on with two, skipping the one who left', () => {
    const s = position({ players: 3, tokens: { a: [10], b: [12], c: [3] }, dice: 5 });
    // b leaves while a is about to move: a's turn carries on.
    let { state, events } = ok(s, forfeit('b'));
    expect(events).toEqual([{ type: 'playerLeft', playerId: 'b' }]);
    expect(state).toMatchObject({ status: 'playing', turn: 0, phase: 'move', dice: 5 });
    expect(state.tokens.b).toEqual([-1, -1, -1, -1]);

    ({ state } = ok(state, move('a', 0)));
    expect(turnOf(state)).toBe('c');
    rejects(state, roll('b'), 'unknownPlayer');
    rejects(state, forfeit('b'), 'unknownPlayer');

    // c leaves on their own turn: a is the last one racing and wins.
    ({ state, events } = ok(state, forfeit('c')));
    expect(types(events)).toEqual(['playerLeft', 'matchWon']);
    expect(state).toMatchObject({ status: 'over', winner: 'a', out: ['b', 'c'] });
    expect([placementOf(state, 'a'), placementOf(state, 'c'), placementOf(state, 'b')]).toEqual([
      1, 2, 3,
    ]);
  });

  it('starts a fresh turn for the next player when they leave on their turn', () => {
    const s = position({ players: 4, tokens: { a: [10], b: [12] }, dice: 6, sixesInRow: 2 });
    const { state, events } = ok(s, forfeit('a'));
    expect(events).toEqual([
      { type: 'playerLeft', playerId: 'a' },
      { type: 'turnStarted', playerId: 'b' },
    ]);
    expect(state).toMatchObject({ turn: 1, phase: 'roll', dice: null, sixesInRow: 0 });
  });

  it('places players who left after everyone still racing', () => {
    const s = position({ players: 4, tokens: { a: [10], b: [12], c: [3], d: [1] } });
    const { state } = ok(s, forfeit('d'));
    // a gets home later: b and c share second place, d is last.
    const won = { ...state, status: 'over' as const, winner: 'a', ranking: ['a'] };
    expect(['a', 'b', 'c', 'd'].map((id) => placementOf(won, id))).toEqual([1, 2, 2, 4]);
  });
});
