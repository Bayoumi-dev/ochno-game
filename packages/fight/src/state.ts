import type { RngState } from '@ochno/engine';

export type PlayerId = string;

/** The two characters: Dudu, a heavy-hitting brown bear, and Bubu, a quick panda. */
export const FIGHTERS = ['dudu', 'bubu'] as const;
export type Fighter = (typeof FIGHTERS)[number];

/** The rules run in fixed frames, 60 a second. Every duration below is in frames. */
export const FPS = 60;
export const FRAME_MS = 1000 / FPS;

/** How a character differs: metres per second, and multipliers on the move table. */
export type FighterStats = {
  walk: number;
  strafe: number;
  back: number;
  run: number;
  /** Multiplies a move's wind-up and recovery; below 1 is faster. */
  tempo: number;
  damage: number;
};

export const STATS: Record<Fighter, FighterStats> = {
  dudu: { walk: 3.1, strafe: 2.7, back: 2.4, run: 5.0, tempo: 1.03, damage: 1.06 },
  bubu: { walk: 3.5, strafe: 3.1, back: 2.8, run: 5.6, tempo: 0.98, damage: 0.94 },
};

export const FIGHT_RULES = {
  maxHp: 100,
  /** A round is a minute; then the fighter with more health wins it. */
  roundFrames: 60 * FPS,
  roundsToWin: 2,
  /** Past this round the match is decided even if draws kept anyone from winning it. */
  maxRounds: 5,
  countdownFrames: 150,
  roundOverFrames: 200,

  /** The arena is a circle; fighters start this far from the middle, facing each other. */
  arenaRadius: 7.5,
  startDistance: 1.7,
  /** Fighters can't stand closer than two of these. */
  bodyRadius: 0.5,

  gravity: 19,
  jumpSpeed: 6.8,
  jumpSquat: 4,
  landFrames: 6,

  dodgeFrames: 24,
  /** The dodge can't be hit in [from, to). */
  dodgeSafe: [2, 15] as const,
  dodgeSpeed: 8.2,
  /** From this frame of a dodge, an attack can come out. */
  dodgeCancel: 17,
  /** Frames after a dodge before another: no rolling around forever. */
  dodgeCooldown: 16,

  guardMax: 100,
  guardRegen: 0.45,
  guardBreakFrames: 70,
  /** Half the angle a guard covers, in radians. Hits from behind go through. */
  guardArc: 1.25,
  /** Raising the guard this many frames before a hit parries it. */
  parryWindow: 8,
  /** The same against an attack that keeps being repeated. */
  parryWindowStale: 15,
  /** Raising the guard again sooner than this gives no parry. */
  parryCooldown: 24,
  parryStagger: 42,

  meterMax: 100,
  boostCost: 50,
  boostFrames: 300,
  boostSpeed: 1.3,
  boostTempo: 0.86,
  finisherCost: 100,
  /** Hits in a row, without a miss or being hit, that unlock the ranged blast. */
  blastHits: 3,
  /** A parried blast flies back this much faster. */
  reflectSpeed: 1.3,

  parryMeter: 9,
  evadeMeter: 7,

  /** Hits after the first in a combo lose this share of damage each, down to `comboFloor`. */
  comboScale: 0.1,
  comboFloor: 0.4,
  /** A combo is cut short with a knockdown at this many hits. */
  comboMax: 9,
  /** A repeated attack counts as stale if it is among this many of the latest. */
  staleMemory: 9,
  /** Damage of an attack by how often it's in that memory (0, 1, 2, 3+). */
  staleDamage: [1, 1, 0.7, 0.45] as const,
  /** Extra wind-up frames by the same count. */
  staleSlow: [0, 0, 2, 4] as const,
  /** Stun a worn-out attack loses: it stops chaining and can be answered even when it hits. */
  staleStun: [0, 0, 7, 12] as const,

  downFrames: 22,
  getupFrames: 26,
  /** Still safe this long after getting up, so nobody is trapped on the ground. */
  getupSafe: 10,

  /** A press waits this long for its chance (e.g. to chain into the next hit). */
  bufferFrames: 11,
} as const;

/** Every attack in the game (see moves.ts). */
export const MOVE_IDS = [
  'jab',
  'cross',
  'hook',
  'uppercut',
  'frontKick',
  'roundhouse',
  'sweep',
  'spinKick',
  'dashPunch',
  'slideKick',
  'airPunch',
  'airKick',
  'finisherDudu',
  'finisherBubu',
  'blastDudu',
  'blastBubu',
] as const;
export type MoveId = (typeof MOVE_IDS)[number];

export const BUTTONS = ['punch', 'kick', 'jump', 'dodge', 'boost', 'finisher', 'blast'] as const;
export type Button = (typeof BUTTONS)[number];

/** What a player does in one frame. `mx`/`mz` point the stick in the world (length 0..1). */
export type FighterInput = {
  mx: number;
  mz: number;
  guard: boolean;
  press: Button | null;
};

export const NO_INPUT: FighterInput = { mx: 0, mz: 0, guard: false, press: null };

/**
 * What a fighter is doing. `move`: standing, walking or running. `jump`: leaving the
 * ground, then in the air. `stagger`: open after being parried or guard-broken.
 * `launched`: hit off the ground. `down`: lying on it. `ko` and `win` end a round.
 */
export const ACTIONS = [
  'move',
  'attack',
  'jump',
  'land',
  'dodge',
  'guard',
  'blockstun',
  'hitstun',
  'stagger',
  'launched',
  'down',
  'getup',
  'boost',
  'ko',
  'win',
] as const;
export type Action = (typeof ACTIONS)[number];

