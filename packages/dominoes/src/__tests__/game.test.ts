import { describe, expect, it } from 'vitest';

import {
  ALL_TILES,
  applyAction,
  createMatch,
  currentPlayerId,
  duty,
  endsFor,
  endsTotal,
  eventsFor,
  isDouble,
  numbersOf,
  openEnds,
  pipsIn,
  placementOf,
  simulateMatch,
  timeoutAction,
  viewFor,
  type BotLevel,
  type DominoAction,
  type DominoEvent,
  type DominoRules,
  type DominoState,
  type Placed,
  type Tile,
} from '../index';

const IDS = ['a', 'b', 'c', 'd'];
const people = (n: number) => IDS.slice(0, n).map((id) => ({ id, name: id.toUpperCase() }));

function match(n: number, seed = 1, rules: Partial<DominoRules> = {}) {
  return createMatch({ players: people(n), seed, rules });
}

type Position = Partial<Omit<DominoState, 'hands'>> & {
  hands: Record<string, Tile[]>;
  /** The chain, each tile as it lies: "35" shows 3 to the left and 5 to the right. */
  line: string[];
};

/** A position to test from, with `a` to move. */
function position({ line, ...rest }: Position): DominoState {
  const chain: Placed[] = line.map((t) => ({
    tile: [...t].sort().join(''),
    left: Number(t[0]),
    right: Number(t[1]),
  }));
  const n = Object.keys(rest.hands).length;
  return { ...match(n).state, pile: [], turn: 0, ...rest, chain, first: 0 };
}

function act(state: DominoState, action: DominoAction) {
  const r = applyAction(state, action);
  if (!r.ok) throw new Error(r.error);
  return r;
}

const play = (playerId: string, tile: Tile, end: 'left' | 'right'): DominoAction => ({
  type: 'play',
  playerId,
  tile,
  end,
});
const draw = (playerId: string): DominoAction => ({ type: 'draw', playerId });
const pass = (playerId: string): DominoAction => ({ type: 'pass', playerId });
const errorOf = (state: DominoState, action: DominoAction) => {
  const r = applyAction(state, action);
  return r.ok ? null : r.error;
};

const of = <T extends DominoEvent['type']>(events: DominoEvent[], type: T) =>
  events.filter((e): e is Extract<DominoEvent, { type: T }> => e.type === type);

describe('tiles', () => {
  it('is a full double-six set', () => {
    expect(ALL_TILES).toHaveLength(28);
    expect(new Set(ALL_TILES).size).toBe(28);
    expect(ALL_TILES.filter(isDouble)).toHaveLength(7);
    expect(pipsIn(ALL_TILES)).toBe(168);
    expect(ALL_TILES.every((t) => numbersOf(t)[0] <= numbersOf(t)[1])).toBe(true);
  });
});

describe('dealing', () => {
  it.each([
    [2, 14],
    [3, 7],
    [4, 0],
  ])('deals 7 each to %i players and leaves %i in the pile', (n, pile) => {
    const { state } = match(n);
    expect(state.pile).toHaveLength(pile);
    const all = [...state.pile, ...Object.values(state.hands).flat(), state.chain[0]!.tile];
    expect(all.sort()).toEqual([...ALL_TILES].sort());
    const sizes = state.players.map((p) => state.hands[p.id]!.length);
    expect(sizes.sort()).toEqual([6, ...Array<number>(n - 1).fill(7)]);
  });

  it('opens with the highest double, then the next seat plays', () => {
    for (let seed = 1; seed < 60; seed++) {
      const { state, events } = match(4, seed);
      // Four players hold every tile, so it is always the double six.
      expect(state.chain[0]!.tile).toBe('66');
      const opener = of(events, 'played')[0]!;
      expect(opener.opening).toBe(true);
      expect(state.turn).toBe((IDS.indexOf(opener.playerId) + 1) % 4);
    }
  });

  it('without a double, the heaviest tile opens', () => {
    const seen = new Set<boolean>();
    for (let seed = 1; seed < 900; seed++) {
      const { state } = match(2, seed);
      const { tile } = state.chain[0]!;
      seen.add(isDouble(tile));
      if (isDouble(tile)) continue;
      const held = Object.values(state.hands).flat();
      expect(held.some(isDouble)).toBe(false);
      expect(held.every((t) => pipsIn([t]) <= pipsIn([tile]))).toBe(true);
    }
    expect(seen).toEqual(new Set([true, false]));
  });
});

