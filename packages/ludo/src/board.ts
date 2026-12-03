import type { TokenIndex } from './state';

/**
 * The Ludo board. Each colour walks the same 52-square main track, starting from its
 * own start square, then turns into a private 5-square home column and finishes.
 *
 * A token's position is stored as its *progress* along its own colour's path:
 * - `-1` (BASE): still in the yard
 * - `0..42`: on the main track (0 is the colour's start square)
 * - `43..46`: in the colour's private home column
 * - `47` (HOME_PROGRESS): finished
 *
 * The board is a short one: each arm of the cross is ARM_LENGTH (5) squares long, not the
 * classic 6, so a lap is 44 squares instead of 52 and games are quicker.
 */

/** Colours in seat-board order, clockwise. */
export const COLOURS = ['red', 'green', 'yellow', 'blue'] as const;
export type Colour = (typeof COLOURS)[number];

/** Squares along each arm of the cross (the classic board has 6). */
export const ARM_LENGTH = 5;
/** Squares each colour's quarter of the track has: two sides of an arm and its tip. */
export const QUARTER_LENGTH = 2 * ARM_LENGTH + 1;
/** Squares on the shared main track. */
export const TRACK_LENGTH = 4 * QUARTER_LENGTH;
/** Progress of a token still in its yard. */
export const BASE = -1;
/** Last progress value on the main track; one more step enters the home column. */
export const LAST_TRACK_PROGRESS = TRACK_LENGTH - 2;
/** First progress value inside the private home column. */
export const HOME_COLUMN_START = TRACK_LENGTH - 1;
/** Squares in each colour's private home column. */
export const HOME_COLUMN_LENGTH = ARM_LENGTH - 1;
/** Progress of a finished token. */
export const HOME_PROGRESS = HOME_COLUMN_START + HOME_COLUMN_LENGTH;
export const TOKENS_PER_PLAYER = 4;
/** Die value needed to bring a token out of the yard. */
export const RELEASE_ROLL = 6;

/** Absolute main-track square of each colour's start square. */
export const START_OFFSET: Readonly<Record<Colour, number>> = {
  red: 0,
  green: QUARTER_LENGTH,
  yellow: 2 * QUARTER_LENGTH,
  blue: 3 * QUARTER_LENGTH,
};

/** A star sits this many squares after each start square, on the next arm's near side. */
export const STAR_OFFSET = 2 * ARM_LENGTH - 4;

/** Squares where tokens can't be captured: the four start squares and the four stars. */
export const SAFE_SQUARES: readonly number[] = Object.values(START_OFFSET)
  .flatMap((start) => [start, start + STAR_OFFSET])
  .sort((a, b) => a - b);

/**
 * The absolute main-track square (0..51) of a token of `colour` at `progress`,
 * or null when the token is in the yard, in its home column, or finished.
 */
export function absoluteSquare(colour: Colour, progress: number): number | null {
  if (progress < 0 || progress > LAST_TRACK_PROGRESS) return null;
  return (START_OFFSET[colour] + progress) % TRACK_LENGTH;
}

export function isSafeSquare(square: number): boolean {
  return SAFE_SQUARES.includes(square);
}

/** Where a token at `progress` ends up after a roll of `die`, or null if it can't move. */
export function destination(progress: number, die: number): number | null {
  if (progress === HOME_PROGRESS) return null;
  if (progress === BASE) return die === RELEASE_ROLL ? 0 : null;
  const to = progress + die;
  return to <= HOME_PROGRESS ? to : null; // An exact roll is needed to finish.
}

/** Indices of the tokens among `tokens` that can move by `die`. */
export function movableTokens(tokens: readonly number[], die: number): TokenIndex[] {
  const out: TokenIndex[] = [];
  tokens.forEach((progress, i) => {
    if (destination(progress, die) !== null) out.push(i as TokenIndex);
  });
  return out;
}

/** Colours used for a given number of players, in seat order. */
export function coloursFor(playerCount: number): Colour[] {
  switch (playerCount) {
    case 2:
      return ['red', 'yellow']; // Opposite corners.
    case 3:
      return ['red', 'green', 'yellow'];
    case 4:
      return [...COLOURS];
    default:
      throw new Error(`Ludo needs 2–4 players, got ${playerCount}`);
  }
}
