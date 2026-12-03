import type { Fighter } from '@ochno/fight';

import { rgb, smooth, type Vec3 } from './math';
import { MeshBuilder, type MeshData, type Skin } from './mesh';

/** The joints of the character. Each part of the mesh follows one or two of them. */
export const BONE = {
  pelvis: 0,
  chest: 1,
  head: 2,
  upperArmL: 3,
  foreArmL: 4,
  handL: 5,
  upperArmR: 6,
  foreArmR: 7,
  handR: 8,
  thighL: 9,
  shinL: 10,
  footL: 11,
  thighR: 12,
  shinR: 13,
  footR: 14,
  eyes: 15,
  browL: 16,
  browR: 17,
  mouth: 18,
  earL: 19,
  earR: 20,
} as const;
export const BONE_COUNT = 21;

/** Where each joint is when the character stands straight, arms down, facing +z. */
export const REST: Record<keyof typeof BONE, Vec3> = {
  pelvis: [0, 0.62, 0],
  chest: [0, 0.8, 0],
  head: [0, 1.08, 0],
  upperArmL: [0.24, 0.99, 0],
  foreArmL: [0.24, 0.74, 0],
  handL: [0.24, 0.43, 0],
  upperArmR: [-0.24, 0.99, 0],
  foreArmR: [-0.24, 0.74, 0],
  handR: [-0.24, 0.43, 0],
  thighL: [0.13, 0.62, 0],
  shinL: [0.13, 0.335, 0],
  footL: [0.13, 0.07, 0],
  thighR: [-0.13, 0.62, 0],
  shinR: [-0.13, 0.335, 0],
  footR: [-0.13, 0.07, 0],
  eyes: [0, 1.39, 0.3],
  browL: [0.15, 1.5, 0.36],
  browR: [-0.15, 1.5, 0.36],
  mouth: [0, 1.26, 0.37],
  earL: [0.31, 1.66, 0],
  earR: [-0.31, 1.66, 0],
};

/** Limb lengths, shoulder to elbow to fist and hip to knee to ankle. */
export const ARM = { upper: 0.25, lower: 0.31 };
export const LEG = { upper: 0.285, lower: 0.265 };

type Look = {
  body: Vec3;
  limbs: Vec3;
  ear: Vec3;
  earInside: Vec3;
  cheek: Vec3;
  glove: Vec3;
  cuff: Vec3;
  foot: Vec3;
  bow: Vec3 | null;
};

export const INK = rgb('#3A2019');

const LOOKS: Record<Fighter, Look> = {
  dudu: {
    body: rgb('#CF9F7C'),
    limbs: rgb('#CF9F7C'),
    ear: rgb('#CF9F7C'),
    earInside: rgb('#8A5740'),
    cheek: rgb('#F5B95C'),
    glove: rgb('#E8452B'),
    cuff: rgb('#FFE9D2'),
    foot: rgb('#8A5740'),
    bow: null,
  },
  bubu: {
    body: rgb('#FFFCF7'),
    limbs: rgb('#FFFCF7'),
    ear: rgb('#4A2A22'),
    earInside: rgb('#4A2A22'),
    cheek: rgb('#FFB0A6'),
    glove: rgb('#3F7BF0'),
    cuff: rgb('#FFE36B'),
    foot: rgb('#4A2A22'),
    bow: rgb('#4A2A22'),
  },
};

export const HEAD: { center: Vec3; r: Vec3; power: number } = {
  center: [0, 1.39, 0],
  r: [0.45, 0.375, 0.38],
  power: 0.88,
};

/** How far forward the face surface is at (x, y). */
export function faceZ(x: number, y: number): number {
  const p = 2 / HEAD.power;
  const ux = Math.abs(x - HEAD.center[0]) / HEAD.r[0];
  const uy = Math.abs(y - HEAD.center[1]) / HEAD.r[1];
  const rest = Math.max(0, 1 - ux ** p - uy ** p);
  return HEAD.r[2] * rest ** (1 / p);
}

/** Blends from one bone to the next around a joint, so limbs bend without a seam. */
export function joint(upper: number, lower: number, at: number, soft: number): Skin {
  return (y) => ({ a: upper, b: lower, w: smooth((at + soft - y) / (2 * soft)) });
}

