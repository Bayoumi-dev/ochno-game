import {
  createFight,
  NO_INPUT,
  packFight,
  stepFight,
  unpackInput,
  type FighterInput,
  type FightEvent,
  type FightState,
} from '@ochno/fight';
import type { FightInputMessage, FightStateMessage } from '@ochno/protocol';
import { describe, expect, it } from 'vitest';

import { OnlineFight } from '../fightClient';

/** A server and a phone with `delay` frames between them, one way. */
class Line {
  state: FightState;
  client: OnlineFight;
  now = 0;
  private queue: { n: number; input: FighterInput }[] = [];
  private played = 0;
  private last: FighterInput = NO_INPUT;
  private up: { at: number; m: FightInputMessage }[] = [];
  private down: { at: number; m: FightStateMessage }[] = [];
  private pending: FightEvent[] = [];
  seen: FightEvent[] = [];

  constructor(private readonly delay: number) {
    this.state = createFight({
      players: [
        { id: 'a', name: 'A', fighter: 'dudu' },
        { id: 'b', name: 'B', fighter: 'bubu' },
      ],
      seed: 1,
    }).state;
    while (this.state.phase !== 'fighting') {
      this.state = stepFight(this.state, [NO_INPUT, NO_INPUT]).state;
    }
    this.client = new OnlineFight(
      'a',
      (m) => this.up.push({ at: this.now + this.delay, m }),
      () => undefined,
    );
  }

  /** One frame of everything. The other fighter does `theirs`. */
  frame(mine: Partial<FighterInput>, theirs: Partial<FighterInput> = {}) {
    this.now++;
    for (const { m } of this.up.filter((x) => x.at <= this.now)) {
      m.frames.forEach((f, i) => {
        const n = m.n + i;
        if (n > this.played && !this.queue.some((q) => q.n === n)) {
          this.queue.push({ n, input: unpackInput(f) });
        }
      });
    }
    this.up = this.up.filter((x) => x.at > this.now);
    const next = this.queue.shift();
    if (next) {
      this.played = next.n;
      this.last = { ...next.input, press: null };
    }
    const input = { ...this.last, press: next?.input.press ?? null };
    const r = stepFight(this.state, [input, { ...NO_INPUT, ...theirs }]);
    this.state = r.state;
    this.pending.push(...r.events);
    if (this.now % 2 === 0) {
      const m = { fight: packFight(this.state), ack: [this.played, 0], events: this.pending };
      this.down.push({ at: this.now + this.delay, m: m as FightStateMessage });
      this.pending = [];
    }
    for (const { m } of this.down.filter((x) => x.at <= this.now)) this.client.receive(m);
    this.down = this.down.filter((x) => x.at > this.now);
    const shown = this.client.frame({ ...NO_INPUT, ...mine });
    if (shown) this.seen.push(...shown.events);
    return shown;
  }
}

describe('fighting online', () => {
  it.each([2, 5, 9])(
    'moves at once with %i frames of delay, and ends up where the server has it',
    (delay) => {
      const line = new Line(delay);
      for (let i = 0; i < delay * 3 + 20; i++) line.frame({});
      const from = line.client.frame(NO_INPUT)!.cur.fighters[0].x;
      for (let i = 0; i < 6; i++) line.frame({ mx: -1 });
      // Six frames later the phone shows it, long before the server could have answered.
      expect(line.client.frame({ ...NO_INPUT, mx: -1 })!.cur.fighters[0].x).toBeLessThan(
        from - 0.1,
      );
      for (let i = 0; i < 25; i++) line.frame({ mx: -0.6, mz: 0.5 });
      let shown = null;
      for (let i = 0; i < 60; i++) shown = line.frame({});
      const mine = shown!.cur.fighters[0];
      expect(mine.x).toBeCloseTo(line.state.fighters[0].x, 2);
      expect(mine.z).toBeCloseTo(line.state.fighters[0].z, 2);
    },
  );

  it('shows an attack and its hit once, and agrees with the server on the damage', () => {
    const line = new Line(5);
    for (let i = 0; i < 30; i++) line.frame({});
    for (let i = 0; i < 75; i++) line.frame({ mx: 0.6 });
    for (let i = 0; i < 30; i++) line.frame({});
    const sent = line.seen.length;
    line.frame({ press: 'punch' });
    // Shown on the very frame it was pressed.
    expect(line.seen.slice(sent).map((e) => e.type)).toContain('attack');
    for (let i = 0; i < 90; i++) line.frame({});
    expect(line.seen.filter((e) => e.type === 'attack')).toHaveLength(1);
    expect(line.seen.filter((e) => e.type === 'hit')).toHaveLength(1);
    expect(line.state.fighters[1].hp).toBeLessThan(100);
    expect(line.frame({})!.cur.fighters[1].hp).toBe(line.state.fighters[1].hp);
  });

  it.each(['a', 'b'])('shows a blast by %s flying and landing once each', (who) => {
    const line = new Line(5);
    const i = who === 'a' ? 0 : 1;
    line.state.fighters[i].streak = 3;
    for (let n = 0; n < 30; n++) line.frame({});
    const press = { press: 'blast' } as const;
    line.frame(i === 0 ? press : {}, i === 1 ? press : {});
    let flying = 0;
    for (let n = 0; n < 120; n++) if (line.frame({})!.cur.shots.length) flying++;
    expect(flying).toBeGreaterThan(8);
    expect(line.seen.filter((e) => e.type === 'shot')).toMatchObject([{ who: i }]);
    expect(line.seen.filter((e) => e.type === 'hit')).toMatchObject([{ who: i }]);
    const shown = line.frame({})!.cur;
    expect(shown.shots).toEqual([]);
    expect(shown.fighters[1 - i]!.hp).toBe(line.state.fighters[1 - i]!.hp);
    expect(shown.fighters[i].streak).toBe(0);
  });

  it('shows the other fighter attacking, as the server says', () => {
    const line = new Line(5);
    for (let i = 0; i < 30; i++) line.frame({});
    line.frame({}, { press: 'kick' });
    for (let i = 0; i < 40; i++) line.frame({});
    expect(line.seen.filter((e) => e.type === 'attack')).toMatchObject([{ who: 1 }]);
  });

  it('stops guessing when the connection stalls', () => {
    const line = new Line(3);
    for (let i = 0; i < 30; i++) line.frame({});
    let x = 0;
    for (let i = 0; i < 200; i++) x = line.client.frame({ ...NO_INPUT, mx: -1 })!.cur.fighters[0].x;
    expect(line.client.frame({ ...NO_INPUT, mx: -1 })!.cur.fighters[0].x).toBe(x);
  });
});
