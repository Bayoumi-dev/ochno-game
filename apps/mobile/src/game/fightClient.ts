import {
  createFight,
  FightBot,
  NO_INPUT,
  packInput,
  stepFight,
  unpackFight,
  type Fighter,
  type FightBotLevel,
  type FighterInput,
  type FightEvent,
  type FightState,
} from '@ochno/fight';
import type { FightInputMessage, FightStateMessage } from '@ochno/protocol';

/** One frame of the fight, ready to draw. */
export type FightFrame = {
  prev: FightState;
  cur: FightState;
  events: FightEvent[];
  /** How far each fighter was moved by a correction from the server: draw it gliding. */
  nudges: [Nudge, Nudge] | null;
};
export type Nudge = { x: number; z: number };

/** What the fight screen talks to: a bot on the phone, or a table on the server. */
export interface FightClient {
  /** The player on this phone. */
  readonly me: string;
  /** Moves on by one frame (1/60 s) with your input; null while there is nothing yet. */
  frame(input: FighterInput): FightFrame | null;
  dispose(): void;
}

export const FIGHT_HUMAN_ID = 'you';
const BOT_ID = 'bot';

/** A fight against a bot, run on the phone. */
export class OfflineFight implements FightClient {
  readonly me = FIGHT_HUMAN_ID;
  private state: FightState;
  private pending: FightEvent[];
  private readonly bot: FightBot;

  constructor(
    you: Fighter,
    level: FightBotLevel,
    nameOf: (bot: Fighter) => string = (bot) => (bot === 'dudu' ? 'Dudu' : 'Bubu'),
    seed = Math.floor(Math.random() * 2 ** 31),
  ) {
    const bot: Fighter = you === 'dudu' ? 'bubu' : 'dudu';
    const { state, events } = createFight({
      seed,
      players: [
        { id: FIGHT_HUMAN_ID, name: 'You', fighter: you },
        { id: BOT_ID, name: nameOf(bot), fighter: bot },
      ],
    });
    this.state = state;
    this.pending = events;
    this.bot = new FightBot(level, seed ^ 0xf16);
  }

  frame(input: FighterInput): FightFrame {
    const prev = this.state;
    const { state, events } = stepFight(prev, [input, this.bot.input(prev, 1)]);
    this.state = state;
    const all = this.pending.length ? [...this.pending, ...events] : events;
    this.pending = [];
    return { prev, cur: state, events: all, nudges: null };
  }

  dispose() {}
}

/** Give up guessing ahead beyond this many frames without hearing from the server. */
const MAX_AHEAD = 45;
/** Frames of input sent together. */
const SEND_EVERY = 2;

type Waiting = { n: number; input: FighterInput };

/**
 * A fight on the server. The phone plays your newest inputs on top of what the server last
 * said, so your fighter moves the moment you touch the screen; when the server's answer
 * differs, it's adopted and the difference glides away.
 */
export class OnlineFight implements FightClient {
  private base: FightState | null = null;
  private cur: FightState | null = null;
  private waiting: Waiting[] = [];
  private unsent: Waiting[] = [];
  private sequence = 0;
  private events: FightEvent[] = [];
  private nudges: [Nudge, Nudge] | null = null;
  /** Things already shown from a guess, so the server's word doesn't repeat them. */
  private shown = new Set<string>();

  constructor(
    readonly me: string,
    private readonly send: (message: FightInputMessage) => void,
    private readonly leave: () => void,
  ) {}

