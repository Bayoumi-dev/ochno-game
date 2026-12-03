import { nextRandom } from '@ochno/engine';

import {
  blastOf,
  finisherOf,
  MOVES,
  movePhase,
  SHOT_RELEASE,
  strikePoint,
  touchesBody,
  type MoveSpec,
} from './moves';
import {
  FIGHT_RULES as R,
  NO_INPUT,
  STATS,
  type Fighter,
  type FighterInput,
  type FighterState,
  type FighterStats,
  type FightEvent,
  type FightState,
  type FightStepResult,
  type MatchWinReason,
  type MoveId,
  type PlayerId,
  type Point,
  type RoundWinReason,
  type Shot,
} from './state';

const DT = 1 / 60;

/** The way to the other fighter: a unit vector on the ground, and the distance. */
type Way = { x: number; z: number; dist: number };

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type FightPlayer = { id: PlayerId; name: string; fighter: Fighter };

export type CreateFightOptions = {
  players: [FightPlayer, FightPlayer];
  /** Any integer. The same seed and inputs always produce the same match. */
  seed: number;
};

/** Sets up a match in the countdown before round 1. */
export function createFight({ players, seed }: CreateFightOptions): FightStepResult {
  if (players.length !== 2) throw new Error(`A fight needs 2 players, got ${players.length}`);
  if (players[0].id === players[1].id) throw new Error('Player ids must be unique');
  const state: FightState = {
    frame: 0,
    phase: 'countdown',
    phaseLeft: R.countdownFrames,
    round: 1,
    fighters: [newFighter(players[0]), newFighter(players[1])],
    shots: [],
    winner: null,
    out: null,
    rng: seed | 0,
  };
  placeFighters(state);
  return { state, events: [{ type: 'roundStarting', round: 1 }] };
}

/**
 * Moves the match on by one frame (1/60 s) with each fighter's input. Never changes
 * `state`: it returns the next one, and what happened.
 */
export function stepFight(
  state: FightState,
  inputs: readonly [FighterInput, FighterInput],
): FightStepResult {
  const s = cloneFight(state);
  const events: FightEvent[] = [];
  if (s.phase === 'over' && s.out !== null) return { state: s, events };
  s.frame++;
  const fighting = s.phase === 'fighting';

  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i]!;
    takeInput(f, fighting ? inputs[i]! : NO_INPUT);
    if (f.hitstop > 0) f.hitstop--;
    else updateFighter(s, i, events);
  }
  separate(s);
  moveShots(s, events);
  if (fighting) {
    resolveStrikes(s, events);
    resolveShots(s, events);
  }
  updatePhase(s, events);
  return { state: s, events };
}

/** The player gives up the match: the other one wins. */
export function forfeitFight(state: FightState, playerId: PlayerId): FightStepResult {
  const s = cloneFight(state);
  const events: FightEvent[] = [];
  const i = s.fighters.findIndex((f) => f.id === playerId);
  if (i < 0 || s.phase === 'over') return { state: s, events };
  s.out = playerId;
  events.push({ type: 'playerLeft', playerId });
  endMatch(s, s.fighters[1 - i]!.id, 'forfeit', events);
  return { state: s, events };
}

export function cloneFight(s: FightState): FightState {
  const [a, b] = s.fighters;
  return {
    ...s,
    fighters: [
      { ...a, recent: a.recent.slice() },
      { ...b, recent: b.recent.slice() },
    ],
    shots: s.shots.map((shot) => ({ ...shot })),
  };
}

export function fighterOf(state: FightState, playerId: PlayerId): FighterState | undefined {
  return state.fighters.find((f) => f.id === playerId);
}

