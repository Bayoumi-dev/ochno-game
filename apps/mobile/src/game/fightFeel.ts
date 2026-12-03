import { MOVES, type FightEvent, type FightState, type MoveId } from '@ochno/fight';

import type { HapticKind } from '@/feel/feedback';
import {
  playFightSound,
  stopFightSound,
  type FightSound,
  type FightSoundOptions,
} from '@/feel/fightSounds';
import { vibrate } from '@/feel/sound';

/**
 * Frames before a strike can land at which its whoosh starts: that's how long it lasts, so the
 * impact follows straight on from it.
 */
const SWING_LEAD = { punch: 4, kick: 6 } as const;
/** The win and lose stingers wait for the blow that ended it to ring out. */
const STINGER_MS = 700;
/** Seconds the gathering sounds last; they're stretched to fit the wind-up. */
const CHARGE_TIME = { chargeDudu: 0.48, chargeBubu: 0.42, finisher: 0.85 } as const;

type Blow = { rate: number; volume: number };

/** Every punch and kick is the fighter's own sound: quick ones higher, heavy ones deeper. */
const BLOW: Record<MoveId, Blow> = {
  jab: { rate: 1.12, volume: 0.75 },
  cross: { rate: 1.04, volume: 0.85 },
  hook: { rate: 0.98, volume: 0.9 },
  uppercut: { rate: 0.9, volume: 1 },
  dashPunch: { rate: 0.92, volume: 1 },
  airPunch: { rate: 1, volume: 0.9 },
  frontKick: { rate: 1.06, volume: 0.85 },
  sweep: { rate: 1.12, volume: 0.8 },
  slideKick: { rate: 1.08, volume: 0.85 },
  airKick: { rate: 1.02, volume: 0.9 },
  roundhouse: { rate: 0.94, volume: 1 },
  spinKick: { rate: 0.88, volume: 1 },
  finisherDudu: { rate: 0.82, volume: 1 },
  finisherBubu: { rate: 0.82, volume: 1 },
  blastDudu: { rate: 1, volume: 1 },
  blastBubu: { rate: 1, volume: 1 },
};

const VOICES = {
  dudu: {
    punch: 'duduPunch',
    punchSwing: 'duduPunchSwing',
    kick: 'duduKick',
    kickSwing: 'duduKickSwing',
    hurt: 'duduHurt',
    guard: 'duduGuard',
    dodge: 'duduDodge',
    jump: 'duduJump',
    win: 'duduWin',
    lose: 'duduLose',
  },
  bubu: {
    punch: 'bubuPunch',
    punchSwing: 'bubuPunchSwing',
    kick: 'bubuKick',
    kickSwing: 'bubuKickSwing',
    hurt: 'bubuHurt',
    guard: 'bubuGuard',
    dodge: 'bubuDodge',
    jump: 'bubuJump',
    win: 'bubuWin',
    lose: 'bubuLose',
  },
} as const;

const isFoot = (move: MoveId) => MOVES[move].limb === 'footL' || MOVES[move].limb === 'footR';

/**
 * The sounds and buzzes of a fight. Everything hangs on the rules' own moments: a blow sounds
 * on the frame it touches, a swing peaks as the limb flies, a gathering blast stops dead if
 * it's interrupted.
 */
export class FightFeel {
  private swings: [number, number] = [-1, -1];
  private voices: [number, number] = [0, 0];
  private stinger: ReturnType<typeof setTimeout> | null = null;
  private charges: [Charge | null, Charge | null] = [null, null];

  reset() {
    this.swings = [-1, -1];
    if (this.stinger) clearTimeout(this.stinger);
    this.stinger = null;
    this.charges.forEach((c) => c && stopFightSound(c.stream));
    this.charges = [null, null];
  }

