import { describe, expect, it } from 'vitest';

import {
  canPlay,
  cardPoints,
  DEFAULT_RULES,
  handPoints,
  type Card,
  type TableState,
} from '../index';
import { act, num, wild, wild4 } from './helpers';

const on = (
  topCard: Card,
  currentSuit = 'suit' in topCard ? topCard.suit : 'ember',
  pendingDraw = 0,
): TableState => ({
  topCard,
  currentSuit,
  pendingDraw,
});

describe('canPlay', () => {
  const rules = DEFAULT_RULES;
  const stacking = { ...DEFAULT_RULES, stackDraws: true };

  it('matches the suit in play', () => {
    expect(canPlay(num('tide', 3), on(num('tide', 7)), rules)).toBe(true);
    expect(canPlay(act('tide', 'skip'), on(num('tide', 7)), rules)).toBe(true);
  });

  it('matches the number', () => {
    expect(canPlay(num('ember', 7), on(num('tide', 7)), rules)).toBe(true);
    expect(canPlay(num('ember', 6), on(num('tide', 7)), rules)).toBe(false);
  });

  it('matches the action symbol across suits', () => {
    expect(canPlay(act('volt', 'reverse'), on(act('moss', 'reverse')), rules)).toBe(true);
    expect(canPlay(act('volt', 'skip'), on(act('moss', 'reverse')), rules)).toBe(false);
  });

  it('lets wilds go on anything', () => {
    expect(canPlay(wild(), on(num('tide', 7)), rules)).toBe(true);
    expect(canPlay(wild4(), on(act('moss', 'drawTwo')), rules)).toBe(true);
  });

  it('follows the suit chosen for a wild, not the wild itself', () => {
    expect(canPlay(num('volt', 2), on(wild(), 'volt'), rules)).toBe(true);
    expect(canPlay(num('tide', 2), on(wild(), 'volt'), rules)).toBe(false);
  });

  it('only allows stacking cards while a draw is pending', () => {
    const pending = on(act('moss', 'drawTwo'), 'moss', 2);
    expect(canPlay(num('moss', 3), pending, stacking)).toBe(false);
    expect(canPlay(act('tide', 'drawTwo'), pending, stacking)).toBe(true);
    expect(canPlay(wild4(), pending, stacking)).toBe(true);
    expect(canPlay(act('tide', 'drawTwo'), on(wild4(), 'tide', 4), stacking)).toBe(false);
    expect(canPlay(act('tide', 'drawTwo'), pending, rules)).toBe(false);
  });
});

describe('points', () => {
  it('scores numbers at face value, actions 20, wilds 50', () => {
    expect(cardPoints(num('tide', 9))).toBe(9);
    expect(cardPoints(act('tide', 'reverse'))).toBe(20);
    expect(cardPoints(wild4())).toBe(50);
    expect(handPoints([num('tide', 4), act('moss', 'skip'), wild()])).toBe(74);
  });
});
