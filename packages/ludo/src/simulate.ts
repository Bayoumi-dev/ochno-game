import { createRandom } from '@ochno/engine';

import { chooseBotAction, type BotLevel } from './bots';
import { applyAction, createMatch } from './game';
import type { LudoAction, LudoEvent, LudoRules, LudoState, PlayerId } from './state';

export type LudoSimulationOptions = {
  seed: number;
  /** One bot level per seat; 2–4 entries. */
  levels: BotLevel[];
  rules?: Partial<LudoRules>;
  /** Called after every accepted action, e.g. to check invariants in tests. */
  onStep?: (state: LudoState, events: LudoEvent[]) => void;
  /** Safety net against a match that never ends. */
  maxActions?: number;
};

export type LudoSimulationResult = {
  winnerId: PlayerId;
  ranking: PlayerId[];
  actions: number;
  state: LudoState;
};

/** Plays a whole match between bots and throws if any bot move is rejected. */
export function simulateMatch({
  seed,
  levels,
  rules,
  onStep,
  maxActions = 20_000,
}: LudoSimulationOptions): LudoSimulationResult {
  const players = levels.map((level, i) => ({ id: `bot${i}`, name: `${level} ${i}` }));
  const random = createRandom(seed ^ 0x1d0);
  let { state, events } = createMatch({ players, seed, rules });
  onStep?.(state, events);

  let actions = 0;
  while (state.status === 'playing') {
    if (++actions > maxActions) throw new Error(`Match ${seed} did not finish`);
    const seat = state.turn;
    const action = chooseBotAction(state, players[seat]!.id, levels[seat]!, random);
    if (!action) throw new Error(`Bot at seat ${seat} could not act in match ${seed}`);
    ({ state, events } = mustApply(state, action));
    onStep?.(state, events);
  }

  return { winnerId: state.winner!, ranking: state.ranking, actions, state };
}

function mustApply(state: LudoState, action: LudoAction) {
  const result = applyAction(state, action);
  if (!result.ok) {
    throw new Error(`Bot made an illegal move (${result.error}): ${JSON.stringify(action)}`);
  }
  return result;
}