export function buildCharacter(fighter: Fighter): MeshData {
  const c = LOOKS[fighter];
  const m = new MeshBuilder();

  // Body: one soft pear shape from the hips to the neck.
  m.tube(
    0,
    0,
    [
      { y: 1.12, r: 0.1, rz: 0.1 },
      { y: 1.06, r: 0.2, rz: 0.17 },
      { y: 0.98, r: 0.255, rz: 0.215 },
      { y: 0.88, r: 0.285, rz: 0.245 },
      { y: 0.76, r: 0.305, rz: 0.268 },
      { y: 0.64, r: 0.3, rz: 0.265 },
      { y: 0.55, r: 0.255, rz: 0.23 },
      { y: 0.49, r: 0.15, rz: 0.14 },
    ],
    c.body,
    joint(BONE.chest, BONE.pelvis, 0.74, 0.16),
    { segments: 20 },
  );
  m.ellipsoid([0, 0.6, -0.27], [0.07, 0.07, 0.06], c.ear, BONE.pelvis, { segments: 10, rings: 8 });

  for (const side of [1, -1] as const) {
    const L = side === 1;
    const x = 0.24 * side;
    const arm = joint(
      L ? BONE.upperArmL : BONE.upperArmR,
      L ? BONE.foreArmL : BONE.foreArmR,
      0.74,
      0.08,
    );
    m.tube(
      x,
      0,
      [
        { y: 1.03, r: 0.07 },
        { y: 0.99, r: 0.1 },
        { y: 0.9, r: 0.1 },
        { y: 0.82, r: 0.096 },
        { y: 0.77, r: 0.094 },
        { y: 0.73, r: 0.092 },
        { y: 0.69, r: 0.09 },
        { y: 0.63, r: 0.088 },
        { y: 0.55, r: 0.084 },
        { y: 0.52, r: 0.06 },
      ],
      c.limbs,
      arm,
    );
    // Boxing glove: a big round mitt, a thumb and a cuff.
    const hand = L ? BONE.handL : BONE.handR;
    m.tube(
      x,
      0,
      [
        { y: 0.56, r: 0.09 },
        { y: 0.55, r: 0.104 },
        { y: 0.51, r: 0.108 },
        { y: 0.49, r: 0.095 },
      ],
      c.cuff,
      () => ({ a: hand, b: hand, w: 0 }),
    );
    m.ellipsoid([x, 0.42, 0.01], [0.118, 0.125, 0.125], c.glove, hand, { segments: 16 });
    m.ellipsoid([x - 0.075 * side, 0.46, 0.085], [0.045, 0.065, 0.05], c.glove, hand, {
      segments: 10,
      rings: 8,
    });

    const lx = 0.13 * side;
    const leg = joint(L ? BONE.thighL : BONE.thighR, L ? BONE.shinL : BONE.shinR, 0.335, 0.08);
    m.tube(
      lx,
      0,
      [
        { y: 0.68, r: 0.1 },
        { y: 0.62, r: 0.135 },
        { y: 0.52, r: 0.135 },
        { y: 0.42, r: 0.125 },
        { y: 0.37, r: 0.118 },
        { y: 0.33, r: 0.112 },
        { y: 0.28, r: 0.108 },
        { y: 0.2, r: 0.105 },
        { y: 0.1, r: 0.1 },
        { y: 0.05, r: 0.07 },
      ],
      c.limbs,
      leg,
    );
    m.ellipsoid([lx, 0.06, 0.05], [0.115, 0.075, 0.165], c.foot, L ? BONE.footL : BONE.footR, {
      segments: 16,
      power: 0.9,
    });

    const ear = L ? BONE.earL : BONE.earR;
    m.ellipsoid([0.31 * side, 1.69, -0.02], [0.135, 0.135, 0.08], c.ear, ear, { segments: 14 });
    m.ellipsoid([0.31 * side, 1.685, 0.04], [0.085, 0.085, 0.04], c.earInside, ear, {
      outline: false,
    });
  }

  // Head and face.
  m.ellipsoid(HEAD.center, HEAD.r, c.body, BONE.head, {
    segments: 28,
    rings: 20,
    power: HEAD.power,
  });
  const ink = { outline: false, segments: 12, rings: 8 };
  for (const side of [1, -1] as const) {
    const ex = 0.155 * side;
    m.ellipsoid([ex, 1.39, faceZ(ex, 1.39) - 0.004], [0.047, 0.056, 0.02], INK, BONE.eyes, ink);
    m.ellipsoid(
      [ex + 0.014, 1.412, faceZ(ex, 1.41) + 0.012],
      [0.014, 0.016, 0.008],
      [1, 1, 1],
      BONE.eyes,
      ink,
    );
    const kx = 0.275 * side;
    m.ellipsoid([kx, 1.27, faceZ(kx, 1.27) - 0.012], [0.078, 0.07, 0.022], c.cheek, BONE.head, {
      ...ink,
      tilt: -0.1 * side,
    });
    const brow = side === 1 ? BONE.browL : BONE.browR;
    m.ellipsoid([ex, 1.5, faceZ(ex, 1.5) - 0.002], [0.06, 0.016, 0.02], INK, brow, ink);
  }
  m.ellipsoid([0, 1.325, faceZ(0, 1.325) + 0.002], [0.034, 0.024, 0.024], INK, BONE.head, ink);
  m.ellipsoid([0, 1.26, faceZ(0, 1.26) - 0.006], [0.052, 0.06, 0.018], INK, BONE.mouth, ink);
  m.ellipsoid(
    [0, 1.242, faceZ(0, 1.24) + 0.002],
    [0.032, 0.03, 0.016],
    rgb('#F2768A'),
    BONE.mouth,
    ink,
  );
  if (c.bow) {
    for (const side of [1, -1]) {
      m.ellipsoid([0.075 * side, 1.03, 0.215], [0.07, 0.05, 0.035], c.bow, BONE.chest, {
        outline: false,
        tilt: 0.25 * side,
      });
    }
    m.ellipsoid([0, 1.03, 0.235], [0.03, 0.03, 0.03], c.bow, BONE.chest, { outline: false });
  }
  return m.build();
}