  /** The server's word on the fight. */
  receive(message: FightStateMessage) {
    const base = unpackFight(message.fight);
    const mine = base.fighters[0].id === this.me ? 0 : 1;
    const ack = message.ack[mine];
    // A phone that rejoins goes on counting past whatever the server has seen.
    if (!this.base) this.sequence = Math.max(this.sequence, ack + 64);
    const fresh = this.base !== null && base.frame < this.base.frame;
    if (fresh) {
      // A rematch: nothing from the last fight counts.
      this.waiting = [];
      this.shown.clear();
      this.cur = null;
    }
    this.base = base;
    this.waiting = this.waiting.filter((w) => w.n > ack);
    let state = base;
    if (base.phase !== 'over') {
      for (const w of this.waiting) state = stepFight(state, this.inputs(state, w.input)).state;
    }
    const before = this.cur;
    this.cur = state;
    if (before && base.phase !== 'over') {
      this.nudges = [0, 1].map((i) => ({
        x: before.fighters[i]!.x - state.fighters[i]!.x + (this.nudges?.[i]?.x ?? 0),
        z: before.fighters[i]!.z - state.fighters[i]!.z + (this.nudges?.[i]?.z ?? 0),
      })) as [Nudge, Nudge];
    }
    for (const e of message.events) {
      const key = keyOf(e);
      if (key && this.shown.has(key)) continue;
      if (key) this.show(key);
      // Small things your own fighter does were shown when you did them.
      else if ('who' in e && e.who === mine) continue;
      this.events.push(e);
    }
  }

  frame(input: FighterInput): FightFrame | null {
    const prev = this.cur;
    if (!prev || !this.base) return null;
    const events = this.events;
    this.events = [];
    const nudges = this.nudges;
    this.nudges = null;
    if (prev.phase === 'over') {
      // Play the fall and the cheer out; the server is done.
      const { state } = stepFight(prev, [NO_INPUT, NO_INPUT]);
      this.cur = state;
      return { prev, cur: state, events, nudges };
    }
    if (this.waiting.length >= MAX_AHEAD) return { prev, cur: prev, events, nudges };

    // What the server will read, rounding included.
    const clean: FighterInput = {
      mx: Math.round(input.mx * 100) / 100,
      mz: Math.round(input.mz * 100) / 100,
      guard: input.guard,
      press: input.press,
    };
    const frame = { n: ++this.sequence, input: clean };
    this.waiting.push(frame);
    this.unsent.push(frame);
    if (this.unsent.length >= SEND_EVERY || clean.press) this.flush();

    const step = stepFight(prev, this.inputs(prev, clean));
    this.cur = step.state;
    const mine = prev.fighters[0].id === this.me ? 0 : 1;
    for (const e of step.events) {
      const key = keyOf(e);
      if (key) {
        if (this.shown.has(key)) continue;
        this.show(key);
        events.push(e);
      } else if ('who' in e && e.who === mine) {
        events.push(e);
      }
    }
    return { prev, cur: step.state, events, nudges };
  }

  dispose() {
    this.leave();
  }

  private flush() {
    const [first] = this.unsent;
    if (!first) return;
    this.send({ n: first.n, frames: this.unsent.map((w) => [...packInput(w.input)]) });
    this.unsent = [];
  }

  /** Both fighters' input, guessing that the other one goes on with what they were doing. */
  private inputs(state: FightState, mine: FighterInput): [FighterInput, FighterInput] {
    const i = state.fighters[0].id === this.me ? 0 : 1;
    const o = state.fighters[1 - i]!;
    const theirs: FighterInput = { mx: o.mx, mz: o.mz, guard: o.holdGuard, press: null };
    return i === 0 ? [mine, theirs] : [theirs, mine];
  }

  private show(key: string) {
    this.shown.add(key);
    if (this.shown.size > 80) this.shown.delete(this.shown.values().next().value!);
  }
}

/** A name for events both the guess and the server can report; null for the rest. */
function keyOf(e: FightEvent): string | null {
  switch (e.type) {
    case 'attack':
    case 'hit':
    case 'block':
    case 'parry':
    case 'guardBreak':
    case 'evade':
    case 'whiff':
    case 'charged':
    case 'shot':
    case 'shotEnd':
      return `${e.type}${e.who}:${e.serial}`;
    default:
      return null;
  }
}
