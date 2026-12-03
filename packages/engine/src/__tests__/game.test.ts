import { describe, expect, it } from 'vitest';

import { applyAction, createMatch, DECK_SIZE, viewFor, type GameState } from '../index';
import { act, handOf, num, ok, rejects, table, turnOf, wild, wild4 } from './helpers';

const players = (n: number) => ['a', 'b', 'c', 'd'].slice(0, n).map((id) => ({ id, name: id }));

function totalCards(s: GameState) {
  const r = s.round;
  return (
    Object.values(r.hands).reduce((n, h) => n + h.length, 0) +
    r.drawPile.length +
    r.discardPile.length
  );
}

describe('createMatch', () => {
  it('deals seven cards each and flips a non-wild', () => {
    const { state, events } = createMatch({ players: players(4), seed: 7 });
    for (const id of ['a', 'b', 'c', 'd']) {
      // The first player may have drawn 2 if a Draw Two was flipped.
      expect(handOf(state, id).length).toBeGreaterThanOrEqual(7);
    }
    expect(state.round.discardPile).toHaveLength(1);
    expect(state.round.discardPile[0]!.kind).not.toMatch(/wild/);
    expect(totalCards(state)).toBe(DECK_SIZE);
    expect(events[0]!.type).toBe('roundStarted');
    expect(state.version).toBe(0);
  });

  it('is deterministic for a seed', () => {
    const a = createMatch({ players: players(3), seed: 99 });
    const b = createMatch({ players: players(3), seed: 99 });
    const c = createMatch({ players: players(3), seed: 100 });
    expect(a).toEqual(b);
    expect(a.state.round.hands).not.toEqual(c.state.round.hands);
  });

  it('rejects bad player lists', () => {
    expect(() => createMatch({ players: players(1), seed: 1 })).toThrow();
    expect(() =>
      createMatch({ players: [...players(2), { id: 'a', name: 'x' }], seed: 1 }),
    ).toThrow();
  });
});

describe('playing cards', () => {
  it('plays a matching card and passes the turn', () => {
    const card = num('moss', 2);
    const s = table({
      hands: { a: [card, num('tide', 1)], b: [num('volt', 1)], c: [num('volt', 2)] },
    });
    const { state, events } = ok(s, { type: 'play', playerId: 'a', cardId: card.id });
    expect(handOf(state, 'a')).toHaveLength(1);
    expect(state.round.discardPile.at(-1)).toEqual(card);
    expect(turnOf(state)).toBe('b');
    expect(state.version).toBe(s.version + 1);
    expect(events.map((e) => e.type)).toEqual(['cardPlayed', 'turnStarted']);
  });

  it('rejects illegal moves', () => {
    const bad = num('tide', 1);
    const s = table({ hands: { a: [bad, num('moss', 1)], b: [num('moss', 3)] } });
    rejects(s, { type: 'play', playerId: 'a', cardId: bad.id }, 'illegalCard');
    rejects(s, { type: 'play', playerId: 'a', cardId: 'nope' }, 'cardNotInHand');
    rejects(s, { type: 'play', playerId: 'b', cardId: handOf(s, 'b')[0]!.id }, 'notYourTurn');
    rejects(s, { type: 'play', playerId: 'zed', cardId: bad.id }, 'unknownPlayer');
  });

  it('requires a suit for wilds, and only for wilds', () => {
    const w = wild();
    const m = num('moss', 1);
    const s = table({ hands: { a: [w, m, num('tide', 1)], b: [num('volt', 3)] } });
    rejects(s, { type: 'play', playerId: 'a', cardId: w.id }, 'suitRequired');
    rejects(s, { type: 'play', playerId: 'a', cardId: m.id, chosenSuit: 'tide' }, 'suitNotAllowed');
    const { state } = ok(s, { type: 'play', playerId: 'a', cardId: w.id, chosenSuit: 'volt' });
    expect(state.round.currentSuit).toBe('volt');
  });

  it('never mutates the state it was given', () => {
    const card = num('moss', 2);
    const s = table({ hands: { a: [card, num('tide', 1)], b: [num('volt', 1)] } });
    const before = JSON.parse(JSON.stringify(s)) as GameState;
    ok(s, { type: 'play', playerId: 'a', cardId: card.id });
    expect(s).toEqual(before);
  });
});

