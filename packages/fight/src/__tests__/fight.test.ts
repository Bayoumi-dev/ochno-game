import { describe, expect, it } from 'vitest';

import {
  createFight,
  distanceBetween,
  FIGHT_RULES as R,
  forfeitFight,
  Masher,
  MOVE_IDS,
  MOVES,
  movePhase,
  NO_INPUT,
  packFight,
  packInput,
  simulateFight,
  stepFight,
  strikePath,
  strikePoint,
  touchesBody,
  unpackFight,
  unpackInput,
  type Button,
  type Fighter,
  type FighterInput,
  type FightEvent,
  type FightSimulationOptions,
  type FightState,
  type MoveId,
} from '../index';

/** Drives a match frame by frame. Fighter 0 starts left, facing +x. */
class Bout {
  state: FightState;
  events: FightEvent[] = [];

  constructor(fighters: [Fighter, Fighter] = ['bubu', 'bubu'], gap = 1.2) {
    this.state = createFight({
      players: [
        { id: 'a', name: 'A', fighter: fighters[0] },
        { id: 'b', name: 'B', fighter: fighters[1] },
      ],
      seed: 1,
    }).state;
    while (this.state.phase !== 'fighting') this.run(1);
    this.place(gap);
    this.events = [];
  }

  get a() {
    return this.state.fighters[0];
  }
  get b() {
    return this.state.fighters[1];
  }

  place(gap: number) {
    this.a.x = -gap / 2;
    this.b.x = gap / 2;
  }

  /** A press lasts one frame; the stick and guard are held. */
  run(frames: number, a: Partial<FighterInput> = {}, b: Partial<FighterInput> = {}) {
    for (let i = 0; i < frames; i++) {
      const frame = (p: Partial<FighterInput>) => ({
        ...NO_INPUT,
        ...p,
        press: i === 0 ? (p.press ?? null) : null,
      });
      const r = stepFight(this.state, [frame(a), frame(b)]);
      this.state = r.state;
      this.events.push(...r.events);
    }
    return this;
  }

  of<T extends FightEvent['type']>(type: T) {
    return this.events.filter((e): e is Extract<FightEvent, { type: T }> => e.type === type);
  }
}

const press = (p: Button): Partial<FighterInput> => ({ press: p });

/** Fighter 0's stick and button for each ground attack (the opponent is at +x). */
const HOW: Partial<Record<MoveId, Partial<FighterInput>>> = {
  jab: press('punch'),
  hook: { press: 'punch', mz: 0.8 },
  uppercut: { press: 'punch', mx: -0.8 },
  frontKick: press('kick'),
  roundhouse: { press: 'kick', mz: 0.8 },
  sweep: { press: 'kick', mx: -0.8 },
};
const GROUND = Object.keys(HOW) as MoveId[];

