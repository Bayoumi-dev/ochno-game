/** A tile's two numbers, small one first: "03" is blank-three, "66" the double six. */
export type Tile = string;

export const HIGHEST = 6;

/** The 28 tiles of a double-six set. */
export const ALL_TILES: readonly Tile[] = Array.from({ length: HIGHEST + 1 }, (_, a) =>
  Array.from({ length: HIGHEST + 1 - a }, (_, i) => `${a}${a + i}`),
).flat();

export function isTile(value: string): boolean {
  return ALL_TILES.includes(value);
}

export function numbersOf(tile: Tile): [number, number] {
  return [Number(tile[0]), Number(tile[1])];
}

export function isDouble(tile: Tile): boolean {
  return tile[0] === tile[1];
}

/** Dots on the tile. */
export function pipsOf(tile: Tile): number {
  const [a, b] = numbersOf(tile);
  return a + b;
}

export function pipsIn(tiles: readonly Tile[]): number {
  return tiles.reduce((n, tile) => n + pipsOf(tile), 0);
}

export function hasNumber(tile: Tile, n: number): boolean {
  const [a, b] = numbersOf(tile);
  return a === n || b === n;
}

/** The number at the other end of a tile that joins at `n`. */
export function otherEnd(tile: Tile, n: number): number {
  const [a, b] = numbersOf(tile);
  return a === n ? b : a;
}
