import { createRandom } from '@ochno/engine';

import { chooseBotAction, type BotLevel } from './bots';
import { applyAction, createMatch } from './game';
import type { DominoAction, DominoEvent, DominoRules, DominoState, PlayerId } from './state';

export type DominoSimulationOptions = {
  seed: number;
  /** One bot level per seat; 2–4 entries. */
  levels: BotLevel[];
  rules?: Partial<DominoRules>;
  /** Called after every accepted action, e.g. to check invariants in tests. */
  onStep?: (state: DominoState, events: DominoEvent[]) => void;
  /** Safety net against a match that never ends. */
  maxActions?: number;
};

export type DominoSimulationResult = {
  winnerId: PlayerId;
  actions: number;
  state: DominoState;
};

/** Plays a whole match between bots and throws if any bot move is rejected. */
export function simulateMatch({
  seed,
  levels,
  rules,
  onStep,
  maxActions = 5_000,
}: DominoSimulationOptions): DominoSimulationResult {
  const players = levels.map((level, i) => ({ id: `bot${i}`, name: `${level} ${i}` }));
  const random = createRandom(seed ^ 0xd0);
  let { state, events } = createMatch({ players, seed, rules });
  onStep?.(state, events);

  let actions = 0;
  while (state.status !== 'over') {
    if (++actions > maxActions) throw new Error(`Match ${seed} did not finish`);
    if (state.status === 'roundOver') {
      ({ state, events } = mustApply(state, { type: 'nextRound' }));
      onStep?.(state, events);
      continue;
    }
    const seat = state.turn;
    const action = chooseBotAction(state, players[seat]!.id, levels[seat]!, random);
    if (!action) throw new Error(`Bot at seat ${seat} could not act in match ${seed}`);
    ({ state, events } = mustApply(state, action));
    onStep?.(state, events);
  }

  return { winnerId: state.winner!, actions, state };
}

function mustApply(state: DominoState, action: DominoAction) {
  const result = applyAction(state, action);
  if (!result.ok) {
    throw new Error(`Bot made an illegal move (${result.error}): ${JSON.stringify(action)}`);
  }
  return result;
}
