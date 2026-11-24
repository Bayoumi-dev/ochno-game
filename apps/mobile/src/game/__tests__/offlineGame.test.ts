import { chooseBotAction, createRandom, type PlayerView } from '@ochno/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { GameUpdate, Move } from '../client';
import { HUMAN_ID, OfflineGame } from '../offlineGame';

const BOTS = [
  { id: 'maya', name: 'Maya', level: 'normal' as const },
  { id: 'omar', name: 'Omar', level: 'hard' as const },
  { id: 'lin', name: 'Lin', level: 'easy' as const },
];

/** Plays the human's turns with the normal bot strategy, as fast as the timers allow. */
function autoMove(view: PlayerView, random: () => number): Move | null {
  const action = chooseBotAction(view, 'normal', random);
  if (!action || action.type === 'nextRound') return null;
  const { playerId: _ignored, ...move } = action;
  return move as Move;
}

describe('OfflineGame', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('plays whole rounds against bots through the client interface', () => {
    const game = new OfflineGame({ bots: BOTS, seed: 7 });
    const random = createRandom(1);
    const updates: GameUpdate[] = [];
    const errors: string[] = [];
    game.start({ onUpdate: (u) => updates.push(u), onError: (e) => errors.push(e.code) });

    let roundsFinished = 0;
    for (let i = 0; i < 20_000 && roundsFinished < 3; i++) {
      const view = updates.at(-1)!.view;
      if (view.status === 'roundOver') {
        roundsFinished++;
        game.send({ type: 'nextRound' });
        continue;
      }
      if (view.status === 'matchOver') break;
      const move = view.turnPlayerId === HUMAN_ID ? autoMove(view, random) : null;
      if (move) game.send(move);
      else vi.advanceTimersByTime(500);
    }

    expect(roundsFinished).toBeGreaterThanOrEqual(1);
    expect(errors).toEqual([]);
    game.dispose();
  });

  it('only ever shows the human their own cards', () => {
    const game = new OfflineGame({ bots: BOTS, seed: 3 });
    const updates: GameUpdate[] = [];
    game.start({ onUpdate: (u) => updates.push(u), onError: () => {} });
    vi.advanceTimersByTime(60_000);
    for (const { view, events } of updates) {
      expect(view.you).toBe(HUMAN_ID);
      for (const e of events) {
        if (e.type === 'cardsDrawn' && e.playerId !== HUMAN_ID) expect(e.cards).toEqual([]);
      }
    }
    game.dispose();
  });

  it('reports illegal human moves without changing the game', () => {
    const game = new OfflineGame({ bots: BOTS, seed: 5 });
    const updates: GameUpdate[] = [];
    const errors: string[] = [];
    game.start({ onUpdate: (u) => updates.push(u), onError: (e) => errors.push(e.code) });
    const before = updates.length;
    game.send({ type: 'play', cardId: 'not-a-card' });
    expect(errors).toHaveLength(1);
    expect(updates).toHaveLength(before);
    game.dispose();
  });

  it('stops bots when disposed', () => {
    const game = new OfflineGame({ bots: BOTS, seed: 11 });
    const updates: GameUpdate[] = [];
    game.start({ onUpdate: (u) => updates.push(u), onError: () => {} });
    game.dispose();
    const count = updates.length;
    vi.advanceTimersByTime(60_000);
    expect(updates).toHaveLength(count);
  });
});