describe('strikes', () => {
  it.each(GROUND)('%s lands only when the fist or foot reaches the body', (move) => {
    const bout = new Bout();
    bout.run(1, HOW[move]);
    expect(bout.a.move).toBe(move);
    let frames = 0;
    while (bout.of('hit').length === 0 && frames++ < 60) bout.run(1);
    const [hit] = bout.of('hit');
    expect(hit).toMatchObject({ who: 0, move });
    expect(bout.a.t).toBeGreaterThanOrEqual(bout.a.startup);
    expect(bout.a.t).toBeLessThan(bout.a.startup + bout.a.active);
    // The contact is on the strike's own path, and on the target's body.
    const at = hit!.at;
    const now = strikePoint(bout.a, bout.a.t);
    expect(Math.hypot(at.x - now.x, at.y - now.y, at.z - now.z)).toBeLessThan(0.45);
    expect(touchesBody(bout.b, at, MOVES[move].radius + 0.02)).toBe(true);
  });

  it.each(GROUND)('%s misses out of reach', (move) => {
    const bout = new Bout(undefined, 2.4);
    bout.run(80, press(HOW[move]!.press!));
    expect(bout.of('hit')).toEqual([]);
    expect(bout.of('whiff')).toHaveLength(1);
  });

  it('gives every move a path that starts and ends at rest and really reaches out', () => {
    for (const id of MOVE_IDS) {
      const { path, startup, radius } = MOVES[id];
      expect(path[0]!.p).toBe(0);
      expect(path.at(-1)!.p).toBe(3);
      expect(path.every((k, i) => i === 0 || k.p > path[i - 1]!.p)).toBe(true);
      const reach = Math.max(...[1, 1.2, 1.4, 1.6, 1.8, 2].map((p) => strikePath(id, p).f));
      expect(reach + radius).toBeGreaterThan(0.85);
      // Long enough to see coming.
      expect(startup).toBeGreaterThanOrEqual(8);
      expect(movePhase({ startup, active: 4, recover: 10 }, startup)).toBe(1);
    }
  });

  it('kicks reach further than jabs, and jabs come out faster', () => {
    const kick = new Bout(undefined, 1.62).run(30, press('kick'));
    const jab = new Bout(undefined, 1.75).run(30, press('punch'));
    expect(kick.of('hit')).toHaveLength(1);
    expect(jab.of('hit')).toHaveLength(0);
    expect(MOVES.jab.startup).toBeLessThan(MOVES.frontKick.startup);
  });

  it('freezes both fighters for a moment at the contact', () => {
    const bout = new Bout().run(1, press('punch'));
    while (bout.of('hit').length === 0) bout.run(1);
    const before = { a: bout.a.t, b: bout.b.t };
    bout.run(MOVES.jab.hitstop);
    expect({ a: bout.a.t, b: bout.b.t }).toEqual(before);
    bout.run(1);
    expect(bout.a.t).toBe(before.a + 1);
    expect(bout.b.action).toBe('hitstun');
  });
});