describe('action cards', () => {
  it('Skip skips the next player', () => {
    const skip = act('moss', 'skip');
    const s = table({
      hands: { a: [skip, num('tide', 1)], b: [num('tide', 2)], c: [num('tide', 3)] },
    });
    const { state, events } = ok(s, { type: 'play', playerId: 'a', cardId: skip.id });
    expect(turnOf(state)).toBe('c');
    expect(events).toContainEqual({ type: 'turnSkipped', playerId: 'b' });
  });

  it('Reverse flips the direction with three or more players', () => {
    const rev = act('moss', 'reverse');
    const s = table({
      hands: { a: [rev, num('tide', 1)], b: [num('tide', 2)], c: [num('tide', 3)] },
    });
    const { state } = ok(s, { type: 'play', playerId: 'a', cardId: rev.id });
    expect(state.round.direction).toBe(-1);
    expect(turnOf(state)).toBe('c');
  });

  it('Reverse acts as Skip with two players', () => {
    const rev = act('moss', 'reverse');
    const s = table({ hands: { a: [rev, num('tide', 1)], b: [num('tide', 2)] } });
    const { state } = ok(s, { type: 'play', playerId: 'a', cardId: rev.id });
    expect(state.round.direction).toBe(1);
    expect(turnOf(state)).toBe('a');
  });

  it('Draw Two makes the next player draw two and lose their turn', () => {
    const d2 = act('moss', 'drawTwo');
    const s = table({
      hands: { a: [d2, num('tide', 1)], b: [num('tide', 2)], c: [num('tide', 3)] },
      drawPile: [num('volt', 1), num('volt', 2), num('volt', 3)],
    });
    const { state } = ok(s, { type: 'play', playerId: 'a', cardId: d2.id });
    expect(handOf(state, 'b')).toHaveLength(3);
    expect(turnOf(state)).toBe('c');
  });

  it('Wild +4 makes the next player draw four', () => {
    const w4 = wild4();
    const s = table({
      hands: { a: [w4, num('tide', 1)], b: [num('tide', 2)], c: [num('tide', 3)] },
      drawPile: [1, 2, 3, 4, 5].map((v) => num('volt', v as 1)),
    });
    const { state } = ok(s, { type: 'play', playerId: 'a', cardId: w4.id, chosenSuit: 'tide' });
    expect(handOf(state, 'b')).toHaveLength(5);
    expect(turnOf(state)).toBe('c');
    expect(state.round.currentSuit).toBe('tide');
  });

  it('stacks draw penalties when the house rule is on', () => {
    const d2a = act('moss', 'drawTwo');
    const d2b = act('tide', 'drawTwo');
    const s = table(
      {
        hands: { a: [d2a, num('tide', 1)], b: [d2b, num('tide', 2)], c: [num('volt', 3)] },
        drawPile: [1, 2, 3, 4, 5, 6].map((v) => num('volt', v as 1)),
      },
      { rules: { stackDraws: true } },
    );
    let { state } = ok(s, { type: 'play', playerId: 'a', cardId: d2a.id });
    expect(state.round.pendingDraw).toBe(2);
    expect(turnOf(state)).toBe('b');
    ({ state } = ok(state, { type: 'play', playerId: 'b', cardId: d2b.id }));
    expect(state.round.pendingDraw).toBe(4);
    rejects(
      state,
      { type: 'play', playerId: 'c', cardId: handOf(state, 'c')[0]!.id },
      'illegalCard',
    );
    ({ state } = ok(state, { type: 'draw', playerId: 'c' }));
    expect(handOf(state, 'c')).toHaveLength(5);
    expect(state.round.pendingDraw).toBe(0);
    expect(turnOf(state)).toBe('a');
  });
});

