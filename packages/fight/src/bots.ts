import { createRandom } from '@ochno/engine';

import { hasBlast, isHelpless, staleness } from './game';
import { MOVES, movePhase } from './moves';
import {
  FIGHT_RULES as R,
  NO_INPUT,
  type Button,
  type FighterInput,
  type FighterState,
  type FightState,
  type MoveId,
} from './state';

export type FightBotLevel = 'easy' | 'normal' | 'hard';

type Profile = {
  /** How many frames late the bot sees what the other fighter does. */
  reaction: number;
  /** Chances of answering an attack it sees coming. */
  parry: number;
  block: number;
  dodge: number;
  /** Chance to get out of a finisher's way. */
  dodgeFinisher: number;
  /** Chance to go on with a chain after a hit lands. */
  chain: number;
  /** Chance to go for an opening (a miss, a stagger). */
  punish: number;
  /** Chance to see that the same attacks keep coming, and be ready for them. */
  read: number;
  /** Chance to guard up close without seeing anything yet. */
  caution: number;
  /** Chance to see a blast coming in time. */
  readBlast: number;
  /** Chance per frame to throw one when there is room. */
  blast: number;
  /** Chance per frame to attack when in range and nothing else is going on. */
  attack: number;
};

const PROFILES: Record<FightBotLevel, Profile> = {
  easy: {
    reaction: 24,
    parry: 0.0,
    block: 0.22,
    dodge: 0.08,
    dodgeFinisher: 0.35,
    chain: 0.45,
    punish: 0.3,
    read: 0.2,
    caution: 0.06,
    readBlast: 0.4,
    blast: 0.01,
    attack: 0.022,
  },
  normal: {
    reaction: 17,
    parry: 0.06,
    block: 0.4,
    dodge: 0.15,
    dodgeFinisher: 0.65,
    chain: 0.7,
    punish: 0.65,
    read: 0.78,
    caution: 0.16,
    readBlast: 0.72,
    blast: 0.025,
    attack: 0.05,
  },
  hard: {
    reaction: 11,
    parry: 0.24,
    block: 0.42,
    dodge: 0.2,
    dodgeFinisher: 0.92,
    chain: 0.95,
    punish: 0.95,
    read: 0.9,
    caution: 0.2,
    readBlast: 0.93,
    blast: 0.05,
    attack: 0.075,
  },
};

type Seen = Pick<
  FighterState,
  'action' | 'move' | 't' | 'startup' | 'active' | 'recover' | 'dur' | 'contact' | 'serial'
>;
type Answer = 'parry' | 'block' | 'dodge' | 'none';
type Plan = 'close' | 'circleLeft' | 'circleRight' | 'back' | 'wait' | 'guard';

/**
 * A computer fighter. It plays through the same buttons as a person and sees the other
 * fighter a few frames late, so it can be feinted, out-spaced and punished.
 */
export class FightBot {
  private readonly random: () => number;
  private readonly p: Profile;
  private seen: Seen[] = [];
  private answerTo = -1;
  private answer: Answer = 'none';
  private dodged = -1;
  private shotSeen = '';
  private shotDodged = '';
  private shotAnswer: Answer | 'jump' = 'none';
  private chainFor = -1;
  private chainPress: Button | null = null;
  private punishFor = '';
  private punishing = false;
  private plan: Plan = 'close';
  private planLeft = 0;
  private side = 1;
  private lastPress = 0;

  constructor(level: FightBotLevel, seed: number) {
    this.random = createRandom(seed);
    this.p = PROFILES[level];
  }