describe('skill', () => {
  it('chains hits into a combo, each worth less, and charges the meter', () => {
    const bout = new Bout();
    bout.run(1, press('punch'));
    for (let i = 0; i < 90; i++) bout.run(1, bout.a.contact === 'hit' ? press('punch') : {});
    const hits = bout.of('hit').slice(0, 3);
    expect(hits.map((h) => h.move)).toEqual(['jab', 'cross', 'uppercut']);
    expect(hits.map((h) => h.combo)).toEqual([1, 2, 3]);
    expect(hits[2]!.damage).toBeLessThan(MOVES.uppercut.damage);
    expect(bout.a.meter).toBeGreaterThan(20);
  });

  it('a missed attack cannot be chained and is open to a counter', () => {
    const bout = new Bout(undefined, 2.0);
    bout.run(1, press('kick'));
    bout.run(16, press('kick'));
    // B steps in while A is still recovering, and hits.
    bout.run(8, {}, { mx: -1 });
    expect(bout.of('attack').filter((e) => e.who === 0)).toHaveLength(1);
    bout.run(12, {}, press('punch'));
    expect(bout.of('hit')[0]).toMatchObject({ who: 1 });
    expect(bout.of('whiff')).toHaveLength(1);
  });

  it('a dodge slips through a strike, earns meter and leaves time to punish', () => {
    const bout = new Bout();
    bout.run(1, press('kick'));
    bout.run(MOVES.frontKick.startup - 6);
    bout.run(26, {}, { press: 'dodge', mx: -0.4 });
    expect(bout.of('evade')).toHaveLength(1);
    expect(bout.of('hit')).toEqual([]);
    expect(bout.b.meter).toBe(R.evadeMeter);
  });

  it('walking sideways out of line makes a straight kick miss', () => {
    const bout = new Bout(undefined, 1.3);
    bout.run(1, press('kick'), { mz: 1 });
    bout.run(40, {}, { mz: 1 });
    expect(bout.of('hit')).toEqual([]);
  });

  it('a jump clears a sweep', () => {
    const bout = new Bout(undefined, 1.15);
    bout.run(4, {}, press('jump'));
    bout.run(40, HOW.sweep);
    expect(bout.of('attack')[0]).toMatchObject({ move: 'sweep' });
    expect(bout.of('hit')).toEqual([]);
  });

  it('holding guard blocks; heavy kicks drain it; breaking it staggers', () => {
    const bout = new Bout();
    bout.run(30, {}, { guard: true });
    for (let i = 0; i < 8 && bout.of('guardBreak').length === 0; i++) {
      bout.place(1.2);
      bout.a.z = bout.b.z = 0;
      bout.run(1, HOW.roundhouse, { guard: true });
      bout.run(56, {}, { guard: true });
    }
    expect(bout.of('block').length).toBeGreaterThanOrEqual(2);
    expect(bout.of('guardBreak')).toHaveLength(1);
    expect(bout.of('hit')).toEqual([]);
  });

  it('a guard does not cover the back', () => {
    const bout = new Bout();
    bout.run(20, {}, { guard: true });
    bout.run(MOVES.jab.startup - 1, press('punch'), { guard: true });
    bout.b.facing = Math.PI / 2;
    bout.run(6, {}, { guard: true });
    expect(bout.of('hit')).toHaveLength(1);
  });

  it('raising the guard just in time parries and staggers the attacker', () => {
    const bout = new Bout();
    bout.run(1, press('kick'));
    bout.run(MOVES.frontKick.startup - 4);
    bout.run(8, {}, { guard: true });
    expect(bout.of('parry')).toHaveLength(1);
    expect(bout.a.action).toBe('stagger');
    bout.run(30, {}, press('punch'));
    expect(bout.of('hit')[0]).toMatchObject({ who: 1 });
  });

  it('tapping guard over and over does not parry', () => {
    const bout = new Bout();
    for (let i = 0; i < 40; i++) bout.run(1, {}, { guard: i % 4 < 2 });
    bout.run(1, press('punch'));
    for (let i = 0; i < 30; i++) bout.run(1, {}, { guard: i % 4 < 2 });
    expect(bout.of('parry')).toEqual([]);
  });

  it('repeating one attack makes it slower and weaker', () => {
    const bout = new Bout();
    const damage: number[] = [];
    const startup: number[] = [];
    for (let n = 0; n < 5; n++) {
      bout.place(1.2);
      bout.run(1, press('punch'));
      startup.push(bout.a.startup);
      bout.run(70);
      damage.push(bout.of('hit').at(-1)!.damage);
      expect(bout.b.comboHits).toBe(0);
    }
    expect(damage[4]).toBeLessThan(damage[0]!);
    expect(startup[4]).toBeGreaterThan(startup[0]!);
  });
});

describe('movement', () => {
  it('walks, runs at full stick, and turns around quickly', () => {
    const bout = new Bout(undefined, 4);
    bout.run(6, { mx: -1 });
    expect(bout.a.vx).toBeLessThan(-2);
    bout.run(30, { mx: -1 });
    expect(bout.a.running).toBe(true);
    expect(Math.abs(bout.a.vx)).toBeGreaterThan(5);
    // From full speed one way to moving the other way within a fifth of a second.
    bout.run(12, { mx: 1 });
    expect(bout.a.vx).toBeGreaterThan(1.5);
  });

  it('jumps, strikes in the air and lands', () => {
    const bout = new Bout(undefined, 1.1);
    bout.run(14, press('jump'));
    expect(bout.a.y).toBeGreaterThan(0.6);
    bout.run(75, press('punch'));
    expect(bout.of('attack')[0]).toMatchObject({ move: 'airPunch' });
    expect(bout.of('land').length).toBeGreaterThan(0);
    expect(bout.a.y).toBe(0);
  });

  it('turns a running attack into a dash punch or a slide', () => {
    const dash = new Bout(undefined, 6);
    dash.run(24, { mx: 1 });
    dash.run(1, { mx: 1, press: 'punch' });
    expect(dash.a.move).toBe('dashPunch');
    const slide = new Bout(undefined, 6);
    slide.run(24, { mx: 1 });
    slide.run(1, { mx: 1, press: 'kick' });
    expect(slide.a.move).toBe('slideKick');
  });

  it('starts an attack on the very frame it is pressed while moving', () => {
    const bout = new Bout(undefined, 3);
    bout.run(10, { mz: 1 });
    bout.run(1, { mz: 1, press: 'kick' });
    expect(bout.a.action).toBe('attack');
  });

  it('remembers a press made a moment too early', () => {
    const bout = new Bout(undefined, 3);
    bout.run(1, press('dodge'));
    bout.run(R.dodgeCancel - 5);
    bout.run(8, press('punch'));
    expect(bout.a.action).toBe('attack');
  });
});

