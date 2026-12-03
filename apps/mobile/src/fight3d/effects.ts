import { FX_STRIDE } from './gl';
import { clamp, type Vec3 } from './math';

type Particle = {
  kind: 'streak' | 'puff' | 'ring' | 'star' | 'ember' | 'starlet' | 'shock';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  color: Vec3;
  alpha: number;
  /** 0 covers what is behind it, 1 only adds light to it. */
  glow: number;
  /** Metres per second squared, upwards. */
  rise: number;
};

/** How a blast looks: Dudu's is a ball of fire, Bubu's a burst of stars. */
export type OrbStyle = 'fire' | 'stars';
type Orb = {
  at: Vec3;
  /** The way it flies, or still while it is being gathered. */
  dir: Vec3;
  r: number;
  style: OrbStyle;
  power: number;
};

type Look = { halo: Vec3; mid: Vec3; hot: Vec3; core: Vec3 };
export const ORB_LOOK: Record<OrbStyle, Look> = {
  fire: {
    halo: [1, 0.3, 0.05],
    mid: [1, 0.33, 0.03],
    hot: [1, 0.64, 0.12],
    core: [1, 0.97, 0.75],
  },
  stars: {
    halo: [0.24, 0.4, 1],
    mid: [0.22, 0.4, 1],
    hot: [0.42, 0.78, 1],
    core: [1, 1, 1],
  },
};

const MAX_PARTICLES = 220;
const MAX_VERTICES = 9600;
const TRAIL = 14;

/** A swoosh behind a striking fist or foot. */
type Trail = { points: Vec3[]; ages: number[]; color: Vec3; width: number; life: number };

/** Sparks, dust, rings and swooshes, rebuilt every frame as see-through triangles. */
export class Effects {
  readonly data = new Float32Array(MAX_VERTICES * FX_STRIDE);
  count = 0;
  private particles: Particle[] = [];
  private orbs: Orb[] = [];
  private time = 0;
  /** How much of the next triangles is added light (see Particle.glow). */
  private glow = 0;
  /** A swoosh for each fighter's limb, then one for each fighter's blast. */
  private trails: Trail[] = [0, 1, 2, 3].map((i) => ({
    points: [],
    ages: [],
    color: [1, 1, 1] as Vec3,
    width: 0.14,
    life: i < 2 ? 0.16 : 0.3,
  }));
  private right: Vec3 = [1, 0, 0];
  private up: Vec3 = [0, 1, 0];

