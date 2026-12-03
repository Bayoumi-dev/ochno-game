import { ARM, BONE, BONE_COUNT, LEG, REST } from './character';
import { clamp, compose, mat4, multiply, transform, type Mat4, type Vec3 } from './math';

/**
 * A pose, as plain numbers so poses can be blended. Distances are in metres from the
 * fighter's feet (x to its left, y up, z forward), angles in radians: yaw turns left,
 * pitch leans forward, roll leans right.
 */
export const POSE_KEYS = [
  // Hips.
  'px',
  'py',
  'pz',
  'yaw',
  'pitch',
  'roll',
  // Chest, on top of the hips; head, on top of looking straight ahead.
  'cyaw',
  'cpitch',
  'croll',
  'hyaw',
  'hpitch',
  'hroll',
  // Fists (left, right) and how far out the elbows point.
  'lx',
  'ly',
  'lz',
  'rx',
  'ry',
  'rz',
  'elbowL',
  'elbowR',
  // Feet: where, how much this overrides the planted foot, toe pitch, and turn.
  'flx',
  'fly',
  'flz',
  'frx',
  'fry',
  'frz',
  'flw',
  'frw',
  'flp',
  'frp',
  'flt',
  'frt',
  // The whole body: a spin, a flip (pitch) and a side roll about the hips, and a lift.
  'spin',
  'flip',
  'side',
  'lift',
  // Face.
  'brow',
  'eye',
  'mouth',
] as const;
export type PoseKey = (typeof POSE_KEYS)[number];
export type Pose = Record<PoseKey, number>;

export function mixPose(out: Pose, a: Pose, b: Pose, k: number): Pose {
  for (const key of POSE_KEYS) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}

/** A fist or foot to put exactly somewhere (from the fighter's feet), and how much. */
export type Pin = { limb: 'handL' | 'handR' | 'footL' | 'footR'; at: Vec3; weight: number };

const pelvis = mat4();
const chest = mat4();
const head = mat4();
const turn = mat4();
const local = mat4();
const tmp = mat4();
const a: Vec3 = [0, 0, 0];
const b: Vec3 = [0, 0, 0];
const pole: Vec3 = [0, 0, 0];
const target: Vec3 = [0, 0, 0];

/** Turns a pose into bone matrices, with the limbs reaching their targets (two-bone IK). */
export class Skeleton {
  /** One matrix per bone, ready to upload: from the standing mesh to the posed one. */
  readonly bones = new Float32Array(BONE_COUNT * 16);
  /** Where the fists and feet ended up, from the fighter's feet. */
  readonly tips = {
    handL: [0, 0, 0] as Vec3,
    handR: [0, 0, 0] as Vec3,
    footL: [0, 0, 0] as Vec3,
    footR: [0, 0, 0] as Vec3,
    head: [0, 0, 0] as Vec3,
  };

  /** `plants` are where the feet stand, from the fighter's feet: [x, y, z] left and right. */
  solve(p: Pose, plants: { L: Vec3; R: Vec3 }, pin: Pin | null) {
    // The whole-body turn, about a point at hip height.
    const cy = p.py;
    compose(turn, p.px, cy + p.lift, p.pz, p.spin, p.flip, p.side);
    compose(tmp, -p.px, -cy, -p.pz, 0, 0, 0);
    multiply(local, turn, tmp);
    turn.set(local);

    compose(local, p.px, p.py, p.pz, p.yaw, p.pitch, p.roll);
    multiply(pelvis, turn, local);

    const [, chestY] = REST.chest;
    compose(local, 0, chestY - REST.pelvis[1], 0, p.cyaw, p.cpitch, p.croll);
    multiply(chest, pelvis, local);

    // The head keeps looking ahead while the body twists under it.
    const twist = clamp(p.yaw + p.cyaw, -1.25, 1.25);
    const bend = clamp(p.pitch + p.cpitch, -0.8, 0.8);
    const sway = clamp(p.roll + p.croll, -0.6, 0.6);
    compose(
      local,
      0,
      REST.head[1] - chestY,
      0,
      -twist * 0.85 + p.hyaw,
      -bend * 0.7 + p.hpitch,
      -sway * 0.6 + p.hroll,
    );
    multiply(head, chest, local);

    this.put('pelvis', pelvis);
    this.put('chest', chest);
    this.put('head', head);
    this.face('eyes', 1, p.eye, 0);
    this.face('mouth', 0.7 + p.mouth * 0.6, 0.25 + p.mouth * 0.9, 0);
    this.face('browL', 1, 1, p.brow);
    this.face('browR', 1, 1, -p.brow);
    this.face('earL', 1, 1, p.hroll * 0.3);
    this.face('earR', 1, 1, p.hroll * 0.3);
    transform(this.tips.head, head, 0, 0.3, 0);

    this.arm('L', p.lx, p.ly, p.lz, p.elbowL, pin);
    this.arm('R', p.rx, p.ry, p.rz, p.elbowR, pin);
    this.leg('L', p.flx, p.fly, p.flz, p.flw, p.flp, p.flt, plants.L, pin);
    this.leg('R', p.frx, p.fry, p.frz, p.frw, p.frp, p.frt, plants.R, pin);
  }