  /** Once per frame, for what isn't an event: swings, and gathering that was cut off. */
  frame(s: FightState, me: number) {
    s.fighters.forEach((f, i) => {
      const who = i as 0 | 1;
      const charge = this.charges[who];
      if (charge && (f.action !== 'attack' || f.serial !== charge.serial)) {
        stopFightSound(charge.stream);
        this.charges[who] = null;
      }
      if (f.action !== 'attack' || !f.move || this.swings[who] === f.serial) return;
      const kind = isFoot(f.move) ? 'kick' : 'punch';
      if (f.t < f.startup - SWING_LEAD[kind] || f.hitstop > 0) return;
      this.swings[who] = f.serial;
      const spec = MOVES[f.move];
      if (spec.shot) return;
      if (spec.armored) this.play('swingBig', i, me, { volume: 0.85 });
      this.play(VOICES[f.fighter][kind === 'kick' ? 'kickSwing' : 'punchSwing'], i, me, {
        volume: 0.9,
        vary: 0.04,
      });
    });
  }

  step(i: number, me: number, speed: number) {
    playFightSound('step', {
      pan: panOf(i, me),
      volume: Math.min(0.7, speed * 0.1),
      vary: 0.12,
      priority: 0,
    });
  }

  event(e: FightEvent, s: FightState, me: 0 | 1) {
    const buzz = (kind: HapticKind) => vibrate(kind);
    switch (e.type) {
      case 'attack': {
        const spec = MOVES[e.move];
        const f = s.fighters[e.who]!;
        if (!spec.armored && !spec.shot) return;
        const sound = spec.armored
          ? 'finisher'
          : f.fighter === 'dudu'
            ? 'chargeDudu'
            : 'chargeBubu';
        const stream = this.play(sound, e.who, me, {
          rate: (CHARGE_TIME[sound] * 60) / (f.startup + 1),
          vary: 0,
          priority: 3,
        });
        this.charges[e.who as 0 | 1] = { stream, serial: e.serial };
        if (e.who === me) buzz('light');
        return;
      }
      case 'hit':
        this.hit(e, s, me);
        return;
      case 'block': {
        const spec = MOVES[e.move];
        const victim = 1 - e.who;
        const heavy = spec.guardDamage >= 20;
        if (spec.shot) this.play('blastBlock', victim, me, { priority: 3 });
        this.play(VOICES[s.fighters[victim]!.fighter].guard, victim, me, {
          rate: heavy ? 0.85 : 1,
          vary: 0.08,
        });
        buzz(heavy ? 'medium' : 'light');
        return;
      }
      case 'parry':
        this.play(MOVES[e.move].shot ? 'reflect' : 'parry', e.who, me, { priority: 3 });
        buzz('medium');
        return;
      case 'guardBreak':
        this.play('guardBreak', e.who, me, { priority: 3 });
        this.hurt(e.who as 0 | 1, s, me, 0.9, 0.9);
        buzz('heavy');
        return;
      case 'evade':
        this.play(VOICES[s.fighters[e.who]!.fighter].dodge, e.who, me, { rate: 1.25 });
        if (e.who === me) buzz('light');
        return;
      case 'dodge':
        this.play(VOICES[s.fighters[e.who]!.fighter].dodge, e.who, me, { volume: 0.6 });
        return;
      case 'jump':
        this.play(VOICES[s.fighters[e.who]!.fighter].jump, e.who, me, { volume: 0.45 });
        return;
      case 'land':
        if (e.hard) {
          this.play('thud', e.who, me, { vary: 0.08 });
          if (e.who === me) buzz('medium');
        } else {
          this.play('land', e.who, me, { volume: 0.8, vary: 0.08 });
        }
        return;
      case 'boost':
        this.play('boost', e.who, me, { priority: 2 });
        if (e.who === me) buzz('medium');
        return;
      case 'charged':
        this.play('ready', e.who, me, { volume: e.who === me ? 1 : 0.55, vary: 0, priority: 3 });
        if (e.who === me) buzz('success');
        return;
      case 'shot': {
        const charge = this.charges[e.who as 0 | 1];
        if (charge) stopFightSound(charge.stream);
        this.charges[e.who as 0 | 1] = null;
        this.play(e.move === 'blastDudu' ? 'blastDudu' : 'blastBubu', e.who, me, { priority: 4 });
        buzz(e.who === me ? 'heavy' : 'light');
        return;
      }
      case 'shotEnd':
        if (!e.clash) this.play('fizzle', e.who, me, { volume: 0.8 });
        else if (e.who === 0) this.play('clash', e.who, me, { pan: 0, priority: 4 });
        if (e.clash) buzz('heavy');
        return;
      case 'roundStarted':
        playFightSound('bell', { vary: 0, priority: 3 });
        buzz('light');
        return;
      case 'roundWon':
        playFightSound('bell', { vary: 0, volume: 0.8, priority: 3 });
        if (e.playerId === s.fighters[me].id) buzz('success');
        if (e.playerId) this.cheer(e.playerId === s.fighters[me].id, s, me);
        return;
      case 'matchWon':
        // The last round already said who won, unless someone left.
        if (e.reason === 'forfeit') this.cheer(e.playerId === s.fighters[me].id, s, me);
        return;
      default:
        return;
    }
  }

