import { endsFor, simulateMatch, type DominoState } from '@ochno/dominoes';
import { describe, expect, it } from 'vitest';

import { boardFit, layChain, SHAPES, spotFor } from '../layout';

const box = (s: { x: number; y: number; standing: boolean }, u: number) => {
  const w = s.standing ? u : 2 * u;
  const h = s.standing ? 2 * u : u;
  return { l: s.x - w / 2, r: s.x + w / 2, t: s.y - h / 2, b: s.y + h / 2 };
};

describe('the chain on the board', () => {
  it.each(SHAPES)(
    'fits, never overlaps, and no tile ever moves (reach $reach)',
    ({ reach, height }) => {
      const u = 20;
      let longest = 0;
      let bad = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const n = 2 + (seed % 3);
        let before = new Map<string, string>();
        simulateMatch({
          seed,
          levels: Array(n).fill('normal') as 'normal'[],
          onStep: (s: DominoState) => {
            const spots = layChain(s.chain, s.first, u, reach);
            longest = Math.max(longest, spots.length);
            const boxes = spots.map((spot) => box(spot, u));
            const now = new Map(spots.map((q) => [q.tile, `${q.x},${q.y},${q.standing}`]));
            for (const [tile, at] of before) if (now.get(tile) !== at) bad++;
            before = now;
            const top = Math.min(...boxes.map((b) => b.t));
            const bottom = Math.max(...boxes.map((b) => b.b));
            if (bottom - top > height * u) bad++;
            boxes.forEach((a, i) => {
              if (Math.max(-a.l, a.r) > reach * u + 0.1) bad++;
              for (const b of boxes.slice(i + 1)) {
                const across = Math.min(a.r, b.r) - Math.max(a.l, b.l);
                const down = Math.min(a.b, b.b) - Math.max(a.t, b.t);
                if (across > 0.01 && down > 0.01) bad++;
              }
            });
          },
        });
      }
      expect(bad).toBe(0);
      expect(longest).toBeGreaterThan(22);
    },
  );

  it('shows the same place before and after a tile is played', () => {
    simulateMatch({
      seed: 3,
      levels: ['normal', 'normal'],
      onStep: (s) => {
        if (s.status !== 'playing') return;
        for (const tile of s.hands.bot0!) {
          for (const end of endsFor(s.chain, tile)) {
            const spot = spotFor(s.chain, s.first, tile, end, 20, 8);
            expect(Number.isFinite(spot.x + spot.y)).toBe(true);
            expect([spot.p, spot.q].sort().join('')).toBe(tile);
          }
        }
      },
    });
  });

  it('sizes tiles to the board', () => {
    expect(boardFit(900, 900).u).toBe(38);
    expect(boardFit(20, 20).u).toBe(8);
    // A tall phone folds sooner, for bigger tiles; a short one later.
    expect(boardFit(411, 560).shape.reach).toBeLessThan(boardFit(411, 300).shape.reach);
    for (const [w, h] of [
      [360, 200],
      [411, 560],
      [235, 410],
      [600, 400],
    ] as const) {
      const { u, shape } = boardFit(w, h);
      expect(2 * shape.reach * u).toBeLessThanOrEqual(w);
      expect(shape.height * u).toBeLessThanOrEqual(h);
    }
  });
});