describe('meter', () => {
  it('a boost costs half the meter and speeds everything up for a while', () => {
    const slow = new Bout(undefined, 5).run(40, { mz: 0.7 });
    const fast = new Bout(undefined, 5);
    fast.a.meter = 60;
    fast.run(14, press('boost'));
    expect(fast.of('boost')).toHaveLength(1);
    expect(fast.a.meter).toBe(10);
    fast.run(40, { mz: 0.7 });
    expect(Math.hypot(fast.a.vx, fast.a.vz)).toBeGreaterThan(
      Math.hypot(slow.a.vx, slow.a.vz) * 1.2,
    );
    fast.run(R.boostFrames);
    expect(fast.a.boost).toBe(0);
  });

  it('a finisher needs a full meter, winds up for most of a second and hits hard', () => {
    const none = new Bout().run(10, press('finisher'));
    expect(none.a.action).toBe('move');
    const bout = new Bout(['dudu', 'bubu']);
    bout.a.meter = 100;
    bout.run(1, press('finisher'));
    expect(bout.a.move).toBe('finisherDudu');
    expect(bout.a.meter).toBe(0);
    expect(bout.a.startup).toBeGreaterThanOrEqual(45);
    bout.run(45);
    expect(bout.of('hit')).toEqual([]);
    bout.run(20);
    expect(bout.of('hit')[0]!.damage).toBeGreaterThanOrEqual(28);
  });

  it.each(['dudu', 'bubu'] as const)('%s: a well-timed dodge beats the finisher', (fighter) => {
    const bout = new Bout([fighter, 'bubu'], 1.6);
    bout.a.meter = 100;
    bout.run(1, press('finisher'));
    bout.run(bout.a.startup - 5);
    bout.run(40, {}, { press: 'dodge', mz: 0.4 });
    expect(bout.of('hit')).toEqual([]);
  });

  it('a finisher shrugs off a jab while winding up', () => {
    const bout = new Bout();
    bout.a.meter = 100;
    bout.run(1, press('finisher'));
    bout.run(20, {}, press('punch'));
    expect(bout.of('hit')[0]).toMatchObject({ who: 1 });
    expect(bout.a.move).toBe('finisherBubu');
  });
});