  /** This frame's input for fighter `i`. Call it once per frame. */
  input(s: FightState, i: number): FighterInput {
    const me = s.fighters[i]!;
    const them = s.fighters[1 - i]!;
    if (s.phase !== 'fighting') {
      this.seen = [];
      return NO_INPUT;
    }
    this.lastPress++;
    this.seen.push({
      action: them.action,
      move: them.move,
      t: them.t,
      startup: them.startup,
      active: them.active,
      recover: them.recover,
      dur: them.dur,
      contact: them.contact,
      serial: them.serial,
    });
    if (this.seen.length > this.p.reaction + 1) this.seen.shift();
    const late = this.seen[0]!;

    const dx = them.x - me.x;
    const dz = them.z - me.z;
    const dist = Math.hypot(dx, dz) || 1;
    const dir = { x: dx / dist, z: dz / dist };

    if (me.action === 'attack') return this.duringAttack(me, dir);
    if (me.action === 'jump') return this.inAir(me, them, dist, dir);
    if (isHelpless(me)) {
      // Guard up as soon as it's possible again.
      return { ...NO_INPUT, guard: this.random() < 0.9 && me.action === 'blockstun' };
    }

    const cover = this.againstShot(s, i, me, dir);
    if (cover) return cover;
    const defence = this.defend(me, them, late, dist, dir);
    if (defence) return defence;
    // Behind a guard, stay there while the other one is still swinging.
    if ((me.action === 'guard' || me.action === 'blockstun') && dist < 1.9) {
      const swinging = them.action === 'attack' && movePhase(them, them.t) < 1.9;
      if (swinging && them.contact !== 'evaded' && this.random() < 0.96) {
        return { ...NO_INPUT, guard: true };
      }
    }
    const opening = this.takeOpening(me, them, late, dist, dir);
    if (opening) return opening;
    return this.neutral(me, them, dist, dir);
  }

  // Chains and cancels while attacking.
  private duringAttack(me: FighterState, dir: Dir): FighterInput {
    if (me.contact === 'none' || !me.move) return toward(dir, 0);
    if (this.chainFor !== me.serial) {
      this.chainFor = me.serial;
      this.chainPress = null;
      const spec = MOVES[me.move];
      const keep = me.contact === 'hit' ? this.p.chain : this.p.chain * 0.45;
      if (this.random() < keep) {
        if (me.contact === 'hit' && spec.jumpCancel && this.random() < 0.7) {
          this.chainPress = 'jump';
        } else if (spec.next) {
          const options = (['punch', 'kick'] as const).filter((b) => spec.next![b]);
          this.chainPress = options[Math.floor(this.random() * options.length)] ?? null;
        }
      }
    }
    if (this.chainPress && me.contactT >= 2) {
      const press = this.chainPress;
      this.chainPress = null;
      return { ...toward(dir, press === 'jump' ? 1 : 0), press };
    }
    return toward(dir, 0);
  }

  private inAir(me: FighterState, them: FighterState, dist: number, dir: Dir): FighterInput {
    const close = dist < 1.5 && Math.abs(them.y - me.y) < 1.2;
    const strike = !me.airAttacked && (close ? me.t > 8 : dist < 2.4 && me.vy < 0);
    if (strike && this.random() < 0.3) {
      return { ...toward(dir, 1), press: close ? 'punch' : 'kick' };
    }
    return toward(dir, 1);
  }

  private defend(
    me: FighterState,
    them: FighterState,
    late: Seen,
    dist: number,
    dir: Dir,
  ): FighterInput | null {
    if (late.action !== 'attack' || !late.move || late.serial !== them.serial) return null;
    if (them.action !== 'attack' || them.contact !== 'none') return null;
    const spec = MOVES[late.move];
    const reach = 1.75 + (spec.lunge?.distance ?? 0) + (spec.air ? 1 : 0);
    if (dist > reach) return null;
    const left = them.startup - them.t;
    if (left + them.active < 0) return null;

    if (this.answerTo !== them.serial) {
      this.answerTo = them.serial;
      this.answer = this.chooseAnswer(them, spec.armored === true);
    }
    switch (this.answer) {
      case 'dodge':
        if (left > 7 || this.dodged === them.serial || me.dodgeWait > 0) break;
        this.dodged = them.serial;
        this.side = this.random() < 0.5 ? 1 : -1;
        // Around it, not away: that's where the opening is.
        return {
          mx: -dir.z * this.side * 0.9 + dir.x * 0.3,
          mz: dir.x * this.side * 0.9 + dir.z * 0.3,
          guard: false,
          press: 'dodge',
        };
      case 'parry':
        if (left <= 4) return { ...NO_INPUT, guard: true };
        break;
      case 'block':
        return { ...NO_INPUT, guard: true };
      case 'none':
        return null;
    }
    return toward(dir, 0);
  }

