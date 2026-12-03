import {
  ARM_LENGTH,
  COLOURS,
  HOME_COLUMN_LENGTH,
  HOME_COLUMN_START,
  HOME_PROGRESS,
  SAFE_SQUARES,
  QUARTER_LENGTH,
  START_OFFSET,
  TRACK_LENGTH,
  type Colour,
} from '@ochno/ludo';

import { suitColor } from '@/design/tokens';

/**
 * The Ludo board is a square grid: a cross of four arms (3 squares wide, ARM_LENGTH long)
 * around a 3 × 3 middle, with a yard in each corner. Positions are cells: [column, row],
 * with the top-left yard's start square as path square 0 and the path running clockwise.
 */
export type Cell = readonly [number, number];
export type Corner = 'TL' | 'TR' | 'BR' | 'BL';

/** Squares along each arm (the yards are ARM × ARM). */
export const ARM = ARM_LENGTH;
/** Cells across the board. */
export const GRID = 2 * ARM + 3;
/** First and last column (or row) of the middle band. */
const MID0 = ARM;
const MID2 = ARM + 2;
const LAST = GRID - 1;

/** Each colour is one of the four suit colours. */
export const LUDO_COLOR: Record<Colour, string> = {
  red: suitColor.ember,
  green: suitColor.moss,
  yellow: suitColor.volt,
  blue: suitColor.tide,
};
/** Light tints for the yard slots. */
export const LUDO_TINT: Record<Colour, string> = {
  red: '#F9D7D0',
  green: '#CDEBDC',
  yellow: '#FCEDC0',
  blue: '#D3DEF8',
};

function buildPath(): Cell[] {
  const p: Cell[] = [];
  for (let x = 1; x < MID0; x++) p.push([x, MID0]);
  for (let y = MID0 - 1; y >= 0; y--) p.push([MID0, y]);
  p.push([MID0 + 1, 0], [MID2, 0]);
  for (let y = 1; y < MID0; y++) p.push([MID2, y]);
  for (let x = MID2 + 1; x <= LAST; x++) p.push([x, MID0]);
  p.push([LAST, MID0 + 1], [LAST, MID2]);
  for (let x = LAST - 1; x > MID2; x--) p.push([x, MID2]);
  for (let y = MID2 + 1; y <= LAST; y++) p.push([MID2, y]);
  p.push([MID0 + 1, LAST], [MID0, LAST]);
  for (let y = LAST - 1; y > MID2; y--) p.push([MID0, y]);
  for (let x = MID0 - 1; x >= 0; x--) p.push([x, MID2]);
  p.push([0, MID0 + 1], [0, MID0]);
  return p;
}

/** The main-track cells (TRACK_LENGTH of them), clockwise from the top-left start square. */
export const PATH: readonly Cell[] = buildPath();

const CORNERS: readonly Corner[] = ['TL', 'TR', 'BR', 'BL'];
/** Path square of each corner's start square. */
export const CORNER_START: Record<Corner, number> = {
  TL: 0,
  TR: QUARTER_LENGTH,
  BR: 2 * QUARTER_LENGTH,
  BL: 3 * QUARTER_LENGTH,
};
const inward = Array.from({ length: HOME_COLUMN_LENGTH }, (_, i) => i + 1);
/** Each corner's home column, from the track inwards. */
export const HOME_COLUMN: Record<Corner, readonly Cell[]> = {
  TL: inward.map((i) => [i, MID0 + 1] as const),
  TR: inward.map((i) => [MID0 + 1, i] as const),
  BR: inward.map((i) => [LAST - i, MID0 + 1] as const),
  BL: inward.map((i) => [MID0 + 1, LAST - i] as const),
};
/** Top-left cell of each corner's ARM × ARM yard. */
export const YARD: Record<Corner, Cell> = {
  TL: [0, 0],
  TR: [MID2 + 1, 0],
  BR: [MID2 + 1, MID2 + 1],
  BL: [0, MID2 + 1],
};
/** Where finished tokens gather in the middle (cell coordinates of their centre). */
export const FINISH: Record<Corner, Cell> = {
  TL: [MID0 + 0.6, MID0 + 1.5],
  TR: [MID0 + 1.5, MID0 + 0.6],
  BR: [MID0 + 2.4, MID0 + 1.5],
  BL: [MID0 + 1.5, MID0 + 2.4],
};
/** Centre of yard slot `slot` (0–3), relative to the yard's top-left corner, in cells. */
export function slotCentre(slot: number): Cell {
  const first = ARM / 2 - 1;
  return [first + (slot % 2) * 2, first + Math.floor(slot / 2) * 2];
}

/** Your colour always sits bottom left; the others follow clockwise. */
export function cornerOf(colour: Colour, you: Colour): Corner {
  const shift = COLOURS.indexOf(colour) - COLOURS.indexOf(you);
  return CORNERS[(((shift + 3) % 4) + 4) % 4]!;
}

/** Path square of an absolute track square, for the given bottom-left colour. */
export function pathIndex(absolute: number, you: Colour): number {
  return (absolute - START_OFFSET[you] + CORNER_START.BL + TRACK_LENGTH * 2) % TRACK_LENGTH;
}

/** Stars and start squares, as path squares. */
export function safeCells(you: Colour): Cell[] {
  return SAFE_SQUARES.map((sq) => PATH[pathIndex(sq, you)]!);
}

/** Yard slot of token `token` (cell coordinates of its centre, minus a half). */
export function yardCell(corner: Corner, token: number): Cell {
  const [x0, y0] = YARD[corner];
  const [cx, cy] = slotCentre(token);
  return [x0 + cx - 0.5, y0 + cy - 0.5];
}

/**
 * Where a token is drawn: the cell whose top-left is [x, y]. Finished tokens are
 * drawn in the middle.
 */
export function cellOf(colour: Colour, progress: number, token: number, you: Colour): Cell {
  const corner = cornerOf(colour, you);
  if (progress < 0) return yardCell(corner, token);
  if (progress >= HOME_PROGRESS) {
    const [cx, cy] = FINISH[corner];
    return [cx - 0.5, cy - 0.5];
  }
  if (progress >= HOME_COLUMN_START) return HOME_COLUMN[corner][progress - HOME_COLUMN_START]!;
  const absolute = (START_OFFSET[colour] + progress) % TRACK_LENGTH;
  return PATH[pathIndex(absolute, you)]!;
}

/** Every cell a token passes through moving from `from` to `to`, ending on `to`. */
export function stepCells(
  colour: Colour,
  from: number,
  to: number,
  token: number,
  you: Colour,
): Cell[] {
  if (to < 0 || from < 0 || to <= from) return [cellOf(colour, to, token, you)];
  const cells: Cell[] = [];
  for (let p = from + 1; p <= to; p++) cells.push(cellOf(colour, p, token, you));
  return cells;
}
