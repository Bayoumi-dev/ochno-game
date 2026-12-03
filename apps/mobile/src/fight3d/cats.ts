import type { Fighter } from '@ochno/fight';

import { BONE, faceZ, HEAD, INK, joint } from './character';
import { clamp, rgb, smooth, type Vec3 } from './math';
import { MeshBuilder, rigid, type MeshData, type Paint } from './mesh';

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** 1 inside an ellipse of half sizes 1, 0 outside, with a soft edge. */
const inside = (dx: number, dy: number, soft = 0.12) =>
  smooth(clamp((1 - Math.hypot(dx, dy)) / soft + 0.5, 0, 1));

type Look = {
  fur: Vec3;
  stripe: Vec3;
  /** Belly and muzzle. */
  pale: Vec3;
  earInside: Vec3;
  cheek: Vec3;
  glove: Vec3;
  cuff: Vec3;
  foot: Vec3;
  nose: Vec3;
  /** The dress: cloth and lace. */
  dress: { cloth: Vec3; lace: Vec3; ribbon: Vec3 } | null;
};

/** Cat, an orange tabby, hits like Dudu; Caty, cream with a pink dress, moves like Bubu. */
const LOOKS: Record<Fighter, Look> = {
  dudu: {
    fur: rgb('#F7B970'),
    stripe: rgb('#D98840'),
    pale: rgb('#FFF6EA'),
    earInside: rgb('#FBC3BC'),
    cheek: rgb('#F9A58F'),
    glove: rgb('#E8452B'),
    cuff: rgb('#FFE9D2'),
    foot: rgb('#FFF6EA'),
    nose: INK,
    dress: null,
  },
  bubu: {
    fur: rgb('#FDEBD9'),
    stripe: rgb('#F0CFB2'),
    pale: rgb('#FFF6EA'),
    earInside: rgb('#FBB7B8'),
    cheek: rgb('#FBB4B4'),
    glove: rgb('#3F7BF0'),
    cuff: rgb('#FFE36B'),
    foot: rgb('#FDEBD9'),
    nose: INK,
    dress: { cloth: rgb('#F59CA8'), lace: rgb('#FFE4E2'), ribbon: rgb('#F0808F') },
  },
};