describe('playing', () => {
  it('joins a matching number at either end, turned the right way', () => {
    const s = position({ hands: { a: ['25', '13', '00'], b: ['01'] }, line: ['35', '52'] });
    expect(openEnds(s.chain)).toEqual({ left: 3, right: 2 });
    expect(endsFor(s.chain, '25')).toEqual(['right']);
    const right = act(s, play('a', '25', 'right')).state;
    expect(right.chain.at(-1)).toEqual({ tile: '25', left: 2, right: 5 });
    const left = act(s, play('a', '13', 'left')).state;
    expect(left.chain[0]).toEqual({ tile: '13', left: 1, right: 3 });
    expect(left.first).toBe(1);
    expect(currentPlayerId(left)).toBe('b');
  });

  it('refuses a tile that does not fit, one not held, and playing out of turn', () => {
    const s = position({ hands: { a: ['25', '00'], b: ['01'] }, line: ['35', '52'] });
    expect(errorOf(s, play('a', '25', 'left'))).toBe('illegalTile');
    expect(errorOf(s, play('a', '00', 'left'))).toBe('illegalTile');
    expect(errorOf(s, play('a', '44', 'left'))).toBe('tileNotInHand');
    expect(errorOf(s, play('b', '01', 'left'))).toBe('notYourTurn');
    expect(errorOf(s, play('x', '01', 'left'))).toBe('unknownPlayer');
    expect(errorOf(s, draw('a'))).toBe('mustPlay');
    expect(errorOf(s, pass('a'))).toBe('mustPlay');
    expect(errorOf(s, { type: 'nextRound' })).toBe('roundNotOver');
  });

  it('both ends the same number: either side will do', () => {
    const s = position({ hands: { a: ['25', '00'], b: ['01'] }, line: ['23', '32'] });
    expect(endsFor(s.chain, '25')).toEqual(['left']);
    expect(errorOf(s, play('a', '25', 'left'))).toBeNull();
    expect(errorOf(s, play('a', '25', 'right'))).toBeNull();
  });

  it('draws until a tile fits, then has to play', () => {
    let s = position({ hands: { a: ['00'], b: ['01'] }, line: ['35'], pile: ['44', '36', '11'] });
    expect(duty(s.chain, ['00'], 3, s.rules)).toBe('draw');
    const first = act(s, draw('a'));
    expect(first.events).toEqual([{ type: 'drew', playerId: 'a', tile: '11' }]);
    s = act(first.state, draw('a')).state;
    expect(s.hands.a).toEqual(['00', '11', '36']);
    expect(currentPlayerId(s)).toBe('a');
    expect(errorOf(s, draw('a'))).toBe('mustPlay');
  });

  it('passes only when there is nothing to draw', () => {
    const s = position({ hands: { a: ['00'], b: ['13'] }, line: ['35'] });
    const r = act(s, pass('a'));
    expect(currentPlayerId(r.state)).toBe('b');
    expect(r.state.lacks.a!.sort()).toEqual([3, 5]);
    expect(errorOf({ ...s, pile: ['11'] }, pass('a'))).toBe('mustDraw');
  });

  it('block: no drawing even with tiles in the pile', () => {
    const s = position({
      hands: { a: ['00'], b: ['13'] },
      line: ['35'],
      pile: ['11', '33'],
      rules: { mode: 'block', target: 0 },
    });
    expect(duty(s.chain, s.hands.a!, 2, s.rules)).toBe('pass');
    expect(errorOf(s, draw('a'))).toBe('nothingToDraw');
    expect(errorOf(s, pass('a'))).toBeNull();
  });
});