export function distanceBetween(s: Pick<FightState, 'fighters'>): number {
  const [a, b] = s.fighters;
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** How often `move` is among the fighter's latest attacks: 0 is fresh, 3 is worn out. */
export function staleness(f: Pick<FighterState, 'recent'>, move: MoveId): number {
  let n = 0;
  for (const m of f.recent) if (m === move) n++;
  return Math.min(3, n);
}

/** Whether the ranged blast is unlocked. */
export function hasBlast(f: Pick<FighterState, 'streak'>): boolean {
  return f.streak >= R.blastHits;
}

/** Whether the fighter can't act: hit, staggered, on the ground. */
export function isHelpless(f: Pick<FighterState, 'action'>): boolean {
  return (
    f.action === 'hitstun' ||
    f.action === 'blockstun' ||
    f.action === 'stagger' ||
    f.action === 'launched' ||
    f.action === 'down' ||
    f.action === 'ko'
  );
}

/** Seconds left in the round, rounded up; null outside one. */
export function roundSeconds(s: Pick<FightState, 'phase' | 'phaseLeft'>): number | null {
  return s.phase === 'fighting' ? Math.max(0, Math.ceil(s.phaseLeft / 60)) : null;
}

/** `a - b` as an angle between -PI and PI. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Which attack a button gives: it depends on the stick, and on running. */
export function pickMove(
  f: Pick<FighterState, 'mx' | 'mz' | 'running'>,
  button: 'punch' | 'kick',
  to: { x: number; z: number },
): MoveId {
  const size = Math.hypot(f.mx, f.mz);
  const ahead = f.mx * to.x + f.mz * to.z;
  if (f.running && ahead > 0) return button === 'punch' ? 'dashPunch' : 'slideKick';
  if (size > 0.45) {
    if (ahead / size < -0.6) return button === 'punch' ? 'uppercut' : 'sweep';
    if (ahead / size < 0.6) return button === 'punch' ? 'hook' : 'roundhouse';
  }
  return button === 'punch' ? 'jab' : 'frontKick';
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function newFighter(p: FightPlayer): FighterState {
  return {
    id: p.id,
    name: p.name,
    fighter: p.fighter,
    hp: R.maxHp,
    meter: 0,
    streak: 0,
    roundWins: 0,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    facing: 0,
    action: 'move',
    t: 0,
    dur: 0,
    serial: 0,
    move: null,
    startup: 0,
    active: 0,
    recover: 0,
    contact: 'none',
    contactT: 0,
    stale: 0,
    recent: [],
    hitstop: 0,
    guard: R.guardMax,
    guardT: 0,
    guardAgo: 999,
    canParry: false,
    dodgeWait: 0,
    dirX: 0,
    dirZ: 0,
    evaded: false,
    invuln: 0,
    boost: 0,
    runT: 0,
    running: false,
    airAttacked: false,
    hurt: 'head',
    comboHits: 0,
    comboDamage: 0,
    mx: 0,
    mz: 0,
    holdGuard: false,
    buffer: null,
    bufferT: 0,
  };
}

function placeFighters(s: FightState) {
  s.shots = [];
  s.fighters.forEach((f, i) => {
    // An unlocked blast isn't lost between rounds; hits towards one are.
    const streak = hasBlast(f) ? f.streak : 0;
    const keep = { meter: f.meter, streak, roundWins: f.roundWins, serial: f.serial };
    Object.assign(f, newFighter(f), keep);
    f.x = i === 0 ? -R.startDistance : R.startDistance;
    f.facing = i === 0 ? Math.PI / 2 : -Math.PI / 2;
  });
}

// ---------------------------------------------------------------------------
// One fighter, one frame
// ---------------------------------------------------------------------------

function takeInput(f: FighterState, input: FighterInput) {
  const size = Math.hypot(input.mx, input.mz);
  const scale = size > 1 ? 1 / size : 1;
  f.mx = Number.isFinite(size) ? input.mx * scale : 0;
  f.mz = Number.isFinite(size) ? input.mz * scale : 0;
  f.holdGuard = input.guard;
  if (input.press) {
    f.buffer = input.press;
    f.bufferT = R.bufferFrames;
  } else if (f.bufferT > 0 && f.hitstop === 0 && --f.bufferT === 0) {
    f.buffer = null;
  }
}

function setAction(f: FighterState, action: FighterState['action'], dur = 0) {
  f.action = action;
  f.t = 0;
  f.dur = dur;
  if (action !== 'attack') f.move = null;
  if (action !== 'guard') f.guardT = 0;
  if (action !== 'move') f.running = false;
}

function wayTo(f: FighterState, o: FighterState): Way {
  const dx = o.x - f.x;
  const dz = o.z - f.z;
  const dist = Math.hypot(dx, dz);
  return dist > 1e-6
    ? { x: dx / dist, z: dz / dist, dist }
    : { x: Math.sin(f.facing), z: Math.cos(f.facing), dist };
}

function turnTo(f: FighterState, angle: number, most: number) {
  const d = angleDiff(angle, f.facing);
  f.facing = angleDiff(f.facing + Math.max(-most, Math.min(most, d)), 0);
}

function clearBuffer(f: FighterState) {
  f.buffer = null;
  f.bufferT = 0;
}

function updateFighter(s: FightState, i: number, events: FightEvent[]) {
  const f = s.fighters[i]!;
  const stats = STATS[f.fighter];
  const to = wayTo(f, s.fighters[1 - i]!);
  const aim = Math.atan2(to.x, to.z);
  f.t++;
  if (f.invuln > 0) f.invuln--;
  if (f.boost > 0) f.boost--;
  if (f.dodgeWait > 0) f.dodgeWait--;
  if (f.guardAgo < 999) f.guardAgo++;
  if (f.action !== 'guard' && f.action !== 'blockstun') {
    f.guard = Math.min(R.guardMax, f.guard + R.guardRegen);
  }

  switch (f.action) {
    case 'move':
    case 'guard':
      if (act(s, i, to, events)) break;
      if (f.holdGuard && s.phase === 'fighting') {
        if (f.action !== 'guard') {
          setAction(f, 'guard');
          f.canParry = f.guardAgo >= R.parryCooldown;
          f.guardAgo = 0;
        }
        f.guardT++;
        turnTo(f, aim, 0.12);
        walk(f, f.mx * 1.3, f.mz * 1.3);
      } else {
        if (f.action === 'guard') setAction(f, 'move');
        locomotion(f, to, aim, stats);
      }
      break;

    case 'attack':
      updateAttack(s, i, aim, events);
      break;

    case 'jump':
      updateJump(f, i, aim, stats, events);
      break;

    case 'land':
    case 'boost':
    case 'getup':
      friction(f, 0.8);
      turnTo(f, aim, 0.1);
      if (f.t >= f.dur) setAction(f, 'move');
      break;

    case 'dodge': {
      const speed = R.dodgeSpeed * Math.max(0, 1 - (f.t / R.dodgeFrames) * 1.05);
      f.vx = f.dirX * speed;
      f.vz = f.dirZ * speed;
      turnTo(f, aim, 0.16);
      const strikes = f.buffer === 'punch' || f.buffer === 'kick';
      if (f.t >= R.dodgeCancel && strikes && act(s, i, to, events)) {
        f.dodgeWait = R.dodgeCooldown;
        break;
      }
      if (f.t >= R.dodgeFrames) {
        f.dodgeWait = R.dodgeCooldown;
        setAction(f, 'move');
      }
      break;
    }

    case 'blockstun':
      friction(f, 0.86);
      if (f.t >= f.dur) {
        setAction(f, f.holdGuard ? 'guard' : 'move');
        f.canParry = false;
      }
      break;

    case 'hitstun':
    case 'stagger':
      friction(f, f.action === 'stagger' ? 0.9 : 0.88);
      if (f.t >= f.dur) {
        setAction(f, 'move');
        endCombo(f);
      }
      break;

    case 'launched':
      friction(f, 0.995);
      break;

    case 'down':
      friction(f, 0.82);
      f.invuln = 2;
      if (f.t >= f.dur && s.phase === 'fighting') {
        endCombo(f);
        setAction(f, 'getup', R.getupFrames);
        f.invuln = R.getupFrames + R.getupSafe;
      }
      break;

    case 'ko':
    case 'win':
      friction(f, 0.86);
      break;
  }
  moveBody(f, i, events);
}

function updateJump(
  f: FighterState,
  i: number,
  aim: number,
  stats: FighterStats,
  events: FightEvent[],
) {
  if (f.t < R.jumpSquat) {
    friction(f, 0.85);
    return;
  }
  if (f.t === R.jumpSquat) {
    const speed = Math.hypot(f.mx, f.mz) > 0.3 ? (f.runT > 8 ? stats.run : stats.walk) : 0;
    f.vx = f.mx * speed * 0.95;
    f.vz = f.mz * speed * 0.95;
    f.vy = R.jumpSpeed;
    f.y = 0.001;
    events.push({ type: 'jump', who: i });
    return;
  }
  // A little steering in the air.
  f.vx += f.mx * 5 * DT;
  f.vz += f.mz * 5 * DT;
  turnTo(f, aim, 0.1);
  if (f.airAttacked || (f.buffer !== 'punch' && f.buffer !== 'kick')) return;
  const move = f.buffer === 'punch' ? 'airPunch' : 'airKick';
  f.airAttacked = true;
  startAttack(f, i, move, aim, events);
  if (move === 'airKick') {
    // Dive at the opponent.
    f.vx = Math.sin(f.facing) * 5.2;
    f.vz = Math.cos(f.facing) * 5.2;
    f.vy = Math.min(f.vy, 1.4);
  }
}

/** Starts whatever the buffered press asks for, if the fighter is free to. */
function act(s: FightState, i: number, to: Way, events: FightEvent[]): boolean {
  const f = s.fighters[i]!;
  if (s.phase !== 'fighting' || !f.buffer) return false;
  const aim = Math.atan2(to.x, to.z);
  switch (f.buffer) {
    case 'punch':
    case 'kick':
      startAttack(f, i, pickMove(f, f.buffer, to), aim, events);
      return true;
    case 'jump':
      clearBuffer(f);
      setAction(f, 'jump');
      f.airAttacked = false;
      return true;
    case 'dodge':
      if (f.dodgeWait > 0) return false;
      clearBuffer(f);
      startDodge(f, i, to, events);
      return true;
    case 'boost':
      return startBoost(f, i, events);
    case 'finisher':
      if (f.meter < R.finisherCost) {
        clearBuffer(f);
        return false;
      }
      f.meter -= R.finisherCost;
      startAttack(f, i, finisherOf(f.fighter), aim, events);
      return true;
    case 'blast':
      return startBlast(f, i, aim, events);
  }
}

function startBoost(f: FighterState, i: number, events: FightEvent[]): boolean {
  clearBuffer(f);
  if (f.meter < R.boostCost || f.boost > 0) return false;
  f.meter -= R.boostCost;
  f.boost = R.boostFrames;
  setAction(f, 'boost', 12);
  events.push({ type: 'boost', who: i });
  return true;
}

function startBlast(f: FighterState, i: number, aim: number, events: FightEvent[]): boolean {
  clearBuffer(f);
  if (!hasBlast(f)) return false;
  f.streak = 0;
  startAttack(f, i, blastOf(f.fighter), aim, events);
  return true;
}

function startDodge(f: FighterState, i: number, to: Way, events: FightEvent[]) {
  const size = Math.hypot(f.mx, f.mz);
  f.dirX = size > 0.3 ? f.mx / size : -to.x;
  f.dirZ = size > 0.3 ? f.mz / size : -to.z;
  f.evaded = false;
  setAction(f, 'dodge', R.dodgeFrames);
  events.push({ type: 'dodge', who: i });
}

function startAttack(f: FighterState, i: number, move: MoveId, aim: number, events: FightEvent[]) {
  const spec = MOVES[move];
  clearBuffer(f);
  setAction(f, 'attack');
  f.move = move;
  f.serial++;
  f.contact = 'none';
  f.contactT = 0;
  f.stale = spec.armored || spec.shot ? 0 : staleness(f, move);
  f.recent = [...f.recent.slice(1 - R.staleMemory), move];
  const tempo = STATS[f.fighter].tempo * (f.boost > 0 ? R.boostTempo : 1);
  f.startup = Math.round(spec.startup * tempo) + (R.staleSlow[f.stale] ?? 0);
  f.active = spec.active;
  f.recover = Math.round(spec.recover * tempo);
  f.dur = f.startup + f.active + f.recover;
  turnTo(f, aim, 0.6);
  if (!spec.air) friction(f, 0.5);
  events.push({ type: 'attack', who: i, move, serial: f.serial });
}

function updateAttack(s: FightState, i: number, aim: number, events: FightEvent[]) {
  const f = s.fighters[i]!;
  const spec = MOVES[f.move!];
  const p = movePhase(f, f.t);
  // Once the strike is on its way it can't turn: side-stepping it works.
  if (p < 0.8) turnTo(f, aim, spec.track * DT);
  if (f.contact !== 'none') f.contactT++;

  if (!spec.air) {
    const lunge = spec.lunge;
    // Step in, but never into or past the other fighter.
    const room = wayTo(f, s.fighters[1 - i]!).dist > 1.06;
    if (lunge && room && p >= lunge.from && p <= lunge.to && f.contact === 'none') {
      const frames = frameAt(f, lunge.to) - frameAt(f, lunge.from);
      const speed = (lunge.distance / Math.max(1, frames)) * 60;
      f.vx = Math.sin(f.facing) * speed;
      f.vz = Math.cos(f.facing) * speed;
    } else {
      friction(f, 0.8);
    }
  }

  // Chain into the next hit, but only if this one touched: a miss has to be recovered.
  const touched = f.contact === 'hit' || f.contact === 'blocked';
  if (touched && f.contactT >= 3 && s.phase === 'fighting') {
    const press = f.buffer;
    if (press === 'punch' || press === 'kick') {
      const next = spec.next?.[press];
      if (next) {
        startAttack(f, i, next, aim, events);
        return;
      }
    }
    if (f.contact === 'hit' && press === 'jump' && spec.jumpCancel) {
      clearBuffer(f);
      setAction(f, 'jump');
      f.airAttacked = false;
      return;
    }
    if (f.contact === 'hit' && press === 'boost' && startBoost(f, i, events)) return;
    if (f.contact === 'hit' && press === 'blast' && startBlast(f, i, aim, events)) return;
  }
  if (spec.shot && f.t === f.startup + SHOT_RELEASE) letGo(s, i, events);

  const missed = f.contact === 'none' || f.contact === 'evaded';
  if (f.t === f.startup + f.active && missed && !spec.shot) {
    breakStreak(f);
    f.recover = Math.round(f.recover * 1.25);
    f.dur = f.startup + f.active + f.recover;
    events.push({ type: 'whiff', who: i, move: f.move!, serial: f.serial });
  }
  if (f.t >= f.dur) {
    if (f.y > 0) {
      setAction(f, 'jump');
      f.t = R.jumpSquat + 1;
    } else {
      setAction(f, 'move');
    }
  }
}

/** The frame at which an attack reaches moment `p`. */
function frameAt(f: FighterState, p: number): number {
  if (p <= 1) return f.startup * p;
  if (p <= 2) return f.startup + f.active * (p - 1);
  return f.startup + f.active + f.recover * (p - 2);
}

function locomotion(f: FighterState, to: Way, aim: number, stats: FighterStats) {
  const size = Math.hypot(f.mx, f.mz);
  f.runT = size > 0.88 ? Math.min(60, f.runT + 1) : 0;
  const ahead = size > 0.01 ? (f.mx * to.x + f.mz * to.z) / size : 0;
  const room = to.dist > 2.3 || ahead < -0.3;
  if (f.running) f.running = size > 0.7 && (to.dist > 1.5 || ahead < 0.2);
  else f.running = f.runT > 9 && room;

  let speed: number;
  if (f.running) {
    speed = stats.run;
    turnTo(f, Math.atan2(f.mx, f.mz), 0.22);
  } else {
    speed = ahead > 0.5 ? stats.walk : ahead < -0.5 ? stats.back : stats.strafe;
    turnTo(f, aim, 0.2);
  }
  if (f.boost > 0) speed *= R.boostSpeed;
  walk(f, f.mx * speed, f.mz * speed);
}

/** Moves the velocity towards (vx, vz): quick to start, a little slower to stop. */
function walk(f: FighterState, vx: number, vz: number) {
  const dx = vx - f.vx;
  const dz = vz - f.vz;
  const d = Math.hypot(dx, dz);
  const most = (vx || vz ? 48 : 36) * DT;
  const k = d > most ? most / d : 1;
  f.vx += dx * k;
  f.vz += dz * k;
}

function friction(f: FighterState, keep: number) {
  f.vx *= keep;
  f.vz *= keep;
}

function keepInside(f: FighterState): boolean {
  const far = Math.hypot(f.x, f.z);
  const most = R.arenaRadius - R.bodyRadius;
  if (far <= most) return false;
  f.x = (f.x / far) * most;
  f.z = (f.z / far) * most;
  return true;
}

function moveBody(f: FighterState, i: number, events: FightEvent[]) {
  f.x += f.vx * DT;
  f.z += f.vz * DT;
  if (f.y > 0 || f.vy > 0) {
    f.vy -= R.gravity * DT;
    f.y += f.vy * DT;
    if (f.y <= 0) {
      f.y = 0;
      f.vy = 0;
      touchDown(f, i, events);
    }
  }
  if (keepInside(f)) {
    const far = Math.hypot(f.x, f.z);
    const out = (f.vx * f.x + f.vz * f.z) / far;
    if (out > 0) {
      f.vx -= (f.x / far) * out;
      f.vz -= (f.z / far) * out;
    }
  }
}

function touchDown(f: FighterState, i: number, events: FightEvent[]) {
  if (f.action === 'launched') {
    events.push({ type: 'land', who: i, hard: true });
    if (f.hp <= 0) {
      setAction(f, 'ko');
    } else {
      setAction(f, 'down', R.downFrames);
      f.invuln = 2;
    }
    return;
  }
  events.push({ type: 'land', who: i, hard: false });
  if (f.action === 'attack') {
    // Landing mid-attack: a miss costs a longer landing.
    const missed = f.contact === 'none' || f.contact === 'evaded';
    if (missed) {
      breakStreak(f);
      events.push({ type: 'whiff', who: i, move: f.move!, serial: f.serial });
    }
    setAction(f, 'land', missed ? 16 : 8);
  } else {
    setAction(f, 'land', R.landFrames);
  }
}

/** The hits in a row start over, unless the blast is already unlocked. */
function breakStreak(f: FighterState) {
  if (!hasBlast(f)) f.streak = 0;
}

function endCombo(f: FighterState) {
  f.comboHits = 0;
  f.comboDamage = 0;
}

/** Pushes the two bodies apart; at the wall, the other one gives way. */
function separate(s: FightState) {
  const [a, b] = s.fighters;
  if (Math.abs(a.y - b.y) > 1.15) return;
  for (const f of s.fighters) if (f.action === 'down' || f.action === 'ko') return;
  for (let pass = 0; pass < 2; pass++) {
    const to = wayTo(a, b);
    const gap = R.bodyRadius * 2 - to.dist;
    if (gap <= 0) return;
    a.x -= (to.x * gap) / 2;
    a.z -= (to.z * gap) / 2;
    b.x += (to.x * gap) / 2;
    b.z += (to.z * gap) / 2;
    if (!keepInside(a) && !keepInside(b)) return;
  }
}

// ---------------------------------------------------------------------------
// Hits
// ---------------------------------------------------------------------------

function resolveStrikes(s: FightState, events: FightEvent[]) {
  // Find both first, so two attacks landing on the same frame trade.
  const first = findContact(s, 0);
  const second = findContact(s, 1);
  if (first) land(s, 0, first, events);
  if (second) land(s, 1, second, events);
}

/** Where the attacker's fist or foot touches the other fighter this frame, if it does. */
function findContact(s: FightState, i: number): { at: Point; move: MoveId } | null {
  const f = s.fighters[i]!;
  const o = s.fighters[1 - i]!;
  if (f.action !== 'attack' || !f.move || f.contact !== 'none' || f.hitstop > 0) return null;
  if (f.t < f.startup || f.t >= f.startup + f.active) return null;
  if (o.action === 'down' || o.action === 'ko' || o.action === 'win') return null;
  if (o.invuln > 0) return null;
  const { radius, shot } = MOVES[f.move];
  if (shot) return null;
  // Look between this frame and the last one too, so a fast strike can't skip over a body.
  for (const back of [0, 0.25, 0.5, 0.75]) {
    const at = strikePoint(f, f.t - back);
    if (touchesBody(o, at, radius)) return { at, move: f.move };
  }
  return null;
}

function land(s: FightState, i: number, c: { at: Point; move: MoveId }, events: FightEvent[]) {
  const f = s.fighters[i]!;
  const o = s.fighters[1 - i]!;
  const spec = MOVES[c.move];

  if (o.action === 'dodge' && o.t >= R.dodgeSafe[0] && o.t < R.dodgeSafe[1]) {
    f.contact = 'evaded';
    if (!o.evaded) {
      o.evaded = true;
      gainMeter(o, R.evadeMeter);
      events.push({ type: 'evade', who: 1 - i, serial: f.serial });
    }
    return;
  }

  const to = wayTo(f, o);
  const guarding = (o.action === 'guard' || o.action === 'blockstun') && o.y === 0;
  const front = Math.abs(angleDiff(Math.atan2(-to.x, -to.z), o.facing)) <= R.guardArc;
  if (!guarding || !front) return hit(s, i, c, spec, to, events);
  const window = f.stale >= 2 ? R.parryWindowStale : R.parryWindow;
  if (o.action === 'guard' && o.canParry && o.guardT <= window && !spec.armored) {
    return parry(s, i, c, to, events);
  }
  block(s, i, c, spec, to, events);
}

type Contact = { at: Point; move: MoveId };

function parry(s: FightState, i: number, c: Contact, to: Way, events: FightEvent[]) {
  const f = s.fighters[i]!;
  const o = s.fighters[1 - i]!;
  events.push({ type: 'parry', who: 1 - i, serial: f.serial, move: c.move, at: c.at });
  gainMeter(o, R.parryMeter);
  f.contact = 'parried';
  breakStreak(f);
  clearBuffer(f);
  endCombo(f);
  if (f.y > 0) {
    setAction(f, 'launched');
    f.hurt = 'body';
    f.vy = 2.4;
  } else {
    setAction(f, 'stagger', R.parryStagger);
  }
  f.vx = -to.x * 2.2;
  f.vz = -to.z * 2.2;
  f.hitstop = 9;
  o.hitstop = 5;
  setAction(o, 'move');
  o.guardAgo = 0;
}

function block(
  s: FightState,
  i: number,
  c: Contact,
  spec: MoveSpec,
  to: Way,
  events: FightEvent[],
  shot?: Shot,
) {
  const f = s.fighters[i]!;
  const o = s.fighters[1 - i]!;
  const damage = Math.max(0, Math.min(o.hp - 1, Math.round(spec.damage * (spec.chip ?? 0))));
  o.hp -= damage;
  o.guard -= spec.guardDamage;
  o.vx = to.x * spec.push * 0.75;
  o.vz = to.z * spec.push * 0.75;
  o.hitstop = Math.ceil(spec.hitstop * 0.6);
  if (!shot) {
    f.contact = 'blocked';
    f.contactT = 0;
    breakStreak(f);
    gainMeter(f, spec.armored ? 0 : spec.damage * 0.3);
    f.vx = -to.x * 1.4;
    f.vz = -to.z * 1.4;
    if (f.y > 0) f.vy = Math.max(f.vy, 2);
    f.hitstop = o.hitstop;
  }
  const { serial } = shot ?? f;
  clearBuffer(o);
  if (o.guard <= 0) {
    o.guard = R.guardMax;
    endCombo(o);
    setAction(o, 'stagger', R.guardBreakFrames);
    events.push({ type: 'guardBreak', who: 1 - i, serial, at: c.at });
  } else {
    setAction(o, 'blockstun', spec.blockstun);
    events.push({ type: 'block', who: i, serial, move: c.move, damage, at: c.at });
  }
}

function hit(
  s: FightState,
  i: number,
  c: Contact,
  spec: MoveSpec,
  to: Way,
  events: FightEvent[],
  shot?: Shot,
) {
  const f = s.fighters[i]!;
  const o = s.fighters[1 - i]!;
  const armored =
    o.action === 'attack' && o.move !== null && MOVES[o.move].armored && o.t < o.startup;

  if (!isHelpless(o)) endCombo(o);
  o.comboHits++;
  const scale = Math.max(R.comboFloor, 1 - R.comboScale * (o.comboHits - 1));
  const stale = shot ? 0 : f.stale;
  const worn = R.staleDamage[stale] ?? 1;
  const damage = Math.max(
    1,
    Math.round(spec.damage * STATS[f.fighter].damage * scale * worn * (armored ? 0.6 : 1)),
  );
  o.hp = Math.max(0, o.hp - damage);
  o.comboDamage += damage;
  breakStreak(o);
  if (!shot) {
    f.contact = 'hit';
    f.contactT = 0;
    if (!hasBlast(f) && ++f.streak === R.blastHits) {
      events.push({ type: 'charged', who: i, serial: f.serial });
    }
  }
  // Finishers and blasts don't pay for the next one, and worn-out attacks charge less.
  if (!spec.armored && !shot) {
    gainMeter(f, (spec.damage * 0.95 + Math.min(5, o.comboHits - 1) * 1.6) * worn);
  }

  if (f.y > 0 && !shot) {
    // A diving strike bounces off what it hits.
    friction(f, 0.15);
    f.vy = Math.max(f.vy, 1.6);
  }

  const ko = o.hp <= 0;
  const hitstop = ko ? 16 : spec.hitstop;
  if (!shot) f.hitstop = hitstop;
  o.hitstop = hitstop + (ko ? 8 : 0);
  const combo = o.comboHits;
  events.push({
    type: 'hit',
    who: i,
    serial: (shot ?? f).serial,
    move: c.move,
    damage,
    combo,
    at: c.at,
    ko,
  });
  if (armored && !ko) return;

  o.hurt = spec.hurt;
  o.dirX = to.x;
  o.dirZ = to.z;
  o.facing = Math.atan2(-to.x, -to.z);
  clearBuffer(o);
  const push = spec.push * (o.y > 0 ? 0.6 : 1) * (ko ? 1.25 : 1);
  const last = combo >= R.comboMax;
  if (ko || last || spec.launch !== undefined || o.y > 0) {
    // Each hit of a juggle lifts a little less, so it has to end.
    const drop = Math.max(0.35, 1 - 0.12 * Math.max(0, combo - 2));
    setAction(o, 'launched');
    o.vy = Math.max(ko ? 3.6 : 0, (spec.launch ?? 3.2) * drop);
    o.y = Math.max(o.y, 0.001);
    if (last) o.invuln = 120;
  } else {
    const lost = (R.staleStun[stale] ?? 0) + (combo - 1);
    setAction(o, 'hitstun', Math.max(10, spec.hitstun - lost));
  }
  o.vx = to.x * push;
  o.vz = to.z * push;
}

// ---------------------------------------------------------------------------
// Blasts
// ---------------------------------------------------------------------------

/** The blast leaves fighter `i`'s hands, straight at where the other one is now. */
function letGo(s: FightState, i: number, events: FightEvent[]) {
  const f = s.fighters[i]!;
  const move = f.move!;
  const at = strikePoint(f, f.t);
  const speed = MOVES[move].shot!.speed;
  s.shots.push({
    owner: i as 0 | 1,
    serial: f.serial,
    move,
    ...at,
    vx: Math.sin(f.facing) * speed,
    vz: Math.cos(f.facing) * speed,
    t: 0,
    spent: false,
  });
  events.push({ type: 'shot', who: i, serial: f.serial, move, at });
}

function endShot(s: FightState, shot: Shot, clash: boolean, events: FightEvent[]) {
  s.shots = s.shots.filter((other) => other !== shot);
  const { owner, serial, move, x, y, z } = shot;
  events.push({ type: 'shotEnd', who: owner, serial, move, at: { x, y, z }, clash });
}

function moveShots(s: FightState, events: FightEvent[]) {
  for (const shot of s.shots) {
    const spec = MOVES[shot.move].shot!;
    const o = s.fighters[1 - shot.owner]!;
    shot.t++;
    const speed = Math.hypot(shot.vx, shot.vz);
    const ahead = (o.x - shot.x) * shot.vx + (o.z - shot.z) * shot.vz > 0;
    if (!shot.spent && ahead && speed > 0) {
      const now = Math.atan2(shot.vx, shot.vz);
      const want = Math.atan2(o.x - shot.x, o.z - shot.z);
      const most = spec.turn * DT;
      const a = now + Math.max(-most, Math.min(most, angleDiff(want, now)));
      shot.vx = Math.sin(a) * speed;
      shot.vz = Math.cos(a) * speed;
    }
    shot.x += shot.vx * DT;
    shot.z += shot.vz * DT;
    shot.y += (spec.height - shot.y) * 0.12;
  }
  for (const shot of s.shots.slice()) {
    if (Math.hypot(shot.x, shot.z) > R.arenaRadius + 0.4) endShot(s, shot, false, events);
  }
  // Two blasts that meet burst together.
  const [a, b] = s.shots;
  if (!a || !b || a.owner === b.owner) return;
  const reach = MOVES[a.move].shot!.radius + MOVES[b.move].shot!.radius + 0.1;
  if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 < reach * reach) {
    endShot(s, a, true, events);
    endShot(s, b, true, events);
  }
}

function resolveShots(s: FightState, events: FightEvent[]) {
  for (const shot of s.shots.slice()) {
    const o = s.fighters[1 - shot.owner]!;
    if (shot.spent || o.invuln > 0) continue;
    if (o.action === 'down' || o.action === 'ko' || o.action === 'win') continue;
    const at = { x: shot.x, y: shot.y, z: shot.z };
    if (touchesBody(o, at, MOVES[shot.move].shot!.radius)) landShot(s, shot, at, events);
  }
}

function landShot(s: FightState, shot: Shot, at: Point, events: FightEvent[]) {
  const i = shot.owner;
  const o = s.fighters[1 - i]!;
  const spec = MOVES[shot.move];
  const speed = Math.hypot(shot.vx, shot.vz) || 1;
  const to: Way = { x: shot.vx / speed, z: shot.vz / speed, dist: 0 };

  if (o.action === 'dodge' && o.t >= R.dodgeSafe[0] && o.t < R.dodgeSafe[1]) {
    shot.spent = true;
    gainMeter(o, R.evadeMeter);
    events.push({ type: 'evade', who: 1 - i, serial: shot.serial });
    return;
  }
  const guarding = (o.action === 'guard' || o.action === 'blockstun') && o.y === 0;
  const front = Math.abs(angleDiff(Math.atan2(-to.x, -to.z), o.facing)) <= R.guardArc;
  if (guarding && front && o.action === 'guard' && o.canParry && o.guardT <= R.parryWindow) {
    reflect(s, shot, at, events);
    return;
  }
  s.shots = s.shots.filter((other) => other !== shot);
  const c = { at, move: shot.move };
  if (guarding && front) block(s, i, c, spec, to, events, shot);
  else hit(s, i, c, spec, to, events, shot);
}

/** A guard raised just in time knocks the blast straight back at the one who threw it. */
function reflect(s: FightState, shot: Shot, at: Point, events: FightEvent[]) {
  const o = s.fighters[1 - shot.owner]!;
  const { serial, move } = shot;
  const way = wayTo(o, s.fighters[shot.owner]!);
  const speed = Math.hypot(shot.vx, shot.vz) * R.reflectSpeed;
  shot.owner = (1 - shot.owner) as 0 | 1;
  shot.serial = ++o.serial;
  shot.vx = way.x * speed;
  shot.vz = way.z * speed;
  shot.t = 0;
  gainMeter(o, R.parryMeter);
  o.hitstop = 5;
  setAction(o, 'move');
  o.guardAgo = 0;
  events.push({ type: 'parry', who: shot.owner, serial, move, at });
}

function gainMeter(f: FighterState, amount: number) {
  f.meter = Math.min(R.meterMax, f.meter + amount);
}

// ---------------------------------------------------------------------------
// Rounds
// ---------------------------------------------------------------------------

function updatePhase(s: FightState, events: FightEvent[]) {
  const [a, b] = s.fighters;
  if (s.phase === 'over') {
    // The last fall and the cheer still play out.
    celebrate(s);
    return;
  }
  if (s.phase === 'fighting' && (a.hp <= 0 || b.hp <= 0)) {
    endRound(s, a.hp > 0 ? 0 : b.hp > 0 ? 1 : null, 'ko', events);
    return;
  }
  if (s.phase === 'roundOver') celebrate(s);
  s.phaseLeft--;
  if (s.phaseLeft > 0) return;
  switch (s.phase) {
    case 'countdown':
      s.phase = 'fighting';
      s.phaseLeft = R.roundFrames;
      events.push({ type: 'roundStarted', round: s.round });
      return;
    case 'fighting':
      endRound(s, a.hp === b.hp ? null : a.hp > b.hp ? 0 : 1, 'time', events);
      return;
    case 'roundOver':
      s.round++;
      s.phase = 'countdown';
      s.phaseLeft = R.countdownFrames;
      placeFighters(s);
      events.push({ type: 'roundStarting', round: s.round });
      return;
  }
}

/** After a KO the standing fighter cheers, once they are free to. */
function celebrate(s: FightState) {
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i]!;
    const o = s.fighters[1 - i]!;
    if (f.hp > 0 && o.action === 'ko' && o.t > 20 && f.action === 'move') setAction(f, 'win');
  }
}

