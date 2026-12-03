import {
  applyAction,
  chooseBotAction,
  createMatch,
  currentPlayerId,
  duty,
  eventsFor,
  timeoutAction,
  viewFor,
  type BotLevel,
  type DominoAction,
  type DominoEvent,
  type DominoRules,
  type DominoState,
  type DominoView,
  type End,
  type Tile,
} from '@ochno/dominoes';
import { createRandom } from '@ochno/engine';
import {
  DOMINO_ROUND_SECONDS,
  errorMessage,
  type ErrorMessage,
  type TurnClock,
} from '@ochno/protocol';

/** A domino move the local player makes. */
export type DominoMove =
  | { type: 'play'; tile: Tile; end: End }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'nextRound' };

export type DominoUpdate = {
  view: DominoView;
  events: DominoEvent[];
  clock: TurnClock | null;
  /** Between rounds: ms until the next one is dealt. */
  nextRoundInMs: number | null;
};

export type DominoListener = {
  onUpdate: (update: DominoUpdate) => void;
  onError: (error: ErrorMessage) => void;
};

/** What the domino screen talks to: bots on the phone, or a table on the server. */
export interface DominoClient {
  start(listener: DominoListener): void;
  send(move: DominoMove): void;
  dispose(): void;
}

export const DOMINO_HUMAN_ID = 'you';

export type DominoBot = { id: string; name: string; level: BotLevel };

/** Bots wait this long before playing, and before each draw or a pass (ms). */
const PLAY_DELAY: [number, number] = [1100, 1800];
const DRAW_DELAY: [number, number] = [550, 750];
/** After a deal, so everyone sees the tiles come in. */
const DEAL_PAUSE_MS = 1900;

/** Dominoes against bots, run on the phone with the shared rules. */
export class OfflineDominoes implements DominoClient {
  private state: DominoState;
  private pending: DominoEvent[];
  private listener: DominoListener | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private deadline: number | null = null;
  private nextRoundAt: number | null = null;
  private readonly random: () => number;
  private readonly bots: Map<string, DominoBot>;

  constructor(
    bots: DominoBot[],
    private readonly turnMs: number,
    rules: DominoRules,
    seed = Math.floor(Math.random() * 2 ** 31),
  ) {
    this.random = createRandom(seed ^ 0xd0);
    this.bots = new Map(bots.map((b) => [b.id, b]));
    const { state, events } = createMatch({
      seed,
      players: [
        { id: DOMINO_HUMAN_ID, name: 'You' },
        ...bots.map(({ id, name }) => ({ id, name })),
      ],
      rules,
    });
    this.state = state;
    this.pending = events;
  }

  start(listener: DominoListener) {
    this.listener = listener;
    this.publish(this.pending);
    this.pending = [];
  }

  send(move: DominoMove) {
    this.apply(move.type === 'nextRound' ? move : { ...move, playerId: DOMINO_HUMAN_ID }, true);
  }

  dispose() {
    this.listener = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private apply(action: DominoAction, mine = false) {
    const result = applyAction(this.state, action);
    if (!result.ok) {
      if (mine) this.listener?.onError(errorMessage(result.error));
      return;
    }
    this.state = result.state;
    this.publish(result.events);
  }

  private publish(events: DominoEvent[]) {
    this.schedule(events);
    this.listener?.onUpdate({
      view: viewFor(this.state, DOMINO_HUMAN_ID),
      events: eventsFor(events, DOMINO_HUMAN_ID),
      clock:
        this.deadline === null
          ? null
          : {
              playerId: DOMINO_HUMAN_ID,
              msLeft: Math.max(0, this.deadline - Date.now()),
              totalMs: this.turnMs,
            },
      nextRoundInMs: this.nextRoundAt === null ? null : this.nextRoundAt - Date.now(),
    });
  }

  /** After every change: the next bot step, your clock, or the next round. */
  private schedule(events: DominoEvent[]) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.deadline = null;
    this.nextRoundAt = null;
    const s = this.state;
    const later = (ms: number, run: () => void) => {
      this.timer = setTimeout(() => {
        this.timer = null;
        run();
      }, ms);
    };
    if (s.status === 'roundOver') {
      this.nextRoundAt = Date.now() + DOMINO_ROUND_SECONDS * 1000;
      later(DOMINO_ROUND_SECONDS * 1000, () => this.apply({ type: 'nextRound' }));
      return;
    }
    if (s.status !== 'playing') return;

    const id = currentPlayerId(s);
    const dealt = events.some((e) => e.type === 'roundStarted') ? DEAL_PAUSE_MS : 0;
    const bot = this.bots.get(id);
    if (bot) {
      const must = duty(s.chain, s.hands[id]!, s.pile.length, s.rules);
      const [min, max] = must === 'play' ? PLAY_DELAY : DRAW_DELAY;
      later(min + this.random() * (max - min) + dealt, () => {
        const action = chooseBotAction(this.state, bot.id, bot.level, this.random);
        if (action) this.apply(action);
      });
      return;
    }
    this.deadline = Date.now() + this.turnMs + dealt;
    later(this.turnMs + dealt, () => this.apply(timeoutAction(this.state)));
  }
}