describe('ending a round', () => {
  it('the last tile wins, and scores the dots the others hold', () => {
    const s = position({ hands: { a: ['25'], b: ['01', '66'], c: ['44'] }, line: ['35'] });
    const r = act(s, play('a', '25', 'right'));
    expect(of(r.events, 'roundWon')[0]).toMatchObject({ playerId: 'a', reason: 'out', points: 21 });
    expect(r.state).toMatchObject({ status: 'over', winner: 'a' });
    expect(r.state.lastRound!.hands).toEqual({ a: [], b: ['01', '66'], c: ['44'] });
    expect(['a', 'b', 'c'].map((id) => placementOf(r.state, id))).toEqual([1, 3, 2]);
  });

  it('blocked: everyone passed, so the lightest hand wins', () => {
    let s = position({ hands: { a: ['00', '66'], b: ['04'] }, line: ['35'] });
    s = act(s, pass('a')).state;
    const r = act(s, pass('b'));
    expect(of(r.events, 'roundWon')[0]).toMatchObject({
      playerId: 'b',
      reason: 'blocked',
      points: 8,
    });
  });

  it('blocked with equal dots: fewer tiles, then the next in turn', () => {
    let s = position({ hands: { a: ['00', '04'], b: ['04'] }, line: ['35'] });
    s = act(s, pass('a')).state;
    expect(act(s, pass('b')).state.winner).toBe('b');
    let t = position({ hands: { a: ['04'], b: ['04'] }, line: ['35'] });
    t = act(t, pass('a')).state;
    expect(act(t, pass('b')).state.winner).toBe('a');
  });

  it('to 50: rounds go on until someone reaches it', () => {
    const rules: DominoRules = { mode: 'draw', target: 50 };
    const s = position({ hands: { a: ['25'], b: ['66', '56'] }, line: ['35'], rules });
    const r = act(s, play('a', '25', 'right'));
    expect(r.state).toMatchObject({ status: 'roundOver', winner: null });
    expect(r.state.scores.a).toBe(23);
    expect(errorOf(r.state, pass('b'))).toBe('notPlaying');
    const next = act(r.state, { type: 'nextRound' });
    expect(next.state).toMatchObject({ status: 'playing', round: r.state.round + 1 });
    expect(next.state.scores.a).toBe(23);
    const won = act({ ...s, scores: { a: 30, b: 0 } }, play('a', '25', 'right'));
    expect(won.state).toMatchObject({ status: 'over', winner: 'a' });
  });
});

describe('fives', () => {
  const rules: DominoRules = { mode: 'fives', target: 0 };

  it('counts the open ends, doubles twice', () => {
    const total = (line: string[]) => endsTotal(position({ hands: { a: [], b: [] }, line }).chain);
    expect(total(['55'])).toBe(10);
    expect(total(['14'])).toBe(5);
    expect(total(['35', '52'])).toBe(5);
    expect(total(['55', '50'])).toBe(10);
    expect(total(['55', '53', '33'])).toBe(16);
  });

  it('scores a multiple of five as it is played', () => {
    const s = position({ hands: { a: ['25', '00'], b: ['01'] }, line: ['52'], rules });
    const r = act(s, play('a', '25', 'right'));
    // Ends 5 and 5.
    expect(of(r.events, 'played')[0]!.points).toBe(10);
    expect(r.state.scores.a).toBe(10);
  });

  it('rounds the count to five, and the best score wins the round', () => {
    const s = position({
      hands: { a: ['25'], b: ['66', '01'] },
      line: ['35'],
      rules,
      scores: { a: 0, b: 40 },
    });
    const r = act(s, play('a', '25', 'right'));
    expect(r.state.scores.a).toBe(5 + 15);
    expect(r.state.winner).toBe('b');
  });
});

describe('leaving', () => {
  it('skips their turns and does not count their tiles', () => {
    const s = position({ hands: { a: ['25', '00'], b: ['66'], c: ['23'] }, line: ['35'] });
    const left = act(s, { type: 'forfeit', playerId: 'a' });
    expect(currentPlayerId(left.state)).toBe('b');
    expect(left.state.hands.a).toEqual([]);
    const r = act(left.state, pass('b'));
    expect(currentPlayerId(r.state)).toBe('c');
    const done = act(r.state, play('c', '23', 'left'));
    expect(of(done.events, 'roundWon')[0]).toMatchObject({ playerId: 'c', points: 12 });
    expect(placementOf(done.state, 'a')).toBe(3);
  });

  it('the last one standing wins', () => {
    const r = act(match(2).state, { type: 'forfeit', playerId: 'a' });
    expect(r.state).toMatchObject({ status: 'over', winner: 'b' });
    expect(errorOf(r.state, { type: 'forfeit', playerId: 'b' })).toBe('notPlaying');
  });

  it('between rounds, the others carry on', () => {
    const rules: DominoRules = { mode: 'draw', target: 100 };
    const s = position({ hands: { a: ['25'], b: ['66'], c: ['11'] }, line: ['35'], rules });
    const over = act(s, play('a', '25', 'right')).state;
    const gone = act(over, { type: 'forfeit', playerId: 'b' }).state;
    expect(gone.status).toBe('roundOver');
    const next = act(gone, { type: 'nextRound' }).state;
    expect(next.hands.b).toEqual([]);
    expect(currentPlayerId(next)).not.toBe('b');
  });
});