  /** A blast is on its way: step around it, jump it, guard, or knock it back. */
  private againstShot(s: FightState, i: number, me: FighterState, dir: Dir): FighterInput | null {
    const shot = s.shots.find((x) => x.owner !== i && !x.spent);
    if (!shot) return null;
    const speed = Math.hypot(shot.vx, shot.vz) || 1;
    const dx = me.x - shot.x;
    const dz = me.z - shot.z;
    const ahead = (dx * shot.vx + dz * shot.vz) / speed;
    const aside = Math.abs(dx * shot.vz - dz * shot.vx) / speed;
    if (ahead < 0 || aside > 1) return null;
    /** Frames until it arrives. */
    const left = ((ahead - 0.6) / speed) * 60;
    const key = `${shot.owner}:${shot.serial}`;
    if (this.shotSeen !== key) {
      if (shot.t < this.p.reaction * 0.5 && left > 14) return null;
      this.shotSeen = key;
      const k = this.random();
      if (this.random() > this.p.readBlast) this.shotAnswer = 'none';
      else if (k < this.p.parry) this.shotAnswer = 'parry';
      else this.shotAnswer = k < 0.5 ? 'dodge' : k < 0.64 ? 'jump' : 'block';
      this.side = this.random() < 0.5 ? 1 : -1;
    }
    switch (this.shotAnswer) {
      case 'dodge':
        if (left > 6 || this.shotDodged === key || me.dodgeWait > 0) return null;
        this.shotDodged = key;
        return {
          mx: -dir.z * this.side * 0.9,
          mz: dir.x * this.side * 0.9,
          guard: false,
          press: 'dodge',
        };
      case 'jump':
        return left < 16 && left > 8 ? { ...NO_INPUT, press: 'jump' } : null;
      case 'parry':
        return left <= 4 ? { ...NO_INPUT, guard: true } : left < 30 ? NO_INPUT : null;
      case 'block':
        return left < 24 ? { ...NO_INPUT, guard: true } : null;
      case 'none':
        return null;
    }
  }

  private chooseAnswer(them: FighterState, finisher: boolean): Answer {
    const r = this.random();
    if (finisher) return r < this.p.dodgeFinisher ? 'dodge' : 'block';
    // An attack it keeps seeing is easier to read.
    const read = them.stale >= 2 ? 1.5 : 1;
    const parry = this.p.parry * read * (them.stale >= 2 ? 1.6 : 1);
    if (r < parry) return 'parry';
    if (r < parry + this.p.dodge * read) return 'dodge';
    if (r < parry + (this.p.dodge + this.p.block) * read) return 'block';
    return 'none';
  }

  private takeOpening(
    me: FighterState,
    them: FighterState,
    late: Seen,
    dist: number,
    dir: Dir,
  ): FighterInput | null {
    const staggered = them.action === 'stagger' && them.dur - them.t > 12;
    const p = late.action === 'attack' ? movePhase(late, late.t) : 0;
    const missed =
      them.action === 'attack' &&
      late.serial === them.serial &&
      p >= 1.6 &&
      them.contact !== 'hit' &&
      them.dur - them.t > 12;
    if (!staggered && !missed) return null;
    const key = `${them.action}${them.serial}`;
    if (this.punishFor !== key) {
      this.punishFor = key;
      this.punishing = this.random() < this.p.punish;
    }
    if (!this.punishing) return null;
    const left = them.dur - them.t;
    if (dist > 1.9) return toward(dir, 1);
    if (dist > 1.4) {
      return left > 16 && this.random() < 0.5 ? this.press('frontKick', dir) : toward(dir, 1);
    }
    const slow = left > 18;
    const r = this.random();
    return this.press(slow ? (r < 0.4 ? 'uppercut' : r < 0.7 ? 'roundhouse' : 'hook') : 'jab', dir);
  }