  private put(bone: keyof typeof BONE, m: Mat4) {
    const [x, y, z] = REST[bone];
    const o = BONE[bone] * 16;
    const out = this.bones;
    for (let i = 0; i < 12; i++) out[o + i] = m[i]!;
    out[o + 12] = m[12]! - (m[0]! * x + m[4]! * y + m[8]! * z);
    out[o + 13] = m[13]! - (m[1]! * x + m[5]! * y + m[9]! * z);
    out[o + 14] = m[14]! - (m[2]! * x + m[6]! * y + m[10]! * z);
    out[o + 15] = 1;
  }

  /** A small part that rides on the head, scaled and turned about its own middle. */
  private face(bone: keyof typeof BONE, sx: number, sy: number, roll: number) {
    const [x, y, z] = REST[bone];
    compose(local, x, y - REST.head[1], z, 0, 0, roll);
    for (let i = 0; i < 3; i++) {
      local[i]! *= sx;
      local[4 + i]! *= sy;
    }
    multiply(tmp, head, local);
    this.put(bone, tmp);
  }

  private arm(s: 'L' | 'R', x: number, y: number, z: number, out: number, pin: Pin | null) {
    const L = s === 'L';
    const side = L ? 1 : -1;
    const rest = L ? REST.upperArmL : REST.upperArmR;
    transform(a, chest, rest[0], rest[1] - REST.chest[1], rest[2]);
    transform(target, turn, x, y, z);
    if (pin?.limb === (L ? 'handL' : 'handR')) mixTo(target, pin);
    // Elbows hang down and out from the chest.
    pole[0] = chest[0]! * side * (0.35 + out) - chest[4]! * (1 - out * 0.7) - chest[8]! * 0.25;
    pole[1] = chest[1]! * side * (0.35 + out) - chest[5]! * (1 - out * 0.7) - chest[9]! * 0.25;
    pole[2] = chest[2]! * side * (0.35 + out) - chest[6]! * (1 - out * 0.7) - chest[10]! * 0.25;
    this.limb(
      a,
      target,
      ARM.upper,
      ARM.lower,
      L ? 'upperArmL' : 'upperArmR',
      L ? 'foreArmL' : 'foreArmR',
    );
    // The fist follows the forearm.
    const o = BONE[L ? 'foreArmL' : 'foreArmR'] * 16;
    tmp.set(this.bones.subarray(o, o + 16));
    unstretch(tmp);
    tmp[12] = target[0];
    tmp[13] = target[1];
    tmp[14] = target[2];
    this.put(L ? 'handL' : 'handR', tmp);
    const tip = L ? this.tips.handL : this.tips.handR;
    transform(tip, tmp, 0, 0, 0);
  }

  private leg(
    s: 'L' | 'R',
    x: number,
    y: number,
    z: number,
    weight: number,
    pitch: number,
    turned: number,
    plant: Vec3,
    pin: Pin | null,
  ) {
    const L = s === 'L';
    const side = L ? 1 : -1;
    const rest = L ? REST.thighL : REST.thighR;
    transform(a, pelvis, rest[0], rest[1] - REST.pelvis[1], rest[2]);
    transform(target, turn, x, y, z);
    for (let i = 0; i < 3; i++) target[i] = plant[i]! + (target[i]! - plant[i]!) * weight;
    if (pin?.limb === (L ? 'footL' : 'footR')) mixTo(target, pin);
    // Knees point where the hips do, a little outwards.
    pole[0] = pelvis[8]! + pelvis[0]! * side * 0.35;
    pole[1] = pelvis[9]! + pelvis[1]! * side * 0.35 + 0.15;
    pole[2] = pelvis[10]! + pelvis[2]! * side * 0.35;
    this.limb(a, target, LEG.upper, LEG.lower, L ? 'thighL' : 'thighR', L ? 'shinL' : 'shinR');

    // The foot: flat and turned out a little when planted, following the body in the air.
    compose(local, 0, 0, 0, turned + side * 0.2, pitch, 0);
    if (weight > 0.01) {
      multiply(tmp, turn, local);
      for (let i = 0; i < 12; i++) local[i] = local[i]! + (tmp[i]! - local[i]!) * weight;
      orthonormal(local);
    }
    local[12] = target[0];
    local[13] = target[1];
    local[14] = target[2];
    this.put(L ? 'footL' : 'footR', local);
    const tip = L ? this.tips.footL : this.tips.footR;
    tip[0] = target[0];
    tip[1] = target[1];
    tip[2] = target[2];
  }