describe('what players see', () => {
  it('hides the other hands and the pile', () => {
    const { state, events } = match(3, 4);
    const view = viewFor(state, 'b');
    expect(view.hand).toEqual(state.hands.b);
    const text = JSON.stringify(view);
    for (const tile of [...state.hands.a!, ...state.hands.c!, ...state.pile]) {
      expect(text).not.toContain('"' + tile + '"');
    }
    expect(view).not.toHaveProperty('rng');
    expect(view.players.map((p) => p.count)).toEqual(
      ['a', 'b', 'c'].map((id) => state.hands[id]!.length),
    );
    expect(eventsFor(events, 'b')).toEqual(events);
    const drew: DominoEvent[] = [{ type: 'drew', playerId: 'a', tile: '12' }];
    expect(eventsFor(drew, 'b')).toEqual([{ type: 'drew', playerId: 'a', tile: null }]);
    expect(eventsFor(drew, 'a')).toEqual(drew);
  });

  it('shows every hand once the round is over', () => {
    const s = position({ hands: { a: ['25'], b: ['66'] }, line: ['35'] });
    const r = act(s, play('a', '25', 'right'));
    expect(viewFor(r.state, 'a').lastRound!.hands.b).toEqual(['66']);
  });
});

describe('whole matches', () => {
  it.each(['draw', 'block', 'fives'] as const)('%s: stays sound and always ends', (mode) => {
    for (let seed = 1; seed <= 40; seed++) {
      const n = 2 + (seed % 3);
      const target = ([0, 50, 100] as const)[seed % 3]!;
      const levels: BotLevel[] = ['easy', 'normal', 'hard', 'normal'];
      const { state, winnerId } = simulateMatch({
        seed,
        levels: levels.slice(0, n),
        rules: { mode, target },
        onStep: (s) => {
          const all = [...s.pile, ...Object.values(s.hands).flat(), ...s.chain.map((p) => p.tile)];
          expect(all.sort()).toEqual([...ALL_TILES].sort());
          for (let i = 1; i < s.chain.length; i++) {
            expect(s.chain[i]!.left).toBe(s.chain[i - 1]!.right);
          }
          expect(s.first).toBeLessThan(s.chain.length);
        },
      });
      if (target) expect(state.scores[winnerId]).toBeGreaterThanOrEqual(target);
      const places = state.players.map((p) => placementOf(state, p.id)).sort();
      expect(places).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    }
  });

  it('plays the same match from the same seed, and never changes a past state', () => {
    const run = () => simulateMatch({ seed: 9, levels: ['hard', 'normal', 'easy'] }).state;
    expect(run()).toEqual(run());
    const { state } = match(2, 3);
    const copy = JSON.parse(JSON.stringify(state)) as DominoState;
    applyAction(state, timeoutAction(state));
    applyAction(state, { type: 'forfeit', playerId: 'a' });
    expect(state).toEqual(copy);
  });

  it('better bots win more', () => {
    const wins = (a: BotLevel, b: BotLevel) => {
      let n = 0;
      for (let seed = 1; seed <= 400; seed++) {
        const flip = seed % 2 === 0;
        const { winnerId } = simulateMatch({
          seed,
          levels: flip ? [b, a] : [a, b],
          rules: { mode: 'draw', target: 100 },
        });
        if (winnerId === (flip ? 'bot1' : 'bot0')) n++;
      }
      return n / 400;
    };
    expect(wins('normal', 'easy')).toBeGreaterThan(0.53);
    expect(wins('hard', 'easy')).toBeGreaterThan(0.58);
    expect(wins('hard', 'normal')).toBeGreaterThan(0.52);
  });
});