describe('ranged blast', () => {
  /** A bout with the blast unlocked for fighter 0. */
  const charged = (fighters: [Fighter, Fighter] = ['bubu', 'bubu'], gap = 5) => {
    const bout = new Bout(fighters, gap);
    bout.a.streak = R.blastHits;
    return bout;
  };
  const oneHit = (bout: Bout) => {
    bout.place(1.2);
    bout.a.z = bout.b.z = 0;
    bout.run(1, press('kick'));
    bout.run(95);
  };

  it('unlocks on the third hit in a row, and not before', () => {
    const bout = new Bout();
    oneHit(bout);
    oneHit(bout);
    expect(bout.a.streak).toBe(2);
    expect(bout.of('charged')).toEqual([]);
    bout.place(5);
    bout.run(20, press('blast'));
    expect(bout.of('shot')).toEqual([]);
    oneHit(bout);
    expect(bout.a.streak).toBe(3);
    expect(bout.of('charged')).toHaveLength(1);
  });

  it('a miss, a block or taking a hit starts the count over', () => {
    const miss = new Bout();
    oneHit(miss);
    miss.place(4);
    miss.run(60, press('kick'));
    expect(miss.a.streak).toBe(0);

    const block = new Bout();
    oneHit(block);
    block.place(1.2);
    block.run(30, {}, { guard: true });
    block.run(60, press('kick'), { guard: true });
    expect(block.of('block')).toHaveLength(1);
    expect(block.a.streak).toBe(0);

    const hurt = new Bout();
    oneHit(hurt);
    hurt.place(1.2);
    hurt.run(40, {}, press('punch'));
    expect(hurt.of('hit').at(-1)).toMatchObject({ who: 1 });
    expect(hurt.a.streak).toBe(0);
  });

  it('once unlocked it waits, whatever happens, until it is used', () => {
    const bout = charged();
    bout.run(60, press('kick'));
    bout.place(1.2);
    bout.run(60, {}, press('punch'));
    expect(bout.of('whiff')).toHaveLength(1);
    expect(bout.of('hit')).toHaveLength(1);
    expect(bout.a.streak).toBe(3);
  });

  it.each(['dudu', 'bubu'] as const)('%s hurts from across the arena', (fighter) => {
    const bout = charged([fighter, 'bubu'], 9);
    bout.run(1, press('blast'));
    expect(bout.a.streak).toBe(0);
    bout.run(bout.a.startup - 2);
    expect(bout.state.shots).toEqual([]);
    bout.run(100);
    expect(bout.of('shot')).toHaveLength(1);
    const [hit] = bout.of('hit');
    expect(hit).toMatchObject({ who: 0, move: fighter === 'dudu' ? 'blastDudu' : 'blastBubu' });
    expect(hit!.damage).toBeGreaterThanOrEqual(14);
    expect(bout.state.shots).toEqual([]);
    // Its hit doesn't count towards the next one.
    expect(bout.a.streak).toBe(0);
    bout.run(20, press('blast'));
    expect(bout.of('shot')).toHaveLength(1);
  });

  it('is stopped by a hit during the wind-up', () => {
    const bout = charged(undefined, 1.2);
    bout.run(1, press('blast'));
    bout.run(80, {}, press('punch'));
    expect(bout.of('hit')[0]).toMatchObject({ who: 1 });
    expect(bout.of('shot')).toEqual([]);
  });

  /** Steps until the blast is about `frames` frames from fighter 1. */
  const until = (bout: Bout, frames: number, b: Partial<FighterInput> = {}) => {
    bout.run(1, press('blast'), b);
    for (let n = 0; n < 200; n++) {
      const [shot] = bout.state.shots;
      if (shot && (bout.b.x - shot.x - 0.55) / (shot.vx / 60) <= frames) return;
      bout.run(1, {}, b);
    }
    throw new Error('the blast never came');
  };

  it('can be side-stepped, dodged through and jumped over', () => {
    const step = charged();
    step.run(1, press('blast'));
    step.run(30);
    step.run(60, {}, { mz: 1 });
    expect(step.of('shot')).toHaveLength(1);
    expect(step.of('hit')).toEqual([]);

    const dodge = charged();
    until(dodge, 5);
    dodge.run(60, {}, { press: 'dodge', mx: -0.5 });
    expect(dodge.of('evade')).toHaveLength(1);
    expect(dodge.of('hit')).toEqual([]);

    const jump = charged();
    until(jump, 20);
    jump.run(60, {}, press('jump'));
    expect(jump.of('hit')).toEqual([]);
    expect(jump.of('shotEnd')[0]).toMatchObject({ clash: false });
  });

  it('a guard takes most of it', () => {
    const bout = charged();
    until(bout, 25);
    bout.run(60, {}, { guard: true });
    expect(bout.of('block')).toHaveLength(1);
    expect(bout.b.hp).toBeGreaterThan(R.maxHp - 6);
    expect(bout.of('hit')).toEqual([]);
  });

  it('a guard at the last moment sends it back', () => {
    const bout = charged();
    until(bout, 4);
    bout.run(8, {}, { guard: true });
    expect(bout.of('parry')).toHaveLength(1);
    bout.run(60);
    expect(bout.of('hit')[0]).toMatchObject({ who: 1 });
    expect(bout.a.hp).toBeLessThan(R.maxHp);
  });

  it('two blasts that meet burst', () => {
    const bout = charged(['dudu', 'bubu'], 8);
    bout.b.streak = R.blastHits;
    bout.run(90, press('blast'), press('blast'));
    expect(bout.of('shotEnd').map((e) => e.clash)).toEqual([true, true]);
    expect(bout.of('hit')).toEqual([]);
  });

  it('keeps an unlocked blast for the next round, but not hits towards one', () => {
    const bout = charged();
    bout.b.streak = 2;
    bout.state.phaseLeft = 1;
    bout.a.hp = 50;
    bout.run(2);
    while (bout.state.phase !== 'countdown') bout.run(1);
    expect(bout.a.streak).toBe(3);
    expect(bout.b.streak).toBe(0);
  });

  it('flies the same on a phone as on the server', () => {
    const bout = charged();
    bout.run(40, press('blast'));
    expect(bout.state.shots).toHaveLength(1);
    const [there] = bout.state.shots;
    const [here] = unpackFight(packFight(bout.state)).shots;
    expect(here).toMatchObject({ owner: 0, serial: there!.serial, move: 'blastBubu' });
    expect(here!.x).toBeCloseTo(there!.x, 2);
  });

  it('bots unlock and throw it, and defend against it', () => {
    let shots = 0;
    let beaten = 0;
    let hits = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const { events } = simulateFight({ seed, pilots: ['hard', 'hard'] });
      for (const e of events) {
        if (e.type === 'shot') shots++;
        if (e.type === 'shotEnd') beaten++;
        if (e.type === 'hit' && MOVES[e.move].shot) hits++;
      }
    }
    expect(shots).toBeGreaterThan(8);
    expect(hits).toBeGreaterThan(0);
    expect(beaten).toBeGreaterThan(0);
    expect(hits).toBeLessThan(shots);
  });
});

