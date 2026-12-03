import type { Fighter, FighterState, Hurt, MoveId, Point } from './state';

/** The body part that strikes. The app's animation puts it exactly on the strike path. */
export type Limb = 'handL' | 'handR' | 'footL' | 'footR';

/**
 * A point on a strike's path, in metres from the fighter's feet: `f` forward, `s` to its
 * left, `h` up. `p` is the moment in the move: 0..1 wind-up, 1..2 active (it can hit),
 * 2..3 recovery.
 */
export type PathKey = { p: number; f: number; s: number; h: number };

export type ShotSpec = {
  /** Metres per second. */
  speed: number;
  radius: number;
  /** How fast it can bend towards the target, rad/s: a side-step still beats it. */
  turn: number;
  /** The height it settles to: a jump clears it. */
  height: number;
};

export type MoveSpec = {
  limb: Limb;
  startup: number;
  active: number;
  recover: number;
  damage: number;
  /** Radius of the fist or foot. */
  radius: number;
  path: readonly PathKey[];
  hitstun: number;
  blockstun: number;
  hitstop: number;
  /** Speed the target is knocked back at, in m/s. */
  push: number;
  /** Upward speed the target is sent off the ground at. */
  launch?: number;
  hurt: Hurt;
  guardDamage: number;
  /** Step into the attack: how far, and between which moments. */
  lunge?: { from: number; to: number; distance: number };
  /** How fast the attacker can still turn to follow the target while winding up, rad/s. */
  track: number;
  /** What each button chains into after this attack touches (hits or is blocked). */
  next?: { punch?: MoveId; kick?: MoveId };
  /** After a hit, a jump can follow. */
  jumpCancel?: boolean;
  air?: boolean;
  /** Keeps going through hits taken while winding up. */
  armored?: boolean;
  /** Share of damage that gets through a guard. */
  chip?: number;
  /** Throws a blast instead of striking. */
  shot?: ShotSpec;
};

const REST_L: Omit<PathKey, 'p'> = { f: 0.4, s: 0.16, h: 1.01 };
const REST_R: Omit<PathKey, 'p'> = { f: 0.3, s: -0.14, h: 0.98 };
const STAND_L: Omit<PathKey, 'p'> = { f: 0.16, s: 0.17, h: 0.07 };
const STAND_R: Omit<PathKey, 'p'> = { f: -0.18, s: -0.19, h: 0.07 };

/**
 * The move table. Quick attacks reach less and reward less; heavy ones are slow enough to
 * see coming and leave the attacker open when they miss or are blocked.
 */
