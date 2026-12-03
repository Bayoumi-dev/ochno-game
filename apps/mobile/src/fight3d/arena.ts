import { rgb, type Vec3 } from './math';
import { MeshBuilder, rigid, type MeshData } from './mesh';

/** The sky behind everything, and what the distance fades into. */
export const SKY_TOP = rgb('#7CC4F5');
export const SKY_LOW = rgb('#FFE7D6');
export const FLOOR = rgb('#F2D3A7');
/** Shadows on the floor are drawn solid, so they must match the floor's own shade. */
export const FLOOR_SHADOW = rgb('#CBA67C');

const GRASS = rgb('#8ED07A');
const GRASS_FAR = rgb('#B9E0A0');

/** A cheap repeatable scatter. */
function scatter(i: number): number {
  const v = Math.sin(i * 127.1 + 31.7) * 43758.5453;
  return v - Math.floor(v);
}

/** The park: a round wooden ring on a meadow, with stones, trees, hills and clouds. */
export function buildArena(radius: number): MeshData {
  const m = new MeshBuilder();
  m.ring(-0.03, radius + 1, 24, GRASS, 48, GRASS_FAR);
  m.ring(-0.03, 24, 90, GRASS_FAR, 32, SKY_LOW);
  m.ring(0, 0, radius + 0.9, FLOOR, 56);
  // Rings and spokes painted on the floor, to read distance by.
  m.ring(0.004, radius - 0.1, radius + 0.02, rgb('#E39A6B'), 56);
  m.ring(0.004, 2.1, 2.18, rgb('#E8B98A'), 40);
  m.ring(0.004, 4.4, 4.46, rgb('#E8C79B'), 48);
  m.ring(-0.02, radius + 0.9, radius + 1.25, rgb('#C98A5E'), 56);

  // A low wall of round stones around it.
  const stones = 48;
  for (let i = 0; i < stones; i++) {
    const a = (i / stones) * Math.PI * 2;
    const r = radius + 1.18;
    const size = 0.2 + scatter(i) * 0.09;
    const tone: Vec3 = i % 3 === 0 ? rgb('#E8E0D4') : i % 3 === 1 ? rgb('#D5CABB') : rgb('#F3EDE3');
    m.ellipsoid([Math.cos(a) * r, 0.1, Math.sin(a) * r], [size * 1.35, size, size], tone, 0, {
      segments: 9,
      rings: 6,
      outline: true,
    });
  }

  // Trees, far enough out never to get between the camera and the fight.
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + scatter(i) * 0.2;
    const r = 18.5 + scatter(i + 50) * 7;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const s = 1 + scatter(i + 99) * 0.6;
    m.tube(
      x,
      z,
      [
        { y: 2.2 * s, r: 0.16 * s },
        { y: 0, r: 0.28 * s },
      ],
      rgb('#A06A48'),
      rigid(0),
      { segments: 7 },
    );
    const leaf = i % 4 === 0 ? rgb('#FFB7C6') : i % 2 === 0 ? rgb('#5DB46A') : rgb('#74C47A');
    const opts = { segments: 10, rings: 8 };
    m.ellipsoid([x, 2.7 * s, z], [1.25 * s, 1.1 * s, 1.25 * s], leaf, 0, opts);
    m.ellipsoid([x + 0.6 * s, 2.3 * s, z + 0.3], [0.8 * s, 0.7 * s, 0.8 * s], leaf, 0, opts);
    m.ellipsoid([x - 0.6 * s, 2.35 * s, z - 0.2], [0.85 * s, 0.75 * s, 0.8 * s], leaf, 0, opts);
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const r = 46 + scatter(i + 7) * 10;
    const wide = 11 + scatter(i + 3) * 7;
    const tone = i % 2 ? rgb('#A5D794') : rgb('#97CE8B');
    m.ellipsoid(
      [Math.cos(a) * r, -1, Math.sin(a) * r],
      [wide, 4 + scatter(i) * 3.5, wide],
      tone,
      0,
      {
        segments: 14,
        rings: 8,
        outline: false,
      },
    );
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.1;
    const x = Math.cos(a) * 60;
    const z = Math.sin(a) * 60;
    const y = 14 + scatter(i + 20) * 8;
    const opts = { segments: 10, rings: 7, outline: false };
    const white = rgb('#FFFFFF');
    m.ellipsoid([x, y, z], [6, 2, 6], white, 0, opts);
    m.ellipsoid([x + 3, y + 1, z + 2], [3.6, 2, 3.6], white, 0, opts);
    m.ellipsoid([x - 3.4, y + 0.4, z - 2], [3.4, 1.6, 3.4], white, 0, opts);
  }
  // Flowers in the grass.
  for (let i = 0; i < 46; i++) {
    const a = scatter(i + 200) * Math.PI * 2;
    const r = radius + 2 + scatter(i + 300) * 6;
    const tone = [rgb('#FFFFFF'), rgb('#FFD45E'), rgb('#FF9BB3')][i % 3]!;
    m.ellipsoid([Math.cos(a) * r, 0.05, Math.sin(a) * r], [0.09, 0.07, 0.09], tone, 0, {
      segments: 6,
      rings: 4,
      outline: false,
    });
  }
  return m.build();
}
