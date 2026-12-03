import { FightBot, type FightBotLevel } from './bots';
import { createFight, stepFight } from './game';
import {
  FPS,
  NO_INPUT,
  type Button,
  type Fighter,
  type FighterInput,
  type FightEvent,
  type FightState,
  type PlayerId,
} from './state';

/** Anything that plays a fighter: a FightBot, or a script in a test. */
export type FightPilot = { input(s: FightState, i: number): FighterInput };

/** Someone who walks up and hits the same button over and over. */
export class Masher implements FightPilot {
  constructor(
    private readonly button: Button,
    private readonly every = 7,
  ) {}

  input(s: FightState, i: number): FighterInput {
    if (s.phase !== 'fighting') return NO_INPUT;
    const me = s.fighters[i]!;
    const them = s.fighters[1 - i]!;
    const dx = them.x - me.x;
    const dz = them.z - me.z;
    const dist = Math.hypot(dx, dz) || 1;
    const go = dist > 1.25 ? 0.8 / dist : 0;
    const press = dist < 1.8 && s.frame % this.every === 0 ? this.button : null;
    return { mx: dx * go, mz: dz * go, guard: false, press };
  }
}

export type FightSimulationOptions = {
  seed: number;
  /** Who plays each fighter: a bot level, or a pilot. Player ids are `p0` and `p1`. */
  pilots: [FightBotLevel | FightPilot, FightBotLevel | FightPilot];
  /** Dudu (p0) against Bubu (p1) unless given. */
  fighters?: [Fighter, Fighter];
  /** Safety net against a match that never ends. Default: 10 minutes. */
  maxFrames?: number;
  onStep?: (state: FightState, events: FightEvent[]) => void;
};

export type FightSimulationResult = {
  /** Null only if the match was still going at `maxFrames`. */
  winnerId: PlayerId | null;
  state: FightState;
  events: FightEvent[];
};

/** Plays a whole match without a screen. */
export function simulateFight({
  seed,
  pilots,
  fighters = ['dudu', 'bubu'],
  maxFrames = 600 * FPS,
  onStep,
}: FightSimulationOptions): FightSimulationResult {
  const all: FightEvent[] = [];
  let { state, events } = createFight({
    players: [
      { id: 'p0', name: fighters[0], fighter: fighters[0] },
      { id: 'p1', name: fighters[1], fighter: fighters[1] },
    ],
    seed,
  });
  const [a, b] = pilots.map((p, i) =>
    typeof p === 'string' ? new FightBot(p, seed * 7 + i * 101 + 1) : p,
  ) as [FightPilot, FightPilot];
  onStep?.(state, events);
  while (state.phase !== 'over' && state.frame < maxFrames) {
    ({ state, events } = stepFight(state, [a.input(state, 0), b.input(state, 1)]));
    all.push(...events);
    onStep?.(state, events);
  }
  return { winnerId: state.winner, state, events: all };
}
