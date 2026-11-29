import {
  applyAction,
  chooseBotAction,
  createMatch,
  createRandom,
  eventsFor,
  timeoutAction,
  viewFor,
  type Action,
  type BotLevel,
  type GameEvent,
  type GameState,
  type Rules,
} from '@ochno/engine';
import { DEAL_PAUSE_MS, errorMessage, type TurnClock } from '@ochno/protocol';

import type { GameClient, GameListener, Move } from './client';

export const HUMAN_ID = 'you';

export type OfflineBot = { id: string; name: string; level: BotLevel };

export type OfflineOptions = {
  bots: OfflineBot[];
  humanName?: string;
  seed?: number;
  rules?: Partial<Rules>;
  /** Multiplies every bot delay; 0 makes bots act immediately (tests). */
  speed?: number;
  /**
   * Your turn clock, in ms, like online. When it runs out the game draws (and passes)
   * for you. Unset: no clock.
   */
  turnMs?: number;
};

/** How long bots "think" before a turn, in ms. */
const TURN_DELAY: [number, number] = [650, 1250];
/** How long each level takes to notice a missed "Ochno!" — the human's window to call it. */
const CATCH_DELAY: Record<BotLevel, number> = { easy: 2600, normal: 1700, hard: 1100 };

/**
 * A match against bots, run entirely on the phone with the shared engine.
 * The human sees exactly what an online player would: a PlayerView plus redacted events.
 */
export class OfflineGame implements GameClient {
  private state: GameState;
  private pendingEvents: GameEvent[];
  private listener: GameListener | null = null;
  private turnTimer: ReturnType<typeof setTimeout> | null = null;
  private clockTimer: ReturnType<typeof setTimeout> | null = null;
  /** When your running turn clock runs out (Date.now() ms). */
  private clockDeadline: number | null = null;
  private catchTimers: ReturnType<typeof setTimeout>[] = [];
  private watchedVulnerable: string | null = null;
  private readonly random: () => number;
  private readonly bots: Map<string, OfflineBot>;
  private readonly speed: number;

  constructor(private readonly options: OfflineOptions) {
    const seed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
    this.random = createRandom(seed ^ 0x0c4f0);
    this.speed = options.speed ?? 1;
    this.bots = new Map(options.bots.map((b) => [b.id, b]));
    const { state, events } = createMatch({
      seed,
      rules: options.rules,
      players: [
        { id: HUMAN_ID, name: options.humanName ?? 'You' },
        ...options.bots.map(({ id, name }) => ({ id, name })),
      ],
    });
    this.state = state;
    this.pendingEvents = events;
  }

  start(listener: GameListener) {
    this.listener = listener;
    this.publish(this.pendingEvents);
    this.pendingEvents = [];
  }

  send(move: Move) {
    const action: Action =
      move.type === 'nextRound' ? { type: 'nextRound' } : { ...move, playerId: HUMAN_ID };
    this.apply(action);
  }

  dispose() {
    this.listener = null;
    this.clearTimers();
  }

  /** Current engine state; for tests and debugging only. */
  get debugState(): GameState {
    return this.state;
  }

  private apply(action: Action): boolean {
    const result = applyAction(this.state, action);
    if (!result.ok) {
      if (!this.bots.has('playerId' in action ? action.playerId : '')) {
        this.listener?.onError(errorMessage(result.error));
      }
      return false;
    }
    this.state = result.state;
    this.publish(result.events);
    return true;
  }

  private publish(events: GameEvent[]) {
    const newTurn = events.some((e) => e.type === 'turnStarted' || e.type === 'roundStarted');
    this.schedule(events.some((e) => e.type === 'roundStarted'));
    this.scheduleClock(newTurn);
    this.listener?.onUpdate({
      view: viewFor(this.state, HUMAN_ID),
      events: eventsFor(events, HUMAN_ID),
      clock: this.turnClock(),
    });
  }

  private turnClock(): TurnClock | null {
    const total = this.options.turnMs;
    if (!total || this.clockDeadline === null) return null;
    return {
      playerId: HUMAN_ID,
      msLeft: Math.max(0, this.clockDeadline - Date.now()),
      totalMs: total,
    };
  }

  /**
   * Your turn clock: starts on each of your turns and keeps running while the same turn
   * goes on (after drawing a playable card), as on the server.
   */
  private scheduleClock(newTurn: boolean) {
    const total = this.options.turnMs;
    const yours =
      this.state.status === 'playing' && this.state.players[this.state.round.turn]!.id === HUMAN_ID;
    if (!total || !yours) {
      this.stopClock();
      return;
    }
    if (!newTurn && this.clockDeadline !== null) return;
    this.stopClock();
    this.clockDeadline = Date.now() + total;
    this.clockTimer = setTimeout(() => this.timedOut(), total);
  }

  /** Out of time: draw, and pass a playable card that draw gave you. */
  private timedOut() {
    this.clockTimer = null;
    this.clockDeadline = null;
    for (let i = 0; i < 2 && this.state.status === 'playing'; i++) {
      if (this.state.players[this.state.round.turn]!.id !== HUMAN_ID) break;
      if (!this.apply(timeoutAction(this.state))) break;
    }
  }

  private stopClock() {
    if (this.clockTimer) clearTimeout(this.clockTimer);
    this.clockTimer = null;
    this.clockDeadline = null;
  }

  /** After every change: queue the next bot turn and any bot catches. */
  private schedule(dealt = false) {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    if (this.state.status !== 'playing') {
      this.clearTimers();
      return;
    }

    const turnId = this.state.players[this.state.round.turn]!.id;
    const bot = this.bots.get(turnId);
    if (bot) {
      const [min, max] = TURN_DELAY;
      // After a deal, bots wait for the cards to go round.
      const think = min + this.random() * (max - min) + (dealt ? DEAL_PAUSE_MS : 0);
      this.turnTimer = setTimeout(() => this.botTurn(bot), think * this.speed);
    }

    // A new forgotten "Ochno!": each other bot gets one chance to notice it.
    const vulnerable = this.state.round.ochnoVulnerable;
    if (vulnerable !== this.watchedVulnerable) {
      this.watchedVulnerable = vulnerable;
      if (vulnerable) {
        for (const catcher of this.bots.values()) {
          if (catcher.id === vulnerable) continue;
          const delay = CATCH_DELAY[catcher.level] * (0.8 + this.random() * 0.4) * this.speed;
          this.catchTimers.push(setTimeout(() => this.botCatch(catcher), delay));
        }
      }
    }
  }

  private botTurn(bot: OfflineBot) {
    this.turnTimer = null;
    const action = chooseBotAction(viewFor(this.state, bot.id), bot.level, this.random);
    if (action) this.apply(action);
  }

  private botCatch(bot: OfflineBot) {
    const target = this.state.round.ochnoVulnerable;
    if (!target || target === bot.id || this.state.status !== 'playing') return;
    const action = chooseBotAction(viewFor(this.state, bot.id), bot.level, this.random);
    if (action?.type === 'catchOchno') this.apply(action);
  }

  private clearTimers() {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    for (const t of this.catchTimers) clearTimeout(t);
    this.catchTimers = [];
    this.stopClock();
  }
}