  private neutral(me: FighterState, them: FighterState, dist: number, dir: Dir): FighterInput {
    // A fighter on the ground or getting up can't be hit: wait a step away.
    const waiting = them.action === 'down' || them.action === 'getup' || them.invuln > 0;
    if (me.meter >= R.finisherCost && !waiting && dist > 1.2 && dist < 3 && this.random() < 0.02) {
      return { ...toward(dir, 0), press: 'finisher' };
    }
    const airborne = them.action === 'launched' && dist > 1.4;
    if (hasBlast(me) && dist < 8 && (airborne || (!waiting && dist > 2.4))) {
      const open = isHelpless(them) || them.action === 'jump' || them.action === 'land';
      if (this.random() < this.p.blast * (open ? 2.5 : 1)) {
        return { ...toward(dir, 0), press: 'blast' };
      }
    }
    if (
      me.meter >= R.boostCost &&
      me.meter < 80 &&
      me.boost === 0 &&
      dist > 2 &&
      this.random() < 0.006
    ) {
      return { ...NO_INPUT, press: 'boost' };
    }
    if (this.plan === 'guard' && this.planLeft > 0) {
      this.planLeft--;
      if (dist < 2.1) return { ...NO_INPUT, guard: true };
    }
    if (!waiting && this.lastPress > 8) {
      if (dist < 1.5 && this.random() < this.p.attack) return this.press(this.pickClose(), dir);
      if (dist < 1.75 && this.random() < this.p.attack) {
        return this.press(this.random() < 0.65 ? 'frontKick' : 'roundhouse', dir);
      }
      if (me.running && dist < 2.5 && dist > 1.7 && this.random() < 0.1) {
        this.lastPress = 0;
        return { ...toward(dir, 1), press: this.random() < 0.55 ? 'punch' : 'kick' };
      }
      if (dist > 1.8 && dist < 3 && !me.running && this.random() < 0.004) {
        return { ...toward(dir, 1), press: 'jump' };
      }
    }

    if (--this.planLeft <= 0) this.newPlan(me, them, dist, waiting);
    switch (this.plan) {
      case 'close':
        return toward(dir, dist > 2.6 ? 1 : dist > 1.35 ? 0.8 : 0);
      case 'back':
        return toward(dir, -0.8);
      case 'circleLeft':
      case 'circleRight': {
        const k = this.plan === 'circleLeft' ? 1 : -1;
        const inward = dist > 2 ? 0.4 : dist < 1.4 ? -0.3 : 0;
        return {
          mx: -dir.z * k * 0.75 + dir.x * inward,
          mz: dir.x * k * 0.75 + dir.z * inward,
          guard: false,
          press: null,
        };
      }
      case 'guard':
      case 'wait':
        return NO_INPUT;
    }
  }

  private newPlan(me: FighterState, them: FighterState, dist: number, waiting: boolean) {
    const r = this.random();
    this.planLeft = 14 + Math.floor(this.random() * 22);
    if (dist < 1.85 && !waiting && !isHelpless(them)) {
      // The same attack over and over: expect it, and meet it with a guard or a step out.
      const worn = them.recent.some((m) => staleness(them, m) >= 3);
      if (worn ? this.random() < this.p.read : this.random() < this.p.caution) {
        this.plan = this.random() < 0.8 || me.running ? 'guard' : 'back';
        this.planLeft = worn ? 34 : 18;
        return;
      }
    }
    if (dist > 3) this.plan = 'close';
    else if (waiting) this.plan = r < 0.5 ? 'back' : r < 0.75 ? 'circleLeft' : 'circleRight';
    else if (r < 0.55) this.plan = 'close';
    else if (r < 0.7) this.plan = 'circleLeft';
    else if (r < 0.85) this.plan = 'circleRight';
    else if (r < 0.94) this.plan = 'back';
    else this.plan = 'wait';
  }

  private pickClose(): MoveId {
    const r = this.random();
    if (r < 0.34) return 'jab';
    if (r < 0.54) return 'frontKick';
    if (r < 0.7) return 'hook';
    if (r < 0.82) return 'sweep';
    if (r < 0.92) return 'roundhouse';
    return 'uppercut';
  }

  /** The stick and button that give `move`. */
  private press(move: MoveId, dir: Dir): FighterInput {
    this.lastPress = 0;
    const side = this.random() < 0.5 ? 1 : -1;
    switch (move) {
      case 'hook':
      case 'roundhouse':
        return {
          mx: -dir.z * side * 0.8,
          mz: dir.x * side * 0.8,
          guard: false,
          press: move === 'hook' ? 'punch' : 'kick',
        };
      case 'uppercut':
      case 'sweep':
        return { ...toward(dir, -0.8), press: move === 'uppercut' ? 'punch' : 'kick' };
      default:
        return { ...NO_INPUT, press: move === 'frontKick' ? 'kick' : 'punch' };
    }
  }
}

type Dir = { x: number; z: number };

function toward(dir: Dir, speed: number): FighterInput {
  return { mx: dir.x * speed, mz: dir.z * speed, guard: false, press: null };
}