function endRound(
  s: FightState,
  winner: 0 | 1 | null,
  reason: RoundWinReason,
  events: FightEvent[],
) {
  if (winner !== null) s.fighters[winner].roundWins++;
  const playerId = winner === null ? null : s.fighters[winner].id;
  events.push({ type: 'roundWon', playerId, reason, round: s.round });
  for (const f of s.fighters) {
    clearBuffer(f);
    if (f.action === 'guard') setAction(f, 'move');
  }
  const champion = s.fighters.find((f) => f.roundWins >= R.roundsToWin);
  if (champion) {
    endMatch(s, champion.id, 'rounds', events);
  } else if (s.round >= R.maxRounds) {
    endMatch(s, decideAfterLastRound(s), 'rounds', events);
  } else {
    s.phase = 'roundOver';
    s.phaseLeft = R.roundOverFrames;
  }
}

/** More round wins, then more health, then a seeded coin flip. */
function decideAfterLastRound(s: FightState): PlayerId {
  const [a, b] = s.fighters;
  if (a.roundWins !== b.roundWins) return a.roundWins > b.roundWins ? a.id : b.id;
  if (a.hp !== b.hp) return a.hp > b.hp ? a.id : b.id;
  let r: number;
  [r, s.rng] = nextRandom(s.rng);
  return r < 0.5 ? a.id : b.id;
}

function endMatch(s: FightState, winnerId: PlayerId, reason: MatchWinReason, events: FightEvent[]) {
  s.phase = 'over';
  s.phaseLeft = 0;
  s.winner = winnerId;
  events.push({ type: 'matchWon', playerId: winnerId, reason });
}