export function buildCat(fighter: Fighter): MeshData {
  const c = LOOKS[fighter];
  const tabby = fighter === 'dudu';
  const m = new MeshBuilder();
  const torso = joint(BONE.chest, BONE.pelvis, 0.74, 0.16);

  // Body: the same soft pear as the bears, with a pale belly and stripes across the back.
  const body: Paint = (p) => {
    let color = c.fur;
    if (!tabby) return color;
    if (p[2] < -0.04) {
      for (const y of [0.92, 0.8, 0.68]) {
        color = mix(color, c.stripe, inside(p[0] / 0.2, (p[1] - y) / 0.033, 0.5));
      }
    }
    if (p[2] > 0) color = mix(color, c.pale, inside(p[0] / 0.175, (p[1] - 0.78) / 0.21));
    return color;
  };
  m.tube(
    0,
    0,
    [
      { y: 1.12, r: 0.1, rz: 0.1 },
      { y: 1.06, r: 0.2, rz: 0.17 },
      { y: 1.02, r: 0.232, rz: 0.195 },
      { y: 0.98, r: 0.255, rz: 0.215 },
      { y: 0.955, r: 0.263, rz: 0.222 },
      { y: 0.93, r: 0.271, rz: 0.23 },
      { y: 0.905, r: 0.278, rz: 0.238 },
      { y: 0.88, r: 0.285, rz: 0.245 },
      { y: 0.85, r: 0.291, rz: 0.251 },
      { y: 0.82, r: 0.296, rz: 0.257 },
      { y: 0.79, r: 0.301, rz: 0.263 },
      { y: 0.76, r: 0.305, rz: 0.268 },
      { y: 0.73, r: 0.305, rz: 0.268 },
      { y: 0.7, r: 0.304, rz: 0.268 },
      { y: 0.67, r: 0.302, rz: 0.267 },
      { y: 0.64, r: 0.3, rz: 0.265 },
      { y: 0.6, r: 0.283, rz: 0.251 },
      { y: 0.55, r: 0.255, rz: 0.23 },
      { y: 0.49, r: 0.15, rz: 0.14 },
    ],
    body,
    torso,
    { segments: 40 },
  );

  // Tail: up and out to the side, striped.
  const tail: [number, number, number, number][] = [
    [0.02, 0.6, -0.27, 0.07],
    [0.07, 0.58, -0.34, 0.072],
    [0.14, 0.58, -0.4, 0.074],
    [0.21, 0.62, -0.43, 0.076],
    [0.27, 0.69, -0.44, 0.078],
    [0.3, 0.77, -0.43, 0.079],
    [0.3, 0.85, -0.41, 0.077],
    [0.27, 0.92, -0.39, 0.07],
  ];
  const STEPS = 3;
  for (let k = 0; k <= (tail.length - 1) * STEPS; k++) {
    const i = Math.min(tail.length - 2, Math.floor(k / STEPS));
    const t = k / STEPS - i;
    const [x, y, z, r] = tail[i]!.map((v, n) => v + (tail[i + 1]![n]! - v) * t) as [
      number,
      number,
      number,
      number,
    ];
    m.ellipsoid([x, y, z], [r, r, r], k % 6 > 2 ? c.stripe : c.fur, BONE.pelvis, {
      segments: 12,
      rings: 9,
    });
  }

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
      c.fur,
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
      rigid(hand),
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
      c.fur,
      leg,
    );
    m.ellipsoid([lx, 0.06, 0.05], [0.115, 0.075, 0.165], c.foot, L ? BONE.footL : BONE.footR, {
      segments: 16,
      power: 0.9,
    });

    // Pointed ears, leaning out, pink inside.
    const ear = L ? BONE.earL : BONE.earR;
    const lean = (k: number) => 0.075 * k * side;
    m.tube(
      0.272 * side,
      -0.01,
      [
        { y: 1.925, r: 0.022, rz: 0.02, x: lean(1) },
        { y: 1.895, r: 0.055, rz: 0.04, x: lean(0.9) },
        { y: 1.83, r: 0.1, rz: 0.062, x: lean(0.65) },
        { y: 1.76, r: 0.135, rz: 0.078, x: lean(0.4) },
        { y: 1.69, r: 0.148, rz: 0.088, x: lean(0.12) },
        { y: 1.63, r: 0.13, rz: 0.085 },
      ],
      c.fur,
      rigid(ear),
      { segments: 18 },
    );
    m.tube(
      0.275 * side,
      0.045,
      [
        { y: 1.85, r: 0.015, rz: 0.012, x: lean(0.75) },
        { y: 1.82, r: 0.04, rz: 0.028, x: lean(0.65) },
        { y: 1.76, r: 0.075, rz: 0.042, x: lean(0.45) },
        { y: 1.69, r: 0.096, rz: 0.052, x: lean(0.2) },
        { y: 1.64, r: 0.1, rz: 0.055, x: lean(0.05) },
      ],
      c.earInside,
      rigid(ear),
      { outline: false, segments: 14 },
    );
  }

  // Head: three stripes on the forehead, more at the sides, and a pale muzzle.
  const [, hy] = HEAD.center;
  const head: Paint = (p) => {
    let color = c.fur;
    const x = p[0];
    const y = p[1];
    if (tabby && p[2] > 0) {
      // The whole lower face: white from cheek to cheek, up to between the eyes.
      color = mix(color, c.pale, inside(x / 0.34, (y - 1.17) / 0.2, 0.25));
    }
    const strong = tabby ? 1 : 0.7;
    const top = p[2] > -0.05 ? 1 : 0;
    for (const sx of [-0.115, 0, 0.115]) {
      if (!tabby && sx > 0) continue;
      const lean = sx * 0.25 * (1.7 - y);
      color = mix(
        color,
        c.stripe,
        strong * top * inside((x - sx - lean) / 0.034, (y - 1.69) / 0.115, 0.5),
      );
    }
    if (tabby) {
      // Stripes on the back of the head and at its sides.
      for (const sx of [-0.13, 0, 0.13]) {
        if (p[2] < -0.05) {
          color = mix(color, c.stripe, inside((x - sx) / 0.036, (y - 1.66) / 0.1, 0.5));
        }
      }
      for (const sy of [hy + 0.06, hy - 0.06]) {
        const round = Math.atan2(p[2] + 0.06, Math.abs(x));
        color = mix(color, c.stripe, inside(round / 0.34, (y - sy) / 0.03, 0.5) * 0.9);
      }
    }
    return color;
  };
  m.ellipsoid(HEAD.center, HEAD.r, head, BONE.head, {
    segments: 72,
    rings: 60,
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
    m.ellipsoid([kx, 1.275, faceZ(kx, 1.275) - 0.012], [0.075, 0.058, 0.022], c.cheek, BONE.head, {
      ...ink,
      tilt: -0.1 * side,
    });
    // Whiskers.
    for (const [wy, tilt] of [
      [1.315, 0.12],
      [1.245, -0.16],
    ] as const) {
      m.ellipsoid([0.425 * side, wy, 0.15], [0.085, 0.0095, 0.0095], INK, BONE.head, {
        ...ink,
        segments: 8,
        tilt: tilt * side,
      });
    }
    const brow = side === 1 ? BONE.browL : BONE.browR;
    m.ellipsoid([ex, 1.5, faceZ(ex, 1.5) - 0.002], [0.06, 0.016, 0.02], INK, brow, ink);
    // The cat's smile: a little curve on each side of the nose.
    for (let k = 0; k <= 4; k++) {
      const a = (k / 4) * Math.PI;
      const sx = (0.032 - Math.cos(a) * 0.032) * side;
      const sy = 1.306 - Math.sin(a) * 0.02;
      m.ellipsoid([sx, sy, faceZ(sx, sy)], [0.0115, 0.0095, 0.011], INK, BONE.head, {
        outline: false,
        segments: 8,
        rings: 6,
      });
    }
  }
  m.ellipsoid([0, 1.332, faceZ(0, 1.332) + 0.002], [0.03, 0.02, 0.022], c.nose, BONE.head, ink);
  m.ellipsoid([0, 1.255, faceZ(0, 1.255) - 0.006], [0.046, 0.056, 0.018], INK, BONE.mouth, ink);
  m.ellipsoid(
    [0, 1.24, faceZ(0, 1.24) + 0.002],
    [0.03, 0.032, 0.016],
    rgb('#F2768A'),
    BONE.mouth,
    ink,
  );

  if (c.dress) {
    const { cloth, lace, ribbon } = c.dress;
    m.tube(
      0,
      0,
      [
        { y: 1.0, r: 0.25, rz: 0.213 },
        { y: 0.94, r: 0.282, rz: 0.242 },
        { y: 0.86, r: 0.305, rz: 0.264 },
        { y: 0.77, r: 0.322, rz: 0.284 },
        { y: 0.68, r: 0.344, rz: 0.307 },
        { y: 0.6, r: 0.366, rz: 0.33 },
        { y: 0.53, r: 0.38, rz: 0.344 },
        { y: 0.5, r: 0.372, rz: 0.336 },
        { y: 0.5, r: 0.3, rz: 0.27 },
      ],
      cloth,
      torso,
      { segments: 32 },
    );
    const ring = (
      n: number,
      y: number,
      rx: number,
      rz: number,
      r: Vec3,
      color: Vec3,
      bone: number,
    ) => {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        m.ellipsoid([Math.cos(a) * rx, y, Math.sin(a) * rz], r, color, bone, {
          segments: 10,
          rings: 7,
        });
      }
    };
    // A scalloped hem and a lace collar.
    ring(14, 0.505, 0.346, 0.31, [0.082, 0.05, 0.085], cloth, BONE.pelvis);
    ring(14, 1.005, 0.225, 0.19, [0.06, 0.036, 0.06], lace, BONE.chest);
    // The bow, beside her left ear.
    const at: Vec3 = [0.2, 1.735, 0.17];
    for (const side of [1, -1]) {
      m.ellipsoid(
        [at[0] + 0.115 * side, at[1] - 0.035 * side, at[2]],
        [0.105, 0.085, 0.055],
        ribbon,
        BONE.head,
        { segments: 16, tilt: -0.3 + 0.25 * side },
      );
    }
    m.ellipsoid([at[0], at[1], at[2] + 0.02], [0.05, 0.052, 0.055], cloth, BONE.head, {
      segments: 12,
    });
  }
  return m.build();
}
