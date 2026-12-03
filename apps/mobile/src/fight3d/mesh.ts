import type { Vec3 } from './math';

/** Floats per vertex: position 3, normal 3, colour 3, bone A, bone B, weight of B, outline. */
export const STRIDE = 13;

export type SkinWeight = { a: number; b: number; w: number };
/** Which bones move a tube at a height. */
export type Skin = (y: number) => SkinWeight;

export const rigid = (bone: number): Skin => {
  const skin = { a: bone, b: bone, w: 0 };
  return () => skin;
};

/** One colour, or a colour for each place on the shape (stripes, patches). */
export type Paint = Vec3 | ((p: Vec3) => Vec3);

const paintAt = (paint: Paint, p: Vec3): Vec3 => (typeof paint === 'function' ? paint(p) : paint);

export type ShapeOptions = {
  /** Whether the shape gets a dark outline. Off for small details like eyes. */
  outline?: boolean;
  segments?: number;
  rings?: number;
  /** Below 1 gives a boxier, chunkier shape. */
  power?: number;
  /** Rotation about z, then about x, in radians. */
  tilt?: number;
  pitch?: number;
};

export type MeshData = { vertices: Float32Array; indices: Uint16Array };

/** Collects simple shapes into one mesh. */
export class MeshBuilder {
  private vertices: number[] = [];
  private indices: number[] = [];

  private get count() {
    return this.vertices.length / STRIDE;
  }

  ellipsoid(center: Vec3, r: Vec3, color: Paint, bone: number, opts: ShapeOptions = {}): this {
    const { outline = true, segments = 14, rings = 10, power = 1, tilt = 0, pitch = 0 } = opts;
    const start = this.count;
    const pow = (v: number) => Math.sign(v) * Math.abs(v) ** power;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const turn = (v: Vec3): Vec3 => {
      const x = v[0] * ct - v[1] * st;
      const y = v[0] * st + v[1] * ct;
      return [x, y * cp - v[2] * sp, y * sp + v[2] * cp];
    };
    const skin = rigid(bone)(0);
    for (let i = 0; i <= rings; i++) {
      const v = (i / rings) * Math.PI;
      for (let j = 0; j <= segments; j++) {
        const u = (j / segments) * Math.PI * 2;
        const ux = pow(Math.sin(v)) * pow(Math.cos(u));
        const uy = pow(Math.cos(v));
        const uz = pow(Math.sin(v)) * pow(Math.sin(u));
        const p = turn([ux * r[0], uy * r[1], uz * r[2]]);
        const nx = ux / r[0];
        const ny = uy / r[1];
        const nz = uz / r[2];
        const nl = Math.hypot(nx, ny, nz) || 1;
        const at: Vec3 = [center[0] + p[0], center[1] + p[1], center[2] + p[2]];
        this.vertex(at, turn([nx / nl, ny / nl, nz / nl]), paintAt(color, at), skin, outline);
      }
    }
    this.grid(start, rings, segments);
    return this;
  }

  /** A round, vertical tube through `profile` (top to bottom), closed at both ends. */
  tube(
    x: number,
    z: number,
    profile: readonly { y: number; r: number; rz?: number; x?: number; z?: number }[],
    color: Paint,
    skin: Skin,
    { outline = true, segments = 12 }: ShapeOptions = {},
  ): this {
    const start = this.count;
    const last = profile.length - 1;
    profile.forEach((k, i) => {
      const before = profile[Math.max(0, i - 1)]!;
      const after = profile[Math.min(last, i + 1)]!;
      // Wider below than above means the side faces up a little.
      const slope = (after.r - before.r) / (before.y - after.y || 1);
      const l = Math.hypot(1, slope);
      for (let j = 0; j <= segments; j++) {
        const u = (j / segments) * Math.PI * 2;
        const cx = Math.cos(u);
        const cz = Math.sin(u);
        const at: Vec3 = [x + (k.x ?? 0) + cx * k.r, k.y, z + (k.z ?? 0) + cz * (k.rz ?? k.r)];
        this.vertex(at, [cx / l, slope / l, cz / l], paintAt(color, at), skin(k.y), outline);
      }
    });
    this.grid(start, last, segments);
    for (const end of [0, last]) {
      const k = profile[end]!;
      const up = end === 0 ? 1 : -1;
      const tip = this.count;
      const at: Vec3 = [x + (k.x ?? 0), k.y + up * k.r * 0.25, z + (k.z ?? 0)];
      this.vertex(at, [0, up, 0], paintAt(color, at), skin(k.y), outline);
      const ring = start + end * (segments + 1);
      for (let j = 0; j < segments; j++) {
        if (up > 0) this.indices.push(tip, ring + j + 1, ring + j);
        else this.indices.push(tip, ring + j, ring + j + 1);
      }
    }
    return this;
  }

  /** A flat ring (or a disc, with inner 0) facing up. */
  ring(y: number, inner: number, outer: number, color: Vec3, segments = 48, edge = color): this {
    const start = this.count;
    const skin = rigid(0)(0);
    for (const r of [inner, outer]) {
      for (let j = 0; j <= segments; j++) {
        const u = (j / segments) * Math.PI * 2;
        const at: Vec3 = [Math.cos(u) * r, y, Math.sin(u) * r];
        this.vertex(at, [0, 1, 0], r === outer ? edge : color, skin, false);
      }
    }
    this.grid(start, 1, segments);
    return this;
  }

  build(): MeshData {
    if (this.count > 65535) throw new Error('Too many vertices');
    return {
      vertices: new Float32Array(this.vertices),
      indices: new Uint16Array(this.indices),
    };
  }

  private vertex(p: Vec3, n: Vec3, c: Vec3, skin: SkinWeight, outline: boolean) {
    this.vertices.push(
      p[0],
      p[1],
      p[2],
      n[0],
      n[1],
      n[2],
      c[0],
      c[1],
      c[2],
      skin.a,
      skin.b,
      skin.w,
      outline ? 1 : 0,
    );
  }

  private grid(start: number, rows: number, cols: number) {
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const a = start + i * (cols + 1) + j;
        const b = a + cols + 1;
        this.indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
}