/** Where a hit lands, for the reaction to it. */
export const HURTS = ['head', 'body', 'legs', 'heavy', 'spin'] as const;
export type Hurt = (typeof HURTS)[number];

/** Whether the current attack has touched the other fighter. */
export const CONTACTS = ['none', 'hit', 'blocked', 'parried', 'evaded'] as const;
export type Contact = (typeof CONTACTS)[number];

export type FighterState = {
  id: PlayerId;
  name: string;
  fighter: Fighter;
  hp: number;
  /** 0..meterMax, filled by hits and combos. Carries over between rounds. */
  meter: number;
  /** Hits landed in a row. At `blastHits` the blast is unlocked and waits to be used. */
  streak: number;
  roundWins: number;

  /** The feet, in metres. y is the height above the ground. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Radians; forward is (sin, cos) in (x, z). */
  facing: number;

  action: Action;
  /** Frames since the action started (hitstop doesn't count). */
  t: number;
  /** How long the action lasts, for those with a set length. */
  dur: number;
  /** Counts attacks, so each can hit once. */
  serial: number;
  move: MoveId | null;
  /** The attack's own timing: wind-up, active and recovery frames. */
  startup: number;
  active: number;
  recover: number;
  contact: Contact;
  /** Frames since the contact, for chaining. */
  contactT: number;
  /** How stale the current attack was when it started (0..3). */
  stale: number;
  /** The latest attacks started, newest last. */
  recent: MoveId[];

  /** Both fighters freeze for a moment when a hit lands. */
  hitstop: number;
  guard: number;
  /** Frames the guard has been up. */
  guardT: number;
  /** Frames since the guard was last raised, to stop parry mashing. */
  guardAgo: number;
  /** Whether raising the guard this time can parry. */
  canParry: boolean;
  dodgeWait: number;
  /** The dodge's direction, or the way a hit pushed. */
  dirX: number;
  dirZ: number;
  evaded: boolean;
  invuln: number;
  boost: number;
  /** Frames the stick has been pushed all the way. */
  runT: number;
  running: boolean;
  airAttacked: boolean;

  hurt: Hurt;
  /** Hits taken in the combo going on, and their damage. */
  comboHits: number;
  comboDamage: number;

  /** Held input, kept so a phone can guess ahead. */
  mx: number;
  mz: number;
  holdGuard: boolean;
  buffer: Button | null;
  bufferT: number;
};

/** A blast on its way across the arena. */
export type Shot = {
  /** Who it hurts for: the one who threw it, or who parried it back. */
  owner: 0 | 1;
  /** Counted with its owner's attacks. */
  serial: number;
  move: MoveId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** Frames since it was let go. */
  t: number;
  /** It was dodged: it flies on but can't hit any more. */
  spent: boolean;
};

export type FightPhase = 'countdown' | 'fighting' | 'roundOver' | 'over';

/** The whole match, in plain data. Nothing is hidden, so both players may see all of it. */
export type FightState = {
  /** Frames since the match started. */
  frame: number;
  phase: FightPhase;
  /** Frames left in the phase. */
  phaseLeft: number;
  round: number;
  fighters: [FighterState, FighterState];
  shots: Shot[];
  winner: PlayerId | null;
  /** The player who forfeited, if the match ended that way. */
  out: PlayerId | null;
  rng: RngState;
};

export type RoundWinReason = 'ko' | 'time';
export type MatchWinReason = 'rounds' | 'forfeit';
export type Point = { x: number; y: number; z: number };

/** `who` is the fighter's index, 0 or 1. */
export type FightEvent =
  | { type: 'roundStarting'; round: number }
  | { type: 'roundStarted'; round: number }
  | { type: 'attack'; who: number; move: MoveId; serial: number }
  /** A fist or foot reached the other fighter at `at`. */
  | {
      type: 'hit';
      who: number;
      serial: number;
      move: MoveId;
      damage: number;
      combo: number;
      at: Point;
      ko: boolean;
    }
  | { type: 'block'; who: number; serial: number; move: MoveId; damage: number; at: Point }
  | { type: 'parry'; who: number; serial: number; move: MoveId; at: Point }
  | { type: 'guardBreak'; who: number; serial: number; at: Point }
  /** A dodge slipped an attack that would have hit. `who` dodged. */
  | { type: 'evade'; who: number; serial: number }
  /** An attack ended without touching anyone. */
  | { type: 'whiff'; who: number; move: MoveId; serial: number }
  | { type: 'jump'; who: number }
  | { type: 'land'; who: number; hard: boolean }
  | { type: 'dodge'; who: number }
  | { type: 'boost'; who: number }
  /** The blast is unlocked. */
  | { type: 'charged'; who: number; serial: number }
  /** A blast leaves the fighter's hands. */
  | { type: 'shot'; who: number; serial: number; move: MoveId; at: Point }
  /** A blast ended without hurting anyone: it faded out, or met the other one. */
  | { type: 'shotEnd'; who: number; serial: number; move: MoveId; at: Point; clash: boolean }
  | { type: 'roundWon'; playerId: PlayerId | null; reason: RoundWinReason; round: number }
  | { type: 'playerLeft'; playerId: PlayerId }
  | { type: 'matchWon'; playerId: PlayerId; reason: MatchWinReason };

export type FightStepResult = { state: FightState; events: FightEvent[] };