export const MOVES: Record<MoveId, MoveSpec> = {
  jab: {
    limb: 'handL',
    startup: 8,
    active: 4,
    recover: 13,
    damage: 4,
    radius: 0.13,
    path: [
      { p: 0, ...REST_L },
      { p: 0.55, f: 0.26, s: 0.2, h: 0.93 },
      { p: 1, f: 0.66, s: 0.08, h: 1.08 },
      { p: 1.45, f: 0.94, s: 0, h: 1.14 },
      { p: 2, f: 0.92, s: 0, h: 1.14 },
      { p: 3, ...REST_L },
    ],
    hitstun: 21,
    blockstun: 12,
    hitstop: 4,
    push: 1.6,
    hurt: 'head',
    guardDamage: 7,
    lunge: { from: 0.4, to: 1.5, distance: 0.22 },
    track: 8,
    next: { punch: 'cross', kick: 'sweep' },
  },
  cross: {
    limb: 'handR',
    startup: 10,
    active: 4,
    recover: 17,
    damage: 6,
    radius: 0.14,
    path: [
      { p: 0, ...REST_R },
      { p: 0.55, f: 0.02, s: -0.34, h: 0.9 },
      { p: 1, f: 0.62, s: -0.14, h: 1.06 },
      { p: 1.4, f: 1.02, s: 0, h: 1.14 },
      { p: 2, f: 1.0, s: 0.02, h: 1.12 },
      { p: 3, ...REST_R },
    ],
    hitstun: 23,
    blockstun: 14,
    hitstop: 5,
    push: 2.0,
    hurt: 'head',
    guardDamage: 10,
    lunge: { from: 0.4, to: 1.4, distance: 0.32 },
    track: 6,
    next: { punch: 'uppercut', kick: 'roundhouse' },
  },
  hook: {
    limb: 'handL',
    startup: 12,
    active: 5,
    recover: 18,
    damage: 7,
    radius: 0.15,
    path: [
      { p: 0, ...REST_L },
      { p: 0.6, f: 0.12, s: 0.58, h: 0.95 },
      { p: 1, f: 0.52, s: 0.6, h: 1.1 },
      { p: 1.4, f: 0.86, s: 0.22, h: 1.14 },
      { p: 1.75, f: 0.8, s: -0.22, h: 1.14 },
      { p: 2, f: 0.62, s: -0.4, h: 1.1 },
      { p: 3, ...REST_L },
    ],
    hitstun: 25,
    blockstun: 14,
    hitstop: 6,
    push: 1.7,
    hurt: 'spin',
    guardDamage: 13,
    lunge: { from: 0.5, to: 1.4, distance: 0.25 },
    track: 11,
    next: { punch: 'uppercut', kick: 'spinKick' },
  },
  uppercut: {
    limb: 'handR',
    startup: 14,
    active: 5,
    recover: 26,
    damage: 10,
    radius: 0.16,
    path: [
      { p: 0, ...REST_R },
      { p: 0.6, f: 0.05, s: -0.32, h: 0.42 },
      { p: 1, f: 0.42, s: -0.16, h: 0.55 },
      { p: 1.5, f: 0.74, s: 0, h: 1.06 },
      { p: 2, f: 0.58, s: 0.04, h: 1.62 },
      { p: 2.3, f: 0.52, s: 0.04, h: 1.6 },
      { p: 3, ...REST_R },
    ],
    hitstun: 30,
    blockstun: 14,
    hitstop: 8,
    push: 1.1,
    launch: 6.2,
    hurt: 'heavy',
    guardDamage: 18,
    lunge: { from: 0.5, to: 1.4, distance: 0.3 },
    track: 5,
    jumpCancel: true,
  },
  frontKick: {
    limb: 'footR',
    startup: 14,
    active: 4,
    recover: 19,
    damage: 8,
    radius: 0.15,
    path: [
      { p: 0, ...STAND_R },
      { p: 0.6, f: 0.28, s: -0.12, h: 0.6 },
      { p: 1, f: 0.6, s: -0.06, h: 0.76 },
      { p: 1.4, f: 1.02, s: 0, h: 0.82 },
      { p: 2, f: 1.0, s: 0, h: 0.8 },
      { p: 2.4, f: 0.36, s: -0.1, h: 0.56 },
      { p: 3, ...STAND_R },
    ],
    hitstun: 22,
    blockstun: 15,
    hitstop: 6,
    push: 4.2,
    hurt: 'body',
    guardDamage: 17,
    lunge: { from: 0.3, to: 1.3, distance: 0.38 },
    track: 5,
    next: { punch: 'hook', kick: 'spinKick' },
  },
  roundhouse: {
    limb: 'footR',
    startup: 18,
    active: 5,
    recover: 26,
    damage: 12,
    radius: 0.17,
    path: [
      { p: 0, ...STAND_R },
      { p: 0.6, f: -0.12, s: -0.58, h: 0.62 },
      { p: 1, f: 0.42, s: -0.78, h: 0.98 },
      { p: 1.4, f: 0.9, s: -0.28, h: 1.18 },
      { p: 1.7, f: 0.9, s: 0.2, h: 1.16 },
      { p: 2, f: 0.56, s: 0.66, h: 0.95 },
      { p: 2.4, f: 0.2, s: 0.4, h: 0.4 },
      { p: 3, ...STAND_R },
    ],
    hitstun: 34,
    blockstun: 18,
    hitstop: 9,
    push: 4.6,
    launch: 3.2,
    hurt: 'spin',
    guardDamage: 32,
    lunge: { from: 0.4, to: 1.3, distance: 0.38 },
    track: 6,
  },
  sweep: {
    limb: 'footL',
    startup: 14,
    active: 5,
    recover: 22,
    damage: 7,
    radius: 0.15,
    path: [
      { p: 0, ...STAND_L },
      { p: 0.6, f: -0.02, s: 0.6, h: 0.14 },
      { p: 1, f: 0.48, s: 0.72, h: 0.14 },
      { p: 1.45, f: 0.92, s: 0.24, h: 0.14 },
      { p: 1.8, f: 0.9, s: -0.3, h: 0.14 },
      { p: 2, f: 0.7, s: -0.5, h: 0.14 },
      { p: 3, ...STAND_L },
    ],
    hitstun: 30,
    blockstun: 14,
    hitstop: 6,
    push: 1.4,
    launch: 2.6,
    hurt: 'legs',
    guardDamage: 14,
    lunge: { from: 0.4, to: 1.3, distance: 0.32 },
    track: 6,
  },
  spinKick: {
    limb: 'footL',
    startup: 20,
    active: 5,
    recover: 28,
    damage: 13,
    radius: 0.18,
    path: [
      { p: 0, ...STAND_L },
      { p: 0.45, f: -0.4, s: -0.2, h: 0.5 },
      { p: 1, f: 0.5, s: -0.3, h: 0.86 },
      { p: 1.4, f: 1.02, s: -0.02, h: 0.95 },
      { p: 2, f: 0.98, s: 0.18, h: 0.92 },
      { p: 2.4, f: 0.4, s: 0.4, h: 0.5 },
      { p: 3, ...STAND_L },
    ],
    hitstun: 34,
    blockstun: 18,
    hitstop: 10,
    push: 7,
    launch: 3.0,
    hurt: 'heavy',
    guardDamage: 34,
    lunge: { from: 0.3, to: 1.3, distance: 0.6 },
    track: 4,
  },
  dashPunch: {
    limb: 'handR',
    startup: 15,
    active: 5,
    recover: 24,
    damage: 10,
    radius: 0.16,
    path: [
      { p: 0, ...REST_R },
      { p: 0.6, f: -0.12, s: -0.4, h: 0.92 },
      { p: 1, f: 0.6, s: -0.16, h: 1.0 },
      { p: 1.35, f: 1.06, s: 0, h: 1.06 },
      { p: 2, f: 1.04, s: 0, h: 1.04 },
      { p: 3, ...REST_R },
    ],
    hitstun: 30,
    blockstun: 16,
    hitstop: 9,
    push: 5.4,
    launch: 2.4,
    hurt: 'heavy',
    guardDamage: 22,
    lunge: { from: 0.2, to: 1.6, distance: 1.5 },
    track: 3,
  },
  slideKick: {
    limb: 'footR',
    startup: 11,
    active: 13,
    recover: 24,
    damage: 8,
    radius: 0.16,
    path: [
      { p: 0, ...STAND_R },
      { p: 0.7, f: 0.4, s: -0.1, h: 0.14 },
      { p: 1, f: 0.78, s: -0.04, h: 0.16 },
      { p: 1.2, f: 0.9, s: 0, h: 0.16 },
      { p: 2, f: 0.9, s: 0, h: 0.14 },
      { p: 2.5, f: 0.3, s: -0.1, h: 0.14 },
      { p: 3, ...STAND_R },
    ],
    hitstun: 30,
    blockstun: 14,
    hitstop: 7,
    push: 2.0,
    launch: 2.8,
    hurt: 'legs',
    guardDamage: 14,
    lunge: { from: 0.2, to: 2, distance: 2.4 },
    track: 2,
  },
  airPunch: {
    limb: 'handR',
    startup: 9,
    active: 8,
    recover: 12,
    damage: 8,
    radius: 0.17,
    path: [
      { p: 0, ...REST_R },
      { p: 0.6, f: 0.05, s: -0.24, h: 1.5 },
      { p: 1, f: 0.5, s: -0.1, h: 1.45 },
      { p: 1.4, f: 0.86, s: 0, h: 0.92 },
      { p: 2, f: 0.64, s: 0.04, h: 0.36 },
      { p: 3, ...REST_R },
    ],
    hitstun: 24,
    blockstun: 14,
    hitstop: 7,
    push: 2.4,
    hurt: 'head',
    guardDamage: 14,
    track: 4,
    air: true,
  },
  airKick: {
    limb: 'footR',
    startup: 10,
    active: 14,
    recover: 14,
    damage: 9,
    radius: 0.17,
    path: [
      { p: 0, f: 0, s: -0.16, h: 0.2 },
      { p: 0.6, f: 0.16, s: -0.12, h: 0.46 },
      { p: 1, f: 0.6, s: -0.04, h: 0.4 },
      { p: 1.2, f: 0.92, s: 0, h: 0.36 },
      { p: 2, f: 0.92, s: 0, h: 0.32 },
      { p: 3, f: 0, s: -0.16, h: 0.1 },
    ],
    hitstun: 24,
    blockstun: 15,
    hitstop: 7,
    push: 3.6,
    hurt: 'body',
    guardDamage: 16,
    track: 3,
    air: true,
  },
  // Dudu winds up like a pitcher, then leaps in with a huge overhead smash.
  finisherDudu: {
    limb: 'handR',
    startup: 52,
    active: 8,
    recover: 40,
    damage: 32,
    radius: 0.26,
    path: [
      { p: 0, ...REST_R },
      { p: 0.3, f: -0.3, s: -0.5, h: 0.7 },
      { p: 0.75, f: -0.42, s: -0.42, h: 1.5 },
      { p: 1, f: 0.12, s: -0.2, h: 1.95 },
      { p: 1.3, f: 0.8, s: -0.04, h: 1.6 },
      { p: 1.5, f: 1.08, s: 0, h: 1.05 },
      { p: 1.7, f: 0.98, s: 0.02, h: 0.5 },
      { p: 2, f: 0.86, s: 0.04, h: 0.24 },
      { p: 2.4, f: 0.8, s: 0.04, h: 0.2 },
      { p: 3, ...REST_R },
    ],
    hitstun: 50,
    blockstun: 30,
    hitstop: 18,
    push: 7,
    launch: 5.4,
    hurt: 'heavy',
    guardDamage: 70,
    lunge: { from: 0.78, to: 1.5, distance: 2.6 },
    track: 3.2,
    armored: true,
    chip: 0.35,
  },
  // Bubu crouches and spins, then flies in with a tornado kick.
  finisherBubu: {
    limb: 'footR',
    startup: 48,
    active: 9,
    recover: 42,
    damage: 30,
    radius: 0.25,
    path: [
      { p: 0, ...STAND_R },
      { p: 0.3, f: -0.24, s: -0.3, h: 0.1 },
      { p: 0.8, f: -0.3, s: -0.5, h: 0.2 },
      { p: 1, f: 0.1, s: -0.72, h: 0.8 },
      { p: 1.35, f: 1.0, s: -0.4, h: 1.08 },
      { p: 1.7, f: 1.0, s: 0.3, h: 1.12 },
      { p: 2, f: 0.5, s: 0.62, h: 0.8 },
      { p: 2.4, f: 0.1, s: 0.2, h: 0.2 },
      { p: 3, ...STAND_R },
    ],
    hitstun: 50,
    blockstun: 30,
    hitstop: 18,
    push: 8,
    launch: 5.0,
    hurt: 'spin',
    guardDamage: 70,
    lunge: { from: 0.78, to: 1.5, distance: 2.9 },
    track: 3.2,
    armored: true,
    chip: 0.35,
  },
  // Dudu gathers fire at the hip and shoves it out with both hands: slow, big and heavy.
  blastDudu: {
    limb: 'handR',
    startup: 27,
    active: 5,
    recover: 25,
    damage: 19,
    radius: 0.16,
    path: [
      { p: 0, ...REST_R },
      { p: 0.35, f: -0.08, s: -0.36, h: 0.72 },
      { p: 0.86, f: -0.14, s: -0.4, h: 0.7 },
      { p: 1.2, f: 0.78, s: -0.07, h: 0.98 },
      { p: 2, f: 0.8, s: -0.07, h: 1.0 },
      { p: 2.4, f: 0.7, s: -0.1, h: 0.98 },
      { p: 3, ...REST_R },
    ],
    hitstun: 34,
    blockstun: 22,
    hitstop: 11,
    push: 5.6,
    launch: 3.6,
    hurt: 'heavy',
    guardDamage: 38,
    track: 7,
    chip: 0.2,
    shot: { speed: 9, radius: 0.34, turn: 0.55, height: 0.5 },
  },
  // Bubu twirls, gathering stars, and whips them out of the turn: smaller but fast.
  blastBubu: {
    limb: 'handR',
    startup: 24,
    active: 5,
    recover: 23,
    damage: 16,
    radius: 0.15,
    path: [
      { p: 0, ...REST_R },
      { p: 0.22, f: 0.05, s: -0.48, h: 1.0 },
      { p: 0.4, f: -0.4, s: -0.18, h: 1.0 },
      { p: 0.55, f: -0.1, s: 0.46, h: 1.04 },
      { p: 0.68, f: 0.4, s: 0.2, h: 1.08 },
      { p: 0.8, f: 0.25, s: -0.4, h: 1.12 },
      { p: 0.92, f: -0.1, s: -0.5, h: 1.16 },
      { p: 1.2, f: 0.8, s: -0.04, h: 1.06 },
      { p: 2, f: 0.82, s: 0.02, h: 1.0 },
      { p: 2.4, f: 0.6, s: 0.12, h: 0.9 },
      { p: 3, ...REST_R },
    ],
    hitstun: 32,
    blockstun: 20,
    hitstop: 10,
    push: 4.8,
    launch: 3.4,
    hurt: 'spin',
    guardDamage: 32,
    track: 8,
    chip: 0.2,
    shot: { speed: 11.5, radius: 0.28, turn: 0.45, height: 0.5 },
  },
};