describe('drawing', () => {
  it('ends the turn when the drawn card is unplayable', () => {
    const s = table({
      hands: { a: [num('tide', 1)], b: [num('tide', 2)] },
      drawPile: [num('volt', 1)],
    });
    const { state, events } = ok(s, { type: 'draw', playerId: 'a' });
    expect(handOf(state, 'a')).toHaveLength(2);
    expect(turnOf(state)).toBe('b');
    expect(events.map((e) => e.type)).toEqual(['cardsDrawn', 'turnPassed', 'turnStarted']);
  });

  it('lets you play a playable drawn card, or pass', () => {
    const drawn = num('moss', 8);
    const other = num('tide', 1);
    const s = table({ hands: { a: [other], b: [num('tide', 2)] }, drawPile: [drawn] });
    const { state } = ok(s, { type: 'draw', playerId: 'a' });
    expect(turnOf(state)).toBe('a');
    expect(state.round.drawnCardId).toBe(drawn.id);
    rejects(state, { type: 'draw', playerId: 'a' }, 'mustPlayDrawnCardOrPass');

    const played = ok(state, { type: 'play', playerId: 'a', cardId: drawn.id }).state;
    expect(turnOf(played)).toBe('b');

    const passed = ok(state, { type: 'pass', playerId: 'a' }).state;
    expect(turnOf(passed)).toBe('b');
    expect(passed.round.drawnCardId).toBeNull();
  });

  it('only allows the drawn card to be played', () => {
    const drawn = num('moss', 8);
    const keep = num('moss', 1);
    const s = table({ hands: { a: [keep], b: [num('tide', 2)] }, drawPile: [drawn] });
    // `keep` was playable already; after drawing, only the drawn card may be played.
    const { state } = ok(s, { type: 'draw', playerId: 'a' });
    rejects(state, { type: 'play', playerId: 'a', cardId: keep.id }, 'mustPlayDrawnCardOrPass');
  });

  it('rejects passing without drawing first', () => {
    const s = table({ hands: { a: [num('tide', 1)], b: [num('tide', 2)] } });
    rejects(s, { type: 'pass', playerId: 'a' }, 'nothingToPass');
  });

  it('keeps drawing until playable with that house rule', () => {
    const s = table(
      {
        hands: { a: [num('tide', 1)], b: [num('tide', 2)] },
        // pop() takes from the end: volt 1, volt 2, then moss 9 (playable)
        drawPile: [num('ember', 3), num('moss', 9), num('volt', 2), num('volt', 1)],
      },
      { rules: { drawUntilPlayable: true } },
    );
    const { state, events } = ok(s, { type: 'draw', playerId: 'a' });
    expect(handOf(state, 'a')).toHaveLength(4);
    expect(state.round.drawnCardId).not.toBeNull();
    expect(events.filter((e) => e.type === 'cardsDrawn')).toHaveLength(1);
  });

  it('reshuffles the discard pile when the draw pile runs out', () => {
    const top = num('moss', 4);
    const s = table({
      hands: { a: [num('tide', 1)], b: [num('tide', 2)] },
      drawPile: [],
      discardPile: [num('volt', 1), num('volt', 2), top],
    });
    const { state, events } = ok(s, { type: 'draw', playerId: 'a' });
    expect(events[0]!.type).toBe('deckReshuffled');
    expect(state.round.discardPile).toEqual([top]);
    expect(state.round.drawPile).toHaveLength(1);
  });

  it('passes the turn when there is nothing left to draw', () => {
    const s = table({ hands: { a: [num('tide', 1)], b: [num('tide', 2)] }, drawPile: [] });
    const { state } = ok(s, { type: 'draw', playerId: 'a' });
    expect(handOf(state, 'a')).toHaveLength(1);
    expect(turnOf(state)).toBe('b');
  });
});

