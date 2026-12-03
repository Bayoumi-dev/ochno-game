import { describe, expect, it } from 'vitest';

import {
  absoluteSquare,
  ARM_LENGTH,
  coloursFor,
  COLOURS,
  destination,
  HOME_COLUMN_LENGTH,
  HOME_COLUMN_START,
  HOME_PROGRESS,
  isSafeSquare,
  LAST_TRACK_PROGRESS,
  movableTokens,
  SAFE_SQUARES,
  STAR_OFFSET,
  START_OFFSET,
  TRACK_LENGTH,
} from '../index';

describe('board', () => {
  it('is the short board: arms of five squares, a 44-square lap', () => {
    // Pinned on purpose: the app draws this board, so a size change should be deliberate.
    expect(ARM_LENGTH).toBe(5);
    expect(TRACK_LENGTH).toBe(44);
    expect(LAST_TRACK_PROGRESS).toBe(42);
    expect(HOME_COLUMN_START).toBe(43);
    expect(HOME_COLUMN_LENGTH).toBe(4);
    expect(HOME_PROGRESS).toBe(47);
    expect(START_OFFSET).toEqual({ red: 0, green: 11, yellow: 22, blue: 33 });
    expect(STAR_OFFSET).toBe(6);
    expect(SAFE_SQUARES).toEqual([0, 6, 11, 17, 22, 28, 33, 39]);
  });

  it('maps progress to absolute squares from each start square', () => {
    expect(TRACK_LENGTH).toBe(4 * (START_OFFSET.green - START_OFFSET.red));
    expect(HOME_PROGRESS).toBe(HOME_COLUMN_START + HOME_COLUMN_LENGTH);
    expect(HOME_COLUMN_START).toBe(LAST_TRACK_PROGRESS + 1);
    expect(absoluteSquare('red', 0)).toBe(0);
    expect(absoluteSquare('green', 0)).toBe(START_OFFSET.green);
    // Yellow wraps past square 0 on its way round.
    expect(absoluteSquare('yellow', TRACK_LENGTH - START_OFFSET.yellow + 4)).toBe(4);
    // Last square before blue's home column, two short of its start square.
    expect(absoluteSquare('blue', LAST_TRACK_PROGRESS)).toBe(START_OFFSET.blue - 2);
    expect(absoluteSquare('red', LAST_TRACK_PROGRESS)).toBe(LAST_TRACK_PROGRESS);
  });

  it('has no absolute square in the yard, home column or home', () => {
    for (const colour of COLOURS) {
      expect(absoluteSquare(colour, -1)).toBeNull();
      for (let p = HOME_COLUMN_START; p <= HOME_PROGRESS; p++) {
        expect(absoluteSquare(colour, p)).toBeNull();
      }
    }
  });

  it('marks the start squares and stars as safe', () => {
    expect(SAFE_SQUARES).toHaveLength(8);
    for (const colour of COLOURS) {
      expect(isSafeSquare(START_OFFSET[colour])).toBe(true);
      expect(isSafeSquare(START_OFFSET[colour] + STAR_OFFSET)).toBe(true);
      expect(isSafeSquare(START_OFFSET[colour] + STAR_OFFSET - 1)).toBe(false);
      expect(isSafeSquare(START_OFFSET[colour] + 1)).toBe(false);
    }
  });

  it('needs a six to leave the yard and an exact roll to finish', () => {
    expect(destination(-1, 5)).toBeNull();
    expect(destination(-1, 6)).toBe(0);
    expect(destination(LAST_TRACK_PROGRESS, 1)).toBe(HOME_COLUMN_START); // Into the home column.
    expect(destination(HOME_PROGRESS - 3, 3)).toBe(HOME_PROGRESS);
    expect(destination(HOME_PROGRESS - 3, 4)).toBeNull();
    expect(destination(HOME_PROGRESS, 1)).toBeNull();
    const tokens = [-1, HOME_PROGRESS - 3, 10, HOME_PROGRESS];
    expect(movableTokens(tokens, 4)).toEqual([2]);
    expect(movableTokens(tokens, 6)).toEqual([0, 2]);
  });

  it('assigns colours by player count', () => {
    expect(coloursFor(2)).toEqual(['red', 'yellow']);
    expect(coloursFor(3)).toEqual(['red', 'green', 'yellow']);
    expect(coloursFor(4)).toEqual(['red', 'green', 'yellow', 'blue']);
    expect(() => coloursFor(1)).toThrow();
    expect(() => coloursFor(5)).toThrow();
  });
});