  /** Your own fighter's win or lose stinger. */
  private cheer(won: boolean, s: FightState, me: 0 | 1) {
    const voice = VOICES[s.fighters[me].fighter];
    if (this.stinger) clearTimeout(this.stinger);
    this.stinger = setTimeout(() => {
      playFightSound(won ? voice.win : voice.lose, { volume: 0.8, vary: 0, priority: 5 });
    }, STINGER_MS);
  }

  /** The attacker's blow, and the victim's reaction to it. */
  private hit(e: Extract<FightEvent, { type: 'hit' }>, s: FightState, me: 0 | 1) {
    const spec = MOVES[e.move];
    const victim = (1 - e.who) as 0 | 1;
    const blow = BLOW[e.move];
    const own = VOICES[s.fighters[e.who]!.fighter];
    const at = { vary: 0.07, priority: 4, rate: blow.rate, volume: blow.volume };
    if (spec.shot) {
      this.play(e.move === 'blastDudu' ? 'burstDudu' : 'burstBubu', victim, me, at);
    } else {
      this.play(isFoot(e.move) ? own.kick : own.punch, victim, me, at);
      if (spec.armored) this.play('finisherHit', victim, me, { priority: 4 });
    }
    if (e.ko) this.play('ko', victim, me, { pan: 0, vary: 0, priority: 5 });
    const bad = e.damage >= 9 || spec.launch !== undefined;
    // Light hits: a shorter, higher cry. Later ones in a combo: a little quieter.
    this.hurt(victim, s, me, bad ? 0.72 : 0.55, e.ko ? 0.8 : bad ? 0.94 : 1.1, e.combo);
    const heavy = spec.hitstop >= 9;
    vibrate(victim === me || heavy ? 'heavy' : 'medium');
  }

  /** The cry of a fighter who was hit; a new one cuts off the last. */
  private hurt(who: 0 | 1, s: FightState, me: number, volume: number, rate: number, combo = 1) {
    stopFightSound(this.voices[who]);
    this.voices[who] = this.play(VOICES[s.fighters[who].fighter].hurt, who, me, {
      volume: volume * Math.max(0.7, 1.05 - combo * 0.05),
      rate,
      vary: 0.07,
      priority: 4,
    });
  }

  private play(sound: FightSound, who: number, me: number, options: FightSoundOptions = {}) {
    return playFightSound(sound, { pan: panOf(who, me), priority: 2, ...options });
  }
}

type Charge = { stream: number; serial: number };

/** You are on the left of the screen. */
const panOf = (who: number, me: number) => (who === me ? -0.3 : 0.3);
