import { chooseBotAction, type BotLevel } from './bots';
import { applyAction, createMatch } from './game';
import { createRandom } from './rng';
import type { GameEvent, GameState, Rules } from './state';
import { viewFor } from './view';

export type SimulationOptions = {
  seed: number;
  levels: BotLevel[];
  rules?: Partial<Rules>;
  /** Called after every accepted action, e.g. to check invariants in tests. */
  onStep?: (state: GameState, events: GameEvent[]) => void;
  /** Safety net against a match that never ends. */
  maxActions?: number;
};

export type SimulationResult = {
  winnerId: string;
  rounds: number;
  actions: number;
  scores: Record<string, number>;
};

/**
 * Plays a whole match between bots. Off-turn bots get a chance to catch a missed
 * "Ochno!" before each turn, the way a real room would race to catch it.
 */
export function simulateMatch({
  seed,
  levels,
  rules,
  onStep,
  maxActions = 50_000,
}: SimulationOptions): SimulationResult {
  const players = levels.map((level, i) => ({ id: `bot${i}`, name: `${level} ${i}` }));
  const random = createRandom(seed ^ 0x5eed);
  let { state, events } = createMatch({ players, seed, rules });
  onStep?.(state, events);

  let actions = 0;
  while (state.status !== 'matchOver') {
    if (++actions > maxActions) throw new Error(`Match ${seed} did not finish`);

    if (state.status === 'roundOver') {
      ({ state, events } = mustApply(state, { type: 'nextRound' }));
      onStep?.(state, events);
      continue;
    }

    // Off-turn bots may catch first, then the bot on turn acts.
    const turnSeat = state.round.turn;
    const order = players.map((_, i) => (turnSeat + 1 + i) % players.length);
    let acted = false;
    for (const seat of order) {
      const player = players[seat]!;
      const action = chooseBotAction(viewFor(state, player.id), levels[seat]!, random);
      if (!action) continue;
      ({ state, events } = mustApply(state, action));
      onStep?.(state, events);
      acted = true;
      break;
    }
    if (!acted) throw new Error(`No bot could act in match ${seed}`);
  }

  return {
    winnerId: state.matchWinner!,
    rounds: state.round.number,
    actions,
    scores: state.scores,
  };
}

function mustApply(state: GameState, action: Parameters<typeof applyAction>[1]) {
  const result = applyAction(state, action);
  if (!result.ok) {
    throw new Error(`Bot made an illegal move (${result.error}): ${JSON.stringify(action)}`);
  }
  return result;
}