export function blastOf(fighter: Fighter): MoveId {
  return fighter === 'dudu' ? 'blastDudu' : 'blastBubu';
}

/** Frames into the active part of a blast attack at which it leaves the hands. */
export const SHOT_RELEASE = 1;

export function finisherOf(fighter: Fighter): MoveId {
  return fighter === 'dudu' ? 'finisherDudu' : 'finisherBubu';
}

/** The moment of an attack `t` frames in: 0..1 wind-up, 1..2 active, 2..3 recovery. */
export function movePhase(
  f: Pick<FighterState, 'startup' | 'active' | 'recover'>,
  t: number,
): number {
  if (t < f.startup) return t / f.startup;
  if (t < f.startup + f.active) return 1 + (t - f.startup) / f.active;
  return Math.min(3, 2 + (t - f.startup - f.active) / f.recover);
}

/** Where the striking fist or foot is at moment `p`, from the fighter's feet. */
export function strikePath(move: MoveId, p: number): { f: number; s: number; h: number } {
  const path = MOVES[move].path;
  let i = 0;
  while (i < path.length - 2 && path[i + 1]!.p <= p) i++;
  const a = path[i]!;
  const b = path[i + 1]!;
  const k = Math.max(0, Math.min(1, (p - a.p) / (b.p - a.p)));
  // Ease through the wind-up and the recovery; the strike itself flies straight.
  const e = p >= 0.55 && p < 2 ? k : k * k * (3 - 2 * k);
  return { f: a.f + (b.f - a.f) * e, s: a.s + (b.s - a.s) * e, h: a.h + (b.h - a.h) * e };
}