describe('matches', () => {
  it('ends a round by KO, shows the fall, and starts the next one fresh', () => {
    const bout = new Bout();
    bout.b.hp = 3;
    bout.run(40, press('punch'));
    expect(bout.of('hit')[0]).toMatchObject({ ko: true });
    expect(bout.of('roundWon')[0]).toMatchObject({ playerId: 'a', reason: 'ko' });
    expect(bout.state.phase).toBe('roundOver');
    bout.run(100);
    expect(bout.b.action).toBe('ko');
    expect(bout.a.action).toBe('win');
    while (bout.state.phase === 'roundOver') bout.run(1);
    expect(bout.state).toMatchObject({ phase: 'countdown', round: 2 });
    expect(bout.b).toMatchObject({ hp: R.maxHp, action: 'move' });
    expect(distanceBetween(bout.state)).toBeCloseTo(R.startDistance * 2);
  });

  it('gives a round that runs out of time to the one with more health', () => {
    const bout = new Bout(undefined, 4);
    bout.a.hp = 40;
    bout.state.phaseLeft = 2;
    bout.run(3);
    expect(bout.of('roundWon')[0]).toMatchObject({ playerId: 'b', reason: 'time' });
  });

  it('a forfeit ends the match at once', () => {
    const bout = new Bout();
    const { state, events } = forfeitFight(bout.state, 'a');
    expect(state).toMatchObject({ phase: 'over', winner: 'b', out: 'a' });
    expect(events.map((e) => e.type)).toEqual(['playerLeft', 'matchWon']);
  });

  it('plays the same match from the same seed, and never changes a past state', () => {
    const run = () => simulateFight({ seed: 5, pilots: ['normal', 'hard'] });
    expect(run().state).toEqual(run().state);
    const bout = new Bout();
    const copy = JSON.parse(JSON.stringify(bout.state)) as FightState;
    stepFight(bout.state, [{ ...NO_INPUT, press: 'punch' }, NO_INPUT]);
    expect(bout.state).toEqual(copy);
  });

  it('keeps every match sound: in the ring, finite, and finished', () => {
    for (let seed = 1; seed <= 6; seed++) {
      let bad = 0;
      const { winnerId } = simulateFight({
        seed,
        pilots: ['hard', 'normal'],
        onStep: (s) => {
          for (const f of s.fighters) {
            const finite = Number.isFinite(f.x + f.y + f.z + f.facing + f.vx);
            const inside = Math.hypot(f.x, f.z) <= R.arenaRadius;
            if (!finite || !inside || f.hp < 0 || f.meter > R.meterMax) bad++;
          }
        },
      });
      expect(bad).toBe(0);
      expect(winnerId).not.toBeNull();
    }
  });
});