describe('Ochno!', () => {
  const setup = () => {
    const last = num('moss', 1);
    const keep = num('tide', 9);
    const s = table({
      hands: { a: [last, keep], b: [num('moss', 2), num('volt', 7)], c: [num('ember', 3)] },
      drawPile: [1, 2, 3, 4].map((v) => num('volt', v as 1)),
    });
    return { s, last, keep };
  };

  it('can be called at two cards, and protects you', () => {
    const { s, last } = setup();
    let { state } = ok(s, { type: 'callOchno', playerId: 'a' });
    ({ state } = ok(state, { type: 'play', playerId: 'a', cardId: last.id }));
    expect(state.round.ochnoVulnerable).toBeNull();
    rejects(state, { type: 'catchOchno', playerId: 'b', targetId: 'a' }, 'cannotCatch');
  });

  it('can only be called with two cards or fewer', () => {
    const s = table({
      hands: { a: [num('tide', 1), num('tide', 2), num('tide', 3)], b: [num('tide', 4)] },
    });
    rejects(s, { type: 'callOchno', playerId: 'a' }, 'cannotCallOchno');
  });

  it('forgetting lets others catch you for two cards', () => {
    const { s, last } = setup();
    let { state } = ok(s, { type: 'play', playerId: 'a', cardId: last.id });
    expect(state.round.ochnoVulnerable).toBe('a');
    rejects(state, { type: 'catchOchno', playerId: 'a', targetId: 'a' }, 'cannotCatch');
    const caught = ok(state, { type: 'catchOchno', playerId: 'c', targetId: 'a' });
    state = caught.state;
    expect(handOf(state, 'a')).toHaveLength(3);
    expect(caught.events[0]).toEqual({ type: 'ochnoCaught', playerId: 'c', targetId: 'a' });
    rejects(state, { type: 'catchOchno', playerId: 'b', targetId: 'a' }, 'cannotCatch');
  });

  it('a late call still saves you before anyone catches', () => {
    const { s, last } = setup();
    let { state } = ok(s, { type: 'play', playerId: 'a', cardId: last.id });
    ({ state } = ok(state, { type: 'callOchno', playerId: 'a' }));
    rejects(state, { type: 'catchOchno', playerId: 'b', targetId: 'a' }, 'cannotCatch');
  });

  it('the chance to catch ends when the next player acts', () => {
    const { s, last } = setup();
    let { state } = ok(s, { type: 'play', playerId: 'a', cardId: last.id });
    ({ state } = ok(state, { type: 'play', playerId: 'b', cardId: handOf(state, 'b')[0]!.id }));
    rejects(state, { type: 'catchOchno', playerId: 'c', targetId: 'a' }, 'cannotCatch');
  });
});

describe('ending rounds and matches', () => {
  it('scores the cards left in the other hands', () => {
    const last = num('moss', 3);
    const s = table({
      hands: { a: [last], b: [num('tide', 9), act('volt', 'skip')], c: [wild()] },
    });
    const { state, events } = ok(s, { type: 'play', playerId: 'a', cardId: last.id });
    expect(state.status).toBe('roundOver');
    expect(state.scores.a).toBe(9 + 20 + 50);
    expect(events.at(-1)).toMatchObject({ type: 'roundWon', playerId: 'a', points: 79 });
    rejects(state, { type: 'draw', playerId: 'b' }, 'notPlaying');
  });

  it('a final Draw Two still makes the next player draw, and those cards count', () => {
    const last = act('moss', 'drawTwo');
    const s = table({
      hands: { a: [last], b: [num('tide', 1)] },
      drawPile: [num('volt', 5), num('volt', 6)],
    });
    const { state } = ok(s, { type: 'play', playerId: 'a', cardId: last.id });
    expect(state.scores.a).toBe(1 + 5 + 6);
  });

  it('starts the next round with the next dealer', () => {
    const last = num('moss', 3);
    const s = table({ hands: { a: [last], b: [num('tide', 9)] } });
    let { state } = ok(s, { type: 'play', playerId: 'a', cardId: last.id });
    const dealer = state.round.dealer;
    rejects(s, { type: 'nextRound' }, 'roundNotOver');
    ({ state } = ok(state, { type: 'nextRound' }));
    expect(state.status).toBe('playing');
    expect(state.round.number).toBe(s.round.number + 1);
    expect(state.round.dealer).toBe((dealer + 1) % 2);
    expect(totalCards(state)).toBe(DECK_SIZE);
    expect(state.scores.a).toBe(9);
  });

  it('ends the match at the target score', () => {
    const last = num('moss', 3);
    const s = table({ hands: { a: [last], b: [wild4()] } }, { rules: { targetScore: 50 } });
    const { state, events } = ok(s, { type: 'play', playerId: 'a', cardId: last.id });
    expect(state.status).toBe('matchOver');
    expect(state.matchWinner).toBe('a');
    expect(events.at(-1)).toMatchObject({ type: 'matchWon', playerId: 'a' });
    expect(applyAction(state, { type: 'nextRound' }).ok).toBe(false);
  });

  it('ends the match after one round when singleRound is on, whatever the points', () => {
    const last = num('moss', 3);
    // b's last card is a 0: the round is worth 0 points, still a win.
    const s = table(
      { hands: { a: [last], b: [num('tide', 0)] } },
      { rules: { singleRound: true, targetScore: 500 } },
    );
    const { state, events } = ok(s, { type: 'play', playerId: 'a', cardId: last.id });
    expect(state).toMatchObject({ status: 'matchOver', matchWinner: 'a' });
    expect(events.at(-1)).toMatchObject({ type: 'matchWon', playerId: 'a' });
  });
});

