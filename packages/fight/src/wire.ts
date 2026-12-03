import {
  ACTIONS,
  BUTTONS,
  CONTACTS,
  FIGHTERS,
  HURTS,
  MOVE_IDS,
  type FighterInput,
  type FighterState,
  type FightPhase,
  type FightState,
  type Shot,
} from './state';

/** A fight squeezed into an array: it goes over the network 30 times a second. */
export type PackedFight = (number | string | null)[];
/** One frame of input: [stick x, stick z (-100..100), guard 0/1, button number or -1]. */
export type PackedInput = readonly [number, number, number, number];

const PHASES: readonly FightPhase[] = ['countdown', 'fighting', 'roundOver', 'over'];

const mm = (v: number) => Math.round(v * 1000) || 0;

/** The fields in order, with how to write and read each one. */
const NUMBERS = [
  'x',
  'y',
  'z',
  'vx',
  'vy',
  'vz',
  'facing',
  'meter',
  'guard',
  'dirX',
  'dirZ',
  'mx',
  'mz',
] as const satisfies readonly (keyof FighterState)[];
const INTS = [
  'hp',
  'streak',
  'roundWins',
  't',
  'dur',
  'serial',
  'startup',
  'active',
  'recover',
  'contactT',
  'stale',
  'hitstop',
  'guardT',
  'guardAgo',
  'dodgeWait',
  'invuln',
  'boost',
  'runT',
  'comboHits',
  'comboDamage',
  'bufferT',
] as const satisfies readonly (keyof FighterState)[];

const SHOT_NUMBERS = ['x', 'y', 'z', 'vx', 'vz'] as const satisfies readonly (keyof Shot)[];

function packFighter(f: FighterState, out: PackedFight) {
  out.push(f.id, f.name, FIGHTERS.indexOf(f.fighter));
  for (const k of NUMBERS) out.push(mm(f[k]));
  for (const k of INTS) out.push(f[k]);
  out.push(
    ACTIONS.indexOf(f.action),
    f.move ? MOVE_IDS.indexOf(f.move) : -1,
    CONTACTS.indexOf(f.contact),
    HURTS.indexOf(f.hurt),
    f.buffer ? BUTTONS.indexOf(f.buffer) : -1,
    (f.canParry ? 1 : 0) |
      (f.evaded ? 2 : 0) |
      (f.running ? 4 : 0) |
      (f.airAttacked ? 8 : 0) |
      (f.holdGuard ? 16 : 0),
    f.recent.length,
    ...f.recent.map((m) => MOVE_IDS.indexOf(m)),
  );
}

export function packFight(s: FightState): PackedFight {
  const out: PackedFight = [
    s.frame,
    PHASES.indexOf(s.phase),
    s.phaseLeft,
    s.round,
    s.winner,
    s.out,
  ];
  packFighter(s.fighters[0], out);
  packFighter(s.fighters[1], out);
  for (const shot of s.shots) {
    out.push(shot.owner, shot.serial, MOVE_IDS.indexOf(shot.move), shot.t, shot.spent ? 1 : 0);
    for (const k of SHOT_NUMBERS) out.push(mm(shot[k]));
  }
  return out;
}

/** The random seed stays on the server, so it reads back as 0. */
export function unpackFight(p: PackedFight): FightState {
  let i = 0;
  const num = () => p[i++] as number;
  const str = () => p[i++] as string;
  const readFighter = (): FighterState => {
    const f: Record<string, unknown> = { id: str(), name: str(), fighter: FIGHTERS[num()] };
    for (const k of NUMBERS) f[k] = num() / 1000;
    for (const k of INTS) f[k] = num();
    f.action = ACTIONS[num()];
    f.move = MOVE_IDS[num()] ?? null;
    f.contact = CONTACTS[num()];
    f.hurt = HURTS[num()];
    f.buffer = BUTTONS[num()] ?? null;
    const flags = num();
    f.canParry = (flags & 1) !== 0;
    f.evaded = (flags & 2) !== 0;
    f.running = (flags & 4) !== 0;
    f.airAttacked = (flags & 8) !== 0;
    f.holdGuard = (flags & 16) !== 0;
    const n = num();
    f.recent = Array.from({ length: n }, () => MOVE_IDS[num()]!);
    return f as FighterState;
  };
  const head = {
    frame: num(),
    phase: PHASES[num()]!,
    phaseLeft: num(),
    round: num(),
    winner: p[i++] as string | null,
    out: p[i++] as string | null,
  };
  const a = readFighter();
  const b = readFighter();
  const shots: Shot[] = [];
  while (i < p.length) {
    const shot: Record<string, unknown> = {
      owner: num(),
      serial: num(),
      move: MOVE_IDS[num()],
      t: num(),
      spent: num() === 1,
    };
    for (const k of SHOT_NUMBERS) shot[k] = num() / 1000;
    shots.push(shot as Shot);
  }
  return { ...head, fighters: [a, b], shots, rng: 0 };
}

export function packInput(input: FighterInput): PackedInput {
  return [
    Math.round(input.mx * 100),
    Math.round(input.mz * 100),
    input.guard ? 1 : 0,
    input.press ? BUTTONS.indexOf(input.press) : -1,
  ];
}

export function unpackInput(p: PackedInput): FighterInput {
  return { mx: p[0] / 100, mz: p[1] / 100, guard: p[2] === 1, press: BUTTONS[p[3]] ?? null };
}