describe('who wins', () => {
  const wins = (pilots: () => FightSimulationOptions['pilots'], n = 40) => {
    let won = 0;
    for (let seed = 1; seed <= n; seed++) {
      if (simulateFight({ seed: seed * 13, pilots: pilots() }).winnerId === 'p0') won++;
    }
    return won / n;
  };

  it('timing and defence beat hitting the same button over and over', () => {
    for (const button of ['punch', 'kick'] as const) {
      expect(wins(() => ['hard', new Masher(button)])).toBeGreaterThan(0.9);
      expect(wins(() => ['normal', new Masher(button)])).toBeGreaterThan(0.55);
    }
  }, 60_000);

  it('the better bot wins, and the two characters are even', () => {
    expect(wins(() => ['hard', 'normal'])).toBeGreaterThan(0.7);
    expect(wins(() => ['normal', 'easy'])).toBeGreaterThan(0.7);
    const even = wins(() => ['normal', 'normal'], 80);
    expect(even).toBeGreaterThan(0.33);
    expect(even).toBeLessThan(0.67);
  }, 60_000);
});

describe('wire', () => {
  it('packs a fight small and reads it back', () => {
    let checked = 0;
    simulateFight({
      seed: 3,
      pilots: ['hard', 'normal'],
      onStep: (s) => {
        if (s.frame % 97 !== 0) return;
        const packed = packFight(s);
        expect(JSON.stringify(packed).length).toBeLessThan(900);
        const back = unpackFight(JSON.parse(JSON.stringify(packed)) as typeof packed);
        s.fighters.forEach((f, i) => {
          const g = back.fighters[i]!;
          expect(g.x).toBeCloseTo(f.x, 2);
          expect(g).toMatchObject({
            id: f.id,
            hp: f.hp,
            action: f.action,
            move: f.move,
            t: f.t,
            contact: f.contact,
            recent: f.recent,
            buffer: f.buffer,
            running: f.running,
            holdGuard: f.holdGuard,
          });
        });
        expect(packFight(back)).toEqual(packed);
        checked++;
      },
    });
    expect(checked).toBeGreaterThan(5);
  });

  it('packs inputs', () => {
    const input: FighterInput = { mx: 0.5, mz: -1, guard: true, press: 'kick' };
    expect(unpackInput(packInput(input))).toEqual(input);
    expect(unpackInput(packInput(NO_INPUT))).toEqual(NO_INPUT);
  });
});
