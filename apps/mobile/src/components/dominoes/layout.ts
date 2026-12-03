import { isDouble, numbersOf, otherEnd, type End, type Placed, type Tile } from '@ochno/dominoes';

/**
 * Where a tile lies: its middle, from the middle of the board, with `u` the width of a tile.
 * `p` and `q` are the numbers on its left and right (lying) or top and bottom (standing) half.
 */
export type Spot = {
  tile: Tile;
  x: number;
  y: number;
  standing: boolean;
  p: number;
  q: number;
};

/**
 * How far the chain reaches to each side before it folds back, and the most the folded chain
 * is then high, in tile widths (checked over whole games in the tests). The wider the board
 * is for its height, the later the chain folds.
 */
export const SHAPES = [
  { reach: 6.5, height: 11.5 },
  { reach: 5.5, height: 12.5 },
  { reach: 4.5, height: 15 },
  { reach: 3.5, height: 19 },
] as const;
export type Shape = (typeof SHAPES)[number];

type Link = { tile: Tile; in: number; out: number };

/**
 * Lays the chain out. The round's first tile is in the middle; the rest runs to both sides
 * and folds back at the edges: the right half downwards, the left half upwards. A tile never
 * moves once it is down.
 */
export function layChain(
  chain: readonly Placed[],
  first: number,
  u: number,
  reach: number,
): Spot[] {
  const start = chain[first];
  if (!start) return [];
  const double = start.left === start.right;
  const spots: Spot[] = [
    { tile: start.tile, x: 0, y: 0, standing: double, p: start.left, q: start.right },
  ];
  const right = chain
    .slice(first + 1)
    .map((t): Link => ({ tile: t.tile, in: t.left, out: t.right }));
  const left = chain
    .slice(0, first)
    .reverse()
    .map((t): Link => ({ tile: t.tile, in: t.right, out: t.left }));
  layArm(spots, right, 1, double, u, reach);
  layArm(spots, left, -1, double, u, reach);
  return spots;
}

function layArm(
  spots: Spot[],
  links: Link[],
  sign: 1 | -1,
  startDouble: boolean,
  u: number,
  reach: number,
) {
  let x = sign * (startDouble ? u / 2 : u);
  let y = 0;
  let way: number = sign;
  /** Half of what the last tile takes up across the chain. */
  let half = startDouble ? u : u / 2;
  for (const link of links) {
    const double = isDouble(link.tile);
    const length = double ? u : 2 * u;
    if (Math.abs(x + way * length) <= reach * u + 0.01) {
      const forward = way > 0;
      spots.push({
        tile: link.tile,
        x: x + (way * length) / 2,
        y,
        standing: double,
        p: forward ? link.in : link.out,
        q: forward ? link.out : link.in,
      });
      x += way * length;
      half = double ? u : u / 2;
      continue;
    }
    // At the edge: this one stands, joined under (or over) the last one, and the chain turns.
    const cx = x - (way * u) / 2;
    const from = y + sign * half;
    spots.push({
      tile: link.tile,
      x: cx,
      y: from + sign * u,
      standing: true,
      p: sign > 0 ? link.in : link.out,
      q: sign > 0 ? link.out : link.in,
    });
    way = -way;
    x = cx + (way * u) / 2;
    y = from + sign * 1.5 * u;
    half = u / 2;
  }
}

/** Where `tile` would go if it were played at `end`. */
export function spotFor(
  chain: readonly Placed[],
  first: number,
  tile: Tile,
  end: End,
  u: number,
  reach: number,
): Spot {
  const left = chain[0]!.left;
  const right = chain.at(-1)!.right;
  const after: Placed[] =
    end === 'left'
      ? [{ tile, left: otherEnd(tile, left), right: left }, ...chain]
      : [...chain, { tile, left: right, right: otherEnd(tile, right) }];
  const spots = layChain(after, end === 'left' ? first + 1 : first, u, reach);
  return spots.find((s) => s.tile === tile)!;
}

/** A tile standing in the hand: small number on top. */
export function handFace(tile: Tile): { p: number; q: number } {
  const [p, q] = numbersOf(tile);
  return { p, q };
}

/** The shape and the biggest tile that let any chain fit in a board of this size. */
export function boardFit(width: number, height: number): { u: number; shape: Shape } {
  const sizes = SHAPES.map((shape) => ({
    shape,
    u: Math.min((width - 8) / (2 * shape.reach + 0.5), (height - 8) / shape.height),
  }));
  const best = sizes.reduce((a, b) => (b.u > a.u ? b : a));
  return { shape: best.shape, u: Math.max(8, Math.min(38, best.u)) };
}