/** The same, in the world. */
export function strikePoint(
  f: Pick<FighterState, 'x' | 'y' | 'z' | 'facing' | 'move' | 'startup' | 'active' | 'recover'>,
  t: number,
): Point {
  const k = strikePath(f.move!, movePhase(f, t));
  const sin = Math.sin(f.facing);
  const cos = Math.cos(f.facing);
  return {
    x: f.x + sin * k.f + cos * k.s,
    y: f.y + k.h,
    z: f.z + cos * k.f - sin * k.s,
  };
}

/**
 * The parts of a body that can be hit: upright capsules from `lo` to `hi` of radius `r`,
 * matching the drawn character.
 */
export const HURT_SHAPES = [
  { lo: 1.26, hi: 1.42, r: 0.38 },
  { lo: 0.56, hi: 1.06, r: 0.29 },
  { lo: 0.08, hi: 0.5, r: 0.24 },
] as const;

/** Whether a strike of radius `r` at `at` touches the fighter's body. */
export function touchesBody(
  target: Pick<FighterState, 'x' | 'y' | 'z'>,
  at: Point,
  r: number,
): boolean {
  const dx = at.x - target.x;
  const dz = at.z - target.z;
  const flat = dx * dx + dz * dz;
  const h = at.y - target.y;
  for (const shape of HURT_SHAPES) {
    const nearest = Math.max(shape.lo, Math.min(shape.hi, h));
    const dy = h - nearest;
    const reach = shape.r + r;
    if (flat + dy * dy <= reach * reach) return true;
  }
  return false;
}