describe('leaving the match (forfeit)', () => {
  it('ends a two-player match at once: the other player wins', () => {
    const { state: s } = createMatch({ players: players(2), seed: 5 });
    const leaver = turnOf(s) === 'a' ? 'b' : 'a';
    const handSize = handOf(s, leaver).length;
    const { state, events } = ok(s, { type: 'forfeit', playerId: leaver });
    const winner = leaver === 'a' ? 'b' : 'a';
    expect(events).toEqual([
      { type: 'playerLeft', playerId: leaver },
      { type: 'matchWon', playerId: winner, scores: { a: 0, b: 0 } },
    ]);
    expect(state).toMatchObject({ status: 'matchOver', matchWinner: winner, out: [leaver] });
    expect(handOf(state, leaver)).toEqual([]);
    expect(state.round.drawPile).toHaveLength(s.round.drawPile.length + handSize);
    expect(totalCards(state)).toBe(DECK_SIZE);
    rejects(state, { type: 'forfeit', playerId: winner }, 'notPlaying');
  });

  it('works on their own turn too', () => {
    const s = table({ hands: { a: [num('moss', 1)], b: [num('moss', 2)] } });
    const { state } = ok(s, { type: 'forfeit', playerId: 'a' });
    expect(state).toMatchObject({ status: 'matchOver', matchWinner: 'b' });
  });

  it('lets three players go on with two, skipping the one who left', () => {
    const s = table({
      hands: { a: [num('moss', 1), num('moss', 7)], b: [num('tide', 2)], c: [num('moss', 3)] },
    });
    const left = ok(s, { type: 'forfeit', playerId: 'b' });
    let state = left.state;
    expect(left.events).toEqual([{ type: 'playerLeft', playerId: 'b' }]);
    expect(viewFor(state, 'a').players.map((p) => p.left)).toEqual([false, true, false]);
    expect(state.status).toBe('playing');
    expect(turnOf(state)).toBe('a');
    expect(state.round.drawPile).toHaveLength(1);

    ({ state } = ok(state, { type: 'play', playerId: 'a', cardId: handOf(state, 'a')[0]!.id }));
    expect(turnOf(state)).toBe('c');
    rejects(state, { type: 'draw', playerId: 'b' }, 'unknownPlayer');
    rejects(state, { type: 'callOchno', playerId: 'b' }, 'unknownPlayer');
    rejects(state, { type: 'forfeit', playerId: 'b' }, 'unknownPlayer');
    ({ state } = ok(state, { type: 'play', playerId: 'c', cardId: handOf(state, 'c')[0]!.id }));
    expect(state.status).toBe('roundOver');
  });

  it('moves the turn on when they leave on their turn, and drops a stacked penalty', () => {
    const s = table(
      { hands: { a: [num('moss', 1)], b: [num('tide', 2)], c: [num('moss', 3)] }, pendingDraw: 4 },
      { rules: { stackDraws: true } },
    );
    const { state, events } = ok(s, { type: 'forfeit', playerId: 'a' });
    expect(events).toEqual([
      { type: 'playerLeft', playerId: 'a' },
      { type: 'turnStarted', playerId: 'b' },
    ]);
    expect(state.round.pendingDraw).toBe(0);
    expect(state.round.drawnCardId).toBeNull();
  });

  it('follows the direction and makes Reverse a Skip once two are left', () => {
    const rev = act('moss', 'reverse');
    const s = table({
      hands: {
        a: [rev, num('moss', 4)],
        b: [num('tide', 2)],
        c: [num('moss', 3)],
        d: [num('volt', 1)],
      },
      direction: -1,
    });
    let { state } = ok(s, { type: 'forfeit', playerId: 'd' });
    // Going backwards from a, d is skipped: c is next.
    ({ state } = ok(state, { type: 'play', playerId: 'a', cardId: num4(state) }));
    expect(turnOf(state)).toBe('c');

    const two = ok(
      table({ hands: { a: [rev, num('moss', 4)], b: [num('tide', 2)], c: [num('moss', 3)] } }),
      {
        type: 'forfeit',
        playerId: 'c',
      },
    ).state;
    const { state: after, events } = ok(two, { type: 'play', playerId: 'a', cardId: rev.id });
    expect(events.map((e) => e.type)).toEqual(['cardPlayed', 'turnSkipped', 'turnStarted']);
    expect(turnOf(after)).toBe('a');

    function num4(st: GameState) {
      return handOf(st, 'a').find((c) => c.kind === 'number')!.id;
    }
  });

  it('closes an open catch on the player who left', () => {
    const s = table({
      hands: { a: [num('moss', 1)], b: [num('tide', 2)], c: [num('moss', 3)] },
      ochnoVulnerable: 'c',
      ochnoCalled: ['c'],
    });
    const { state } = ok(s, { type: 'forfeit', playerId: 'c' });
    expect(state.round.ochnoVulnerable).toBeNull();
    expect(state.round.ochnoCalled).toEqual([]);
    rejects(state, { type: 'catchOchno', playerId: 'a', targetId: 'c' }, 'cannotCatch');
  });

  it('works between rounds, and later deals skip the player who left', () => {
    const last = num('moss', 3);
    const s = table({
      hands: { a: [last], b: [num('tide', 9)], c: [num('volt', 1)] },
      dealer: 0,
    });
    let { state } = ok(s, { type: 'play', playerId: 'a', cardId: last.id });
    expect(state.status).toBe('roundOver');
    ({ state } = ok(state, { type: 'forfeit', playerId: 'b' }));
    expect(state.status).toBe('roundOver');
    ({ state } = ok(state, { type: 'nextRound' }));
    // The deal passes from a to c (b is out), and b gets no cards.
    expect(state.round.dealer).toBe(2);
    expect(handOf(state, 'b')).toEqual([]);
    expect(handOf(state, 'a').length).toBeGreaterThanOrEqual(7);
    expect(handOf(state, 'c').length).toBeGreaterThanOrEqual(7);
    expect(turnOf(state)).not.toBe('b');
    expect(totalCards(state)).toBe(DECK_SIZE);
  });

  it('wins the match for the last player even mid-round', () => {
    const s = table({ hands: { a: [num('moss', 1)], b: [num('tide', 2)], c: [num('moss', 3)] } });
    s.scores = { a: 120, b: 30, c: 0 };
    let { state } = ok(s, { type: 'forfeit', playerId: 'a' });
    const { state: over, events } = ok(state, { type: 'forfeit', playerId: 'b' });
    state = over;
    expect(state).toMatchObject({ status: 'matchOver', matchWinner: 'c', out: ['a', 'b'] });
    expect(events.at(-1)).toEqual({ type: 'matchWon', playerId: 'c', scores: s.scores });
  });
});
