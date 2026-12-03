import { createRandom } from '@ochno/engine';
import {
  applyAction,
  chooseBotAction,
  createMatch,
  currentPlayerId,
  timeoutAction,
  type BotLevel,
  type LudoAction,
  type LudoEvent,
  type LudoState,
  type TokenIndex,
} from '@ochno/ludo';
import {
  errorMessage,
  ludoView,
  type ErrorMessage,
  type LudoView,
  type TurnClock,
} from '@ochno/protocol';

/** A Ludo move the local player makes. */
export type LudoMove = { type: 'roll' } | { type: 'move'; token: TokenIndex };

export type LudoUpdate = { view: LudoView; events: LudoEvent[]; clock: TurnClock | null };

export type LudoListener = {
  onUpdate: (update: LudoUpdate) => void;
  onError: (error: ErrorMessage) => void;
};

/** What the Ludo screen talks to: bots on the phone, or a table on the server. */
export interface LudoClient {
  start(listener: LudoListener): void;
  send(move: LudoMove): void;
  dispose(): void;
}

export const LUDO_HUMAN_ID = 'you';

export type LudoBot = { id: string; name: string; level: BotLevel };

/** Bots wait this long before rolling, and before moving after a roll (ms). */
const ROLL_DELAY: [number, number] = [650, 1000];
const MOVE_DELAY: [number, number] = [850, 1100];
/** After a roll with no move, a pause so the roll can be seen. */
const PASS_PAUSE_MS = 700;

/** Ludo against bots, run on the phone with the shared rules. */
export class OfflineLudo implements LudoClient {
  private state: LudoState;
  private pending: LudoEvent[];
  private listener: LudoListener | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private clockTimer: ReturnType<typeof setTimeout> | null = null;
  private deadline: number | null = null;
  private readonly random: () => number;
  private readonly bots: Map<string, LudoBot>;

  constructor(
    bots: LudoBot[],
    private readonly turnMs: number,
    goal: 2 | 4 = 4,
    seed = Math.floor(Math.random() * 2 ** 31),
  ) {
    this.random = createRandom(seed ^ 0x1d0);
    this.bots = new Map(bots.map((b) => [b.id, b]));
    const { state, events } = createMatch({
      seed,
      players: [{ id: LUDO_HUMAN_ID, name: 'You' }, ...bots.map(({ id, name }) => ({ id, name }))],
      rules: { goal },
    });
    this.state = state;
    this.pending = events;
  }

  start(listener: LudoListener) {
    this.listener = listener;
    this.publish(this.pending);
    this.pending = [];
  }

  send(move: LudoMove) {
    this.apply(
      move.type === 'roll'
        ? { type: 'roll', playerId: LUDO_HUMAN_ID }
        : { type: 'move', playerId: LUDO_HUMAN_ID, token: move.token },
    );
  }

  dispose() {
    this.listener = null;
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.clockTimer) clearTimeout(this.clockTimer);
    this.botTimer = null;
    this.clockTimer = null;
  }

  private apply(action: LudoAction) {
    const result = applyAction(this.state, action);
    if (!result.ok) {
      if (action.playerId === LUDO_HUMAN_ID) this.listener?.onError(errorMessage(result.error));
      return;
    }
    this.state = result.state;
    this.publish(result.events);
  }

  private publish(events: LudoEvent[]) {
    this.schedule(events);
    this.listener?.onUpdate({ view: ludoView(this.state), events, clock: this.clock() });
  }

  private clock(): TurnClock | null {
    if (this.deadline === null) return null;
    return {
      playerId: LUDO_HUMAN_ID,
      msLeft: Math.max(0, this.deadline - Date.now()),
      totalMs: this.turnMs,
    };
  }

  /** After every change: the next bot step, or your clock (restarted for each roll and move). */
  private schedule(events: LudoEvent[]) {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.clockTimer) clearTimeout(this.clockTimer);
    this.botTimer = null;
    this.clockTimer = null;
    this.deadline = null;
    if (this.state.status !== 'playing') return;

    const id = currentPlayerId(this.state);
    // A step that moved tokens needs time to animate before the next one.
    const moved = events.find((e) => e.type === 'moved');
    const animation = moved && moved.type === 'moved' ? stepsOf(moved.from, moved.to) * 110 : 0;
    const captured = events.some((e) => e.type === 'captured') ? 500 : 0;
    const passed = events.some((e) => e.type === 'turnPassed') ? PASS_PAUSE_MS : 0;
    const bot = this.bots.get(id);
    if (bot) {
      const [min, max] = this.state.phase === 'roll' ? ROLL_DELAY : MOVE_DELAY;
      const wait = min + this.random() * (max - min) + animation + captured + passed;
      this.botTimer = setTimeout(() => {
        this.botTimer = null;
        const action = chooseBotAction(this.state, bot.id, bot.level, this.random);
        if (action) this.apply(action);
      }, wait);
      return;
    }
    this.deadline = Date.now() + this.turnMs + animation;
    this.clockTimer = setTimeout(() => {
      this.clockTimer = null;
      if (currentPlayerId(this.state) === LUDO_HUMAN_ID) this.apply(timeoutAction(this.state));
    }, this.turnMs + animation);
  }
}

/** Squares a token travels from `from` to `to` (leaving the yard is one step). */
export function stepsOf(from: number, to: number): number {
  if (to < 0) return 0;
  return from < 0 ? 1 : Math.max(0, to - from);
}
