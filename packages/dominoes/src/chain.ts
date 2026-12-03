import type { DominoRules, DominoState, End, Placed, PlayerId } from './state';
import { hasNumber, isDouble, pipsOf, type Tile } from './tiles';

export function currentPlayerId(state: Pick<DominoState, 'players' | 'turn'>): PlayerId {
  return state.players[state.turn]!.id;
}

/** The numbers at the two ends of the chain. */
export function openEnds(chain: readonly Placed[]): { left: number; right: number } {
  return { left: chain[0]!.left, right: chain.at(-1)!.right };
}

/** The ends `tile` can join; a chain with the same number at both ends counts as one. */
export function endsFor(chain: readonly Placed[], tile: Tile): End[] {
  const { left, right } = openEnds(chain);
  const ends: End[] = [];
  if (hasNumber(tile, left)) ends.push('left');
  if (hasNumber(tile, right) && (left !== right || !ends.length)) ends.push('right');
  return ends;
}

export function playableTiles(chain: readonly Placed[], hand: readonly Tile[]): Tile[] {
  return hand.filter((tile) => endsFor(chain, tile).length > 0);
}

/** What a player on turn has to do: play if they can, else draw, else pass. */
export function duty(
  chain: readonly Placed[],
  hand: readonly Tile[],
  pile: number,
  rules: DominoRules,
): 'play' | 'draw' | 'pass' {
  if (playableTiles(chain, hand).length > 0) return 'play';
  return rules.mode !== 'block' && pile > 0 ? 'draw' : 'pass';
}

/** The sum of the open ends: a double at an end counts both halves. */
export function endsTotal(chain: readonly Placed[]): number {
  const a = chain[0]!;
  const b = chain.at(-1)!;
  if (chain.length === 1) return pipsOf(a.tile);
  const value = (p: Placed, n: number) => (isDouble(p.tile) ? 2 * n : n);
  return value(a, a.left) + value(b, b.right);
}