  private add(p: Partial<Particle> & Pick<Particle, 'kind' | 'x' | 'y' | 'z'>) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 0.3,
      size: 0.1,
      color: [1, 1, 1],
      alpha: 1,
      glow: 0,
      rise: 0,
      ...p,
    });
  }

  /** The flash where a blow lands; `power` is about 0.4 (jab) to 2 (finisher). */
  impact(at: Vec3, power: number, color: Vec3) {
    const [x, y, z] = at;
    this.add({ kind: 'star', x, y, z, life: 0.13 + power * 0.04, size: 0.2 + power * 0.2 });
    this.add({ kind: 'ring', x, y, z, life: 0.22, size: 0.35 + power * 0.4, color });
    const n = Math.round(5 + power * 8);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 2 - 0.7;
      const speed = (2 + Math.random() * 3.4) * (0.7 + power * 0.5);
      this.add({
        kind: 'streak',
        x,
        y,
        z,
        vx: Math.cos(a) * speed,
        vy: up * speed * 0.7,
        vz: Math.sin(a) * speed,
        life: 0.16 + Math.random() * 0.2,
        size: 0.035 + power * 0.02,
        color: i % 3 ? color : [1, 1, 1],
      });
    }
  }

  /** Energy held in the hands or flying: call it every frame while it is there. */
  orb(at: Vec3, dir: Vec3, r: number, style: OrbStyle, power: number) {
    this.orbs.push({ at, dir, r, style, power });
  }

  /** What a flying blast sheds behind it. */
  shed(at: Vec3, r: number, style: OrbStyle) {
    const look = ORB_LOOK[style];
    const a = Math.random() * Math.PI * 2;
    const k = r * (0.3 + Math.random() * 0.6);
    this.add({
      kind: style === 'fire' ? 'ember' : 'starlet',
      x: at[0] + this.right[0] * Math.cos(a) * k,
      y: Math.max(0.05, at[1] + Math.sin(a) * k),
      z: at[2] + this.right[2] * Math.cos(a) * k,
      vx: (Math.random() - 0.5) * 1.2,
      vy: (Math.random() - 0.3) * 1.2,
      vz: (Math.random() - 0.5) * 1.2,
      life: 0.28 + Math.random() * 0.3,
      size: style === 'fire' ? 0.06 + Math.random() * 0.07 : 0.05 + Math.random() * 0.06,
      color: Math.random() < 0.5 ? look.mid : look.hot,
      glow: 0.7,
      rise: style === 'fire' ? 2.2 : -0.6,
    });
  }

  /** A blast going off: light, a wave along the floor, and fire or stars everywhere. */
  burst(at: Vec3, style: OrbStyle, power: number) {
    const look = ORB_LOOK[style];
    const [x, y, z] = at;
    this.add({
      kind: 'ember',
      x,
      y,
      z,
      life: 0.2,
      size: 1.15 * power,
      color: look.core,
      glow: 0.8,
    });
    this.add({
      kind: 'ember',
      x,
      y,
      z,
      life: 0.34,
      size: 1.6 * power,
      color: look.halo,
      glow: 0.8,
    });
    this.add({ kind: 'star', x, y, z, life: 0.22, size: 0.75 * power, color: look.mid });
    this.add({ kind: 'ring', x, y, z, life: 0.36, size: 1.5 * power, color: look.hot, glow: 0.5 });
    this.add({
      kind: 'ring',
      x,
      y,
      z,
      life: 0.26,
      size: 0.95 * power,
      color: look.core,
      glow: 0.5,
    });
    this.add({ kind: 'shock', x, y: 0.03, z, life: 0.5, size: 2.3 * power, color: look.hot });
    const n = Math.round(34 * power);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 1.7 - 0.5;
      const speed = (1.6 + Math.random() * 4.6) * power;
      const bit = i % 3 === 0 ? 'streak' : style === 'fire' ? 'ember' : 'starlet';
      this.add({
        kind: bit,
        x,
        y,
        z,
        vx: Math.cos(a) * speed,
        vy: up * speed * 0.8,
        vz: Math.sin(a) * speed,
        life: 0.3 + Math.random() * 0.45,
        size: bit === 'streak' ? 0.05 : 0.07 + Math.random() * 0.1,
        color: [look.mid, look.hot, look.core][i % 3]!,
        glow: 0.6,
        rise: style === 'fire' ? 1.5 : -3,
      });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.add({
        kind: 'puff',
        x: x + Math.cos(a) * 0.3,
        y: 0.1,
        z: z + Math.sin(a) * 0.3,
        vx: Math.cos(a) * 3.4 * power,
        vy: 0.5,
        vz: Math.sin(a) * 3.4 * power,
        life: 0.5,
        size: 0.22,
        color: [0.97, 0.9, 0.78],
        alpha: 0.6,
      });
    }
  }

  /** The unlocked power twinkling around a glove. */
  twinkle(at: Vec3, style: OrbStyle) {
    const look = ORB_LOOK[style];
    const a = Math.random() * Math.PI * 2;
    this.add({
      kind: style === 'fire' ? 'ember' : 'starlet',
      x: at[0] + Math.cos(a) * 0.17,
      y: at[1] + (Math.random() - 0.5) * 0.24,
      z: at[2] + Math.sin(a) * 0.17,
      vy: 0.5 + Math.random() * 0.5,
      life: 0.3 + Math.random() * 0.25,
      size: 0.045 + Math.random() * 0.05,
      color: look.hot,
      glow: 0.6,
    });
  }

  ring(at: Vec3, size: number, color: Vec3, life = 0.35) {
    this.add({ kind: 'ring', x: at[0], y: at[1], z: at[2], life, size, color });
  }

  dust(x: number, z: number, n: number, spread: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = spread * (0.4 + Math.random() * 0.8);
      this.add({
        kind: 'puff',
        x: x + Math.cos(a) * 0.15,
        y: 0.08,
        z: z + Math.sin(a) * 0.15,
        vx: Math.cos(a) * v,
        vy: 0.3 + Math.random() * 0.5,
        vz: Math.sin(a) * v,
        life: 0.35 + Math.random() * 0.25,
        size: 0.1 + Math.random() * 0.1,
        color: [0.97, 0.9, 0.78],
        alpha: 0.75,
      });
    }
  }

  /** A glow rising around someone. */
  aura(x: number, y: number, z: number, color: Vec3, spread = 0.4) {
    const a = Math.random() * Math.PI * 2;
    this.add({
      kind: 'streak',
      x: x + Math.cos(a) * spread,
      y: y + Math.random() * 0.4,
      z: z + Math.sin(a) * spread,
      vy: 1.6 + Math.random() * 1.6,
      life: 0.35 + Math.random() * 0.25,
      size: 0.035,
      color,
      alpha: 0.9,
    });
  }

  /** Sparks drawn in towards a charging fist. */
  charge(at: Vec3, color: Vec3) {
    const a = Math.random() * Math.PI * 2;
    const b = Math.random() * Math.PI - Math.PI / 2;
    const r = 0.8;
    const dx = Math.cos(a) * Math.cos(b) * r;
    const dy = Math.sin(b) * r;
    const dz = Math.sin(a) * Math.cos(b) * r;
    this.add({
      kind: 'streak',
      x: at[0] + dx,
      y: Math.max(0.05, at[1] + dy),
      z: at[2] + dz,
      vx: -dx * 3.6,
      vy: -dy * 3.6,
      vz: -dz * 3.6,
      life: 0.26,
      size: 0.04,
      color,
    });
  }

  /** Adds a point to fighter `i`'s swoosh, or lets it fade when `at` is null. */
  trail(i: number, at: Vec3 | null, color: Vec3, width: number) {
    const t = this.trails[i]!;
    if (at) {
      t.points.push([at[0], at[1], at[2]]);
      t.ages.push(0);
      t.color = color;
      t.width = width;
      if (t.points.length > TRAIL) {
        t.points.shift();
        t.ages.shift();
      }
    }
  }

  /** Moves everything on and rebuilds the triangles, facing a camera at `eye`. */
  update(dt: number, eye: Vec3, right: Vec3, up: Vec3) {
    this.right = right;
    this.up = up;
    this.count = 0;
    this.time += dt;
    this.particles = this.particles.filter((p) => (p.age += dt) < p.life);
    for (const t of this.trails) this.drawTrail(t, dt, eye);
    for (const p of this.particles) {
      p.vy += p.rise * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const drag = Math.exp(-dt * (p.kind === 'puff' ? 5 : 3));
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      this.glow = p.glow;
      this.draw(p);
    }
    for (const orb of this.orbs) this.drawOrb(orb);
    this.orbs = [];
    this.glow = 0;
  }

  private vertex(x: number, y: number, z: number, c: Vec3, a: number) {
    if (this.count >= MAX_VERTICES) return;
    const o = this.count++ * FX_STRIDE;
    const d = this.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    // Colour already weighted by alpha, so light can be added without covering.
    d[o + 3] = c[0] * a;
    d[o + 4] = c[1] * a;
    d[o + 5] = c[2] * a;
    d[o + 6] = a * (1 - this.glow);
  }

  /** A point on the screen plane around a particle. */
  private around(
    p: { x: number; y: number; z: number },
    r: number,
    angle: number,
    c: Vec3,
    a: number,
  ) {
    const k = Math.cos(angle) * r;
    const l = Math.sin(angle) * r;
    this.vertex(
      p.x + this.right[0] * k + this.up[0] * l,
      p.y + this.right[1] * k + this.up[1] * l,
      p.z + this.right[2] * k + this.up[2] * l,
      c,
      a,
    );
  }

  private draw(p: Particle) {
    const k = p.age / p.life;
    switch (p.kind) {
      case 'star': {
        const r = p.size * (0.55 + 0.65 * Math.sqrt(k));
        const a = 1 - k * k;
        const n = 9;
        // White means the usual orange.
        const own = p.color[0] !== 1 || p.color[2] !== 1;
        const tip: Vec3 = own ? p.color : [1, 0.6, 0.15];
        const root: Vec3 = own ? p.color : [1, 0.86, 0.3];
        for (let i = 0; i < n; i++) {
          const at = (i / n) * Math.PI * 2 + p.x;
          const half = Math.PI / n;
          const long = i % 2 ? 1 : 0.72;
          this.vertex(p.x, p.y, p.z, [1, 1, 0.85], a);
          this.around(p, r * 0.42, at - half, root, a);
          this.around(p, r * long, at, tip, a);
          this.vertex(p.x, p.y, p.z, [1, 1, 0.85], a);
          this.around(p, r * long, at, tip, a);
          this.around(p, r * 0.42, at + half, root, a);
        }
        return;
      }
      case 'ring': {
        const r = p.size * (0.25 + 0.75 * Math.sqrt(k));
        const w = p.size * 0.16 * (1 - k);
        const a = (1 - k) * 0.9;
        const n = 22;
        for (let i = 0; i < n; i++) {
          const u = (i / n) * Math.PI * 2;
          const v = ((i + 1) / n) * Math.PI * 2;
          this.around(p, r, u, p.color, a);
          this.around(p, r, v, p.color, a);
          this.around(p, r - w, u, p.color, 0);
          this.around(p, r, v, p.color, a);
          this.around(p, r - w, v, p.color, 0);
          this.around(p, r - w, u, p.color, 0);
        }
        return;
      }
      case 'shock': {
        // A wave along the floor.
        const r = p.size * (0.15 + 0.85 * Math.sqrt(k));
        const w = p.size * 0.22 * (1 - k * 0.6);
        const a = (1 - k) * 0.85;
        this.flatRing(p.x, p.z, r, w, p.color, a);
        return;
      }
      case 'ember': {
        this.disc(p, p.size * (1 - k * 0.55), p.color, p.alpha * (1 - k * k), 10);
        return;
      }
      case 'starlet': {
        const r = p.size * (1 - k * 0.5) * 1.5;
        const a = p.alpha * (1 - k * k);
        this.starShape(p, r, 5, p.age * 6 + p.x * 9, p.color, a);
        return;
      }
      case 'puff': {
        const r = p.size * (0.6 + k * 1.1);
        const a = p.alpha * (1 - k);
        const n = 10;
        for (let i = 0; i < n; i++) {
          this.vertex(p.x, p.y, p.z, p.color, a);
          this.around(p, r, (i / n) * Math.PI * 2, p.color, 0);
          this.around(p, r, ((i + 1) / n) * Math.PI * 2, p.color, 0);
        }
        return;
      }
      case 'streak': {
        // Stretched along its way on the screen.
        const along = p.vx * this.right[0] + p.vy * this.right[1] + p.vz * this.right[2];
        const rise = p.vx * this.up[0] + p.vy * this.up[1] + p.vz * this.up[2];
        const angle = Math.atan2(rise, along);
        const long = p.size * 1.5 + Math.hypot(along, rise) * 0.045;
        const a = p.alpha * (1 - k * k);
        this.around(p, long, angle, p.color, a);
        this.around(p, p.size, angle + Math.PI / 2, p.color, a);
        this.around(p, p.size, angle - Math.PI / 2, p.color, a);
        this.around(p, long, angle + Math.PI, p.color, 0);
        this.around(p, p.size, angle + Math.PI / 2, p.color, a);
        this.around(p, p.size, angle - Math.PI / 2, p.color, a);
        return;
      }
    }
  }

  /** A soft round light: full in the middle, gone at the edge. */
  private disc(
    p: { x: number; y: number; z: number },
    r: number,
    c: Vec3,
    a: number,
    n: number,
    edge = 0,
  ) {
    for (let i = 0; i < n; i++) {
      this.vertex(p.x, p.y, p.z, c, a);
      this.around(p, r, (i / n) * Math.PI * 2, c, edge);
      this.around(p, r, ((i + 1) / n) * Math.PI * 2, c, edge);
    }
  }

  private starShape(
    p: { x: number; y: number; z: number },
    r: number,
    points: number,
    turn: number,
    c: Vec3,
    a: number,
    inner = 0.45,
  ) {
    const half = Math.PI / points;
    for (let i = 0; i < points; i++) {
      const at = turn + i * half * 2;
      this.vertex(p.x, p.y, p.z, [1, 1, 1], a);
      this.around(p, r * inner, at - half, c, a);
      this.around(p, r, at, c, a);
      this.vertex(p.x, p.y, p.z, [1, 1, 1], a);
      this.around(p, r, at, c, a);
      this.around(p, r * inner, at + half, c, a);
    }
  }

  /** A ring lying on the floor, fading inwards. */
  private flatRing(x: number, z: number, r: number, w: number, c: Vec3, a: number) {
    const n = 28;
    const inner = Math.max(0, r - w);
    for (let i = 0; i < n; i++) {
      const u = (i / n) * Math.PI * 2;
      const v = ((i + 1) / n) * Math.PI * 2;
      const put = (ang: number, k: number, al: number) =>
        this.vertex(x + Math.cos(ang) * k, 0.03, z + Math.sin(ang) * k, c, al);
      put(u, r, a);
      put(v, r, a);
      put(u, inner, 0);
      put(v, r, a);
      put(v, inner, 0);
      put(u, inner, 0);
    }
  }

  private drawOrb(o: Orb) {
    const look = ORB_LOOK[o.style];
    const [x, y, z] = o.at;
    const p = { x, y, z };
    const t = this.time;
    const pulse = 1 + Math.sin(t * 34) * 0.07;
    const r = o.r * pulse;
    const a = Math.min(1, 0.35 + o.power);
    // Its light on the floor.
    this.glow = 0.6;
    const n = 14;
    const floor = r * 3.2;
    for (let i = 0; i < n; i++) {
      const u = (i / n) * Math.PI * 2;
      const v = ((i + 1) / n) * Math.PI * 2;
      this.vertex(x, 0.03, z, look.halo, 0.5 * a);
      this.vertex(x + Math.cos(u) * floor, 0.03, z + Math.sin(u) * floor, look.halo, 0);
      this.vertex(x + Math.cos(v) * floor, 0.03, z + Math.sin(v) * floor, look.halo, 0);
    }
    this.disc(p, r * 2.7, look.halo, 0.55 * a, 20);
    // The way it moves across the screen: the tail points the other way.
    const { right, up } = this;
    const fx = o.dir[0] * right[0] + o.dir[1] * right[1] + o.dir[2] * right[2];
    const fy = o.dir[0] * up[0] + o.dir[1] * up[1] + o.dir[2] * up[2];
    const moving = Math.hypot(fx, fy);
    const back = Math.atan2(-fy, -fx);
    if (o.style === 'fire') {
      // Tongues of flame licking backwards (or up, while it is held).
      this.glow = 0.2;
      const way = moving > 0.05 ? back : Math.PI / 2;
      const long = moving > 0.05 ? 1.2 + moving * 1.9 : 0.9;
      for (let i = 0; i < 9; i++) {
        const off = (i - 4) / 4;
        const lick = 0.72 + 0.28 * Math.sin(t * 27 + i * 2.1);
        const root = way + off * 1.25;
        const tip = way + off * 0.42 + Math.sin(t * 19 + i) * 0.08;
        const reach = r * (1.1 + long * lick * (1 - Math.abs(off) * 0.55));
        this.around(p, r * 1.02, root - 0.3, look.mid, 0.9 * a);
        this.around(p, r * 1.02, root + 0.3, look.mid, 0.9 * a);
        this.around(p, reach, tip, look.halo, 0);
      }
      this.disc(p, r * 1.22, look.mid, 0.95 * a, 18, 0.25 * a);
      this.disc(p, r * 0.98, look.hot, a, 18, 0.1);
      this.glow = 0.1;
      this.disc(p, r * 0.66, look.core, a, 16, 0);
      return;
    }
    // Stars turning against each other, with small ones circling.
    this.glow = 0.2;
    if (moving > 0.05) {
      for (let i = 0; i < 5; i++) {
        const off = (i - 2) / 2;
        const reach = r * (1.6 + moving * 2.2 * (0.8 + 0.2 * Math.sin(t * 31 + i * 2)));
        this.around(p, r * 0.9, back + off * 1.1 - 0.22, look.mid, 0.8 * a);
        this.around(p, r * 0.9, back + off * 1.1 + 0.22, look.mid, 0.8 * a);
        this.around(p, reach * (1 - Math.abs(off) * 0.35), back + off * 0.2, look.halo, 0);
      }
    }
    this.starShape(p, r * 1.75, 8, t * 7, look.mid, 0.85 * a, 0.42);
    this.starShape(p, r * 1.35, 5, -t * 9, look.hot, a, 0.5);
    this.glow = 0.1;
    this.disc(p, r * 0.72, look.core, a, 16, 0.15);
    this.glow = 0.3;
    for (let i = 0; i < 3; i++) {
      const u = t * 11 + (i / 3) * Math.PI * 2;
      const q = {
        x: x + right[0] * Math.cos(u) * r * 1.7 + up[0] * Math.sin(u) * r * 0.9,
        y: y + right[1] * Math.cos(u) * r * 1.7 + up[1] * Math.sin(u) * r * 0.9,
        z: z + right[2] * Math.cos(u) * r * 1.7 + up[2] * Math.sin(u) * r * 0.9,
      };
      this.starShape(q, r * 0.42, 5, t * 12, look.hot, a);
    }
  }

  private drawTrail(t: Trail, dt: number, eye: Vec3) {
    for (let i = 0; i < t.ages.length; i++) t.ages[i]! += dt;
    while (t.ages.length && t.ages[0]! > t.life) {
      t.ages.shift();
      t.points.shift();
    }
    const n = t.points.length;
    if (n < 2) return;
    for (let i = 0; i < n - 1; i++) {
      const a = t.points[i]!;
      const b = t.points[i + 1]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = b[2] - a[2];
      // Skip the jump from one strike to the next.
      const step = Math.hypot(dx, dy, dz);
      if (step > 0.9 || step < 1e-4) continue;
      const ex = eye[0] - a[0];
      const ey = eye[1] - a[1];
      const ez = eye[2] - a[2];
      let nx = dy * ez - dz * ey;
      let ny = dz * ex - dx * ez;
      let nz = dx * ey - dy * ex;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const ka = clamp(1 - t.ages[i]! / t.life, 0, 1) * (i / n);
      const kb = clamp(1 - t.ages[i + 1]! / t.life, 0, 1) * ((i + 1) / n);
      const wa = t.width * ka;
      const wb = t.width * kb;
      const aa = ka * 0.75;
      const ab = kb * 0.75;
      this.vertex(a[0] + nx * wa, a[1] + ny * wa, a[2] + nz * wa, t.color, aa);
      this.vertex(a[0] - nx * wa, a[1] - ny * wa, a[2] - nz * wa, t.color, aa * 0.3);
      this.vertex(b[0] + nx * wb, b[1] + ny * wb, b[2] + nz * wb, t.color, ab);
      this.vertex(a[0] - nx * wa, a[1] - ny * wa, a[2] - nz * wa, t.color, aa * 0.3);
      this.vertex(b[0] - nx * wb, b[1] - ny * wb, b[2] - nz * wb, t.color, ab * 0.3);
      this.vertex(b[0] + nx * wb, b[1] + ny * wb, b[2] + nz * wb, t.color, ab);
    }
  }
}