  /** Bends two bones from `from` so the end is at `to`, the middle joint towards `pole`. */
  private limb(
    from: Vec3,
    to: Vec3,
    l1: number,
    l2: number,
    upper: keyof typeof BONE,
    lower: keyof typeof BONE,
  ) {
    let dx = to[0] - from[0];
    let dy = to[1] - from[1];
    let dz = to[2] - from[2];
    const dist = Math.hypot(dx, dy, dz) || 1e-4;
    dx /= dist;
    dy /= dist;
    dz /= dist;
    // A reach beyond the limb stretches it a little, cartoon style.
    const full = l1 + l2;
    const stretch = Math.max(1, dist / (full * 0.995));
    const u = l1 * stretch;
    const w = l2 * stretch;
    const along = clamp((u * u - w * w + dist * dist) / (2 * dist), -u, u);
    const rise = Math.sqrt(Math.max(0, u * u - along * along));
    const dot = pole[0] * dx + pole[1] * dy + pole[2] * dz;
    let px = pole[0] - dx * dot;
    let py = pole[1] - dy * dot;
    let pz = pole[2] - dz * dot;
    const pl = Math.hypot(px, py, pz) || 1;
    px /= pl;
    py /= pl;
    pz /= pl;
    b[0] = from[0] + dx * along + px * rise;
    b[1] = from[1] + dy * along + py * rise;
    b[2] = from[2] + dz * along + pz * rise;
    const arm = upper.startsWith('upper') || upper.startsWith('fore');
    this.segment(upper, from, b, stretch, px, py, pz, arm);
    this.segment(lower, b, to, stretch, px, py, pz, arm);
  }

  /** Points a bone that rests straight down from `from` to `to`. */
  private segment(
    bone: keyof typeof BONE,
    from: Vec3,
    to: Vec3,
    stretch: number,
    px: number,
    py: number,
    pz: number,
    arm: boolean,
  ) {
    let yx = from[0] - to[0];
    let yy = from[1] - to[1];
    let yz = from[2] - to[2];
    const yl = Math.hypot(yx, yy, yz) || 1;
    yx /= yl;
    yy /= yl;
    yz /= yl;
    // The bone's front faces the way the joint bends (knees), or away from it (elbows).
    const sign = arm ? -1 : 1;
    const d = (px * yx + py * yy + pz * yz) * sign;
    let zx = px * sign - yx * d;
    let zy = py * sign - yy * d;
    let zz = pz * sign - yz * d;
    const zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl;
    zy /= zl;
    zz /= zl;
    local[0] = yy * zz - yz * zy;
    local[1] = yz * zx - yx * zz;
    local[2] = yx * zy - yy * zx;
    local[3] = 0;
    local[4] = yx * stretch;
    local[5] = yy * stretch;
    local[6] = yz * stretch;
    local[7] = 0;
    local[8] = zx;
    local[9] = zy;
    local[10] = zz;
    local[11] = 0;
    local[12] = from[0];
    local[13] = from[1];
    local[14] = from[2];
    local[15] = 1;
    this.put(bone, local);
  }
}

function mixTo(v: Vec3, pin: Pin) {
  for (let i = 0; i < 3; i++) v[i] = v[i]! + (pin.at[i]! - v[i]!) * pin.weight;
}

/** Takes a bone's stretch back out of its direction. */
function unstretch(m: Mat4) {
  const l = Math.hypot(m[4]!, m[5]!, m[6]!) || 1;
  m[4]! /= l;
  m[5]! /= l;
  m[6]! /= l;
}

function orthonormal(m: Mat4) {
  let l = Math.hypot(m[8]!, m[9]!, m[10]!) || 1;
  const zx = m[8]! / l;
  const zy = m[9]! / l;
  const zz = m[10]! / l;
  const d = m[4]! * zx + m[5]! * zy + m[6]! * zz;
  let yx = m[4]! - zx * d;
  let yy = m[5]! - zy * d;
  let yz = m[6]! - zz * d;
  l = Math.hypot(yx, yy, yz) || 1;
  yx /= l;
  yy /= l;
  yz /= l;
  m[0] = yy * zz - yz * zy;
  m[1] = yz * zx - yx * zz;
  m[2] = yx * zy - yy * zx;
  m[4] = yx;
  m[5] = yy;
  m[6] = yz;
  m[8] = zx;
  m[9] = zy;
  m[10] = zz;
}
