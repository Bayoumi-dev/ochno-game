import {
  FIGHT_RULES,
  hasBlast,
  MOVES,
  movePhase,
  SHOT_RELEASE,
  strikePoint,
  type FighterState,
  type FightEvent,
  type FightState,
  type MoveId,
} from '@ochno/fight';

import type { Cast } from '@/components/fight/sprites';

import { Animator } from './animator';
import { buildArena, FLOOR_SHADOW, SKY_LOW, SKY_TOP } from './arena';
import { buildCat } from './cats';
import { BONE_COUNT, buildCharacter, INK } from './character';
import { Effects, ORB_LOOK, type OrbStyle } from './effects';
import {
  bodyProgram,
  fxBuffer,
  fxProgram,
  FX_STRIDE,
  skyProgram,
  skyQuad,
  uploadMesh,
  type GL,
  type Mesh,
  type Program,
} from './gl';
import {
  clamp,
  compose,
  damp,
  lerp,
  lookAt,
  mat4,
  multiply,
  perspective,
  wrapAngle,
  type Vec3,
} from './math';

const LIGHT: Vec3 = (() => {
  const v: Vec3 = [0.42, 0.82, 0.38];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();
const SHADE: Vec3 = [0.8, 0.72, 0.78];
const GOLD: Vec3 = [1, 0.8, 0.2];
const CYAN: Vec3 = [0.35, 0.9, 1];
const WHITE: Vec3 = [1, 1, 1];
const GLOW: Record<FighterState['fighter'], Vec3> = { dudu: [1, 0.5, 0.15], bubu: [0.45, 0.7, 1] };
const STYLE: Record<FighterState['fighter'], OrbStyle> = { dudu: 'fire', bubu: 'stars' };
const styleOf = (move: MoveId): OrbStyle => (move === 'blastDudu' ? 'fire' : 'stars');
const FOV = 0.62;

const NIGHT: Vec3 = [0.1, 0.08, 0.24];
const darker = (c: Vec3, k: number): Vec3 => [
  lerp(c[0], NIGHT[0], k),
  lerp(c[1], NIGHT[1], k),
  lerp(c[2], NIGHT[2], k),
];

type Body = {
  animator: Animator;
  mesh: Mesh;
  model: Float32Array;
  x: number;
  y: number;
  z: number;
  facing: number;
  /** Flash when hit, fading. */
  flash: number;
  flashColor: Vec3;
  /** Where the body was drawn minus where the rules have it, fading out (online fixes). */
  offX: number;
  offZ: number;
};

/** Draws a fight: the arena, the two fighters, the effects and the camera. */
export class FightScene {
  /** A running foot touched the ground. */
  onStep: ((i: number, speed: number) => void) | null = null;
  /** Which fighter the camera keeps on the left. */
  me = 0;
  /** The direction the camera looks, as an angle: right on screen is (cos, -sin) in (x, z). */
  cameraYaw = 0;
  private readonly body: Program;
  private readonly fx: Program;
  private readonly sky: Program;
  private readonly arena: Mesh;
  private readonly quad: Mesh;
  private readonly buffer: ReturnType<typeof fxBuffer>;
  private readonly still = new Float32Array(BONE_COUNT * 16);
  private readonly identity = mat4();
  private readonly proj = mat4();
  private readonly view = mat4();
  private readonly viewProj = mat4();
  private readonly effects = new Effects();
  private readonly meshes: Record<FighterState['fighter'], Mesh>;
  private bodies: [Body, Body] | null = null;
  private readonly eye: Vec3 = [0, 2, 8];
  private readonly look: Vec3 = [0, 0.9, 0];
  private camera = { yaw: 0, dist: 7, x: 0, z: 0, y: 0.9, ready: false };
  private shake = 0;
  private time = 0;
  private koZoom = 0;
  /** The arena darkens (0..1) while a blast or finisher is out, so its light stands out. */
  private dim = 0;

  constructor(
    private readonly gl: GL,
    private width: number,
    private height: number,
    cast: Cast = 'bears',
  ) {
    for (let i = 0; i < BONE_COUNT; i++) this.still.set(this.identity, i * 16);
    this.body = bodyProgram(gl);
    this.fx = fxProgram(gl);
    this.sky = skyProgram(gl);
    this.arena = uploadMesh(gl, buildArena(FIGHT_RULES.arenaRadius));
    const build = cast === 'cats' ? buildCat : buildCharacter;
    this.meshes = {
      dudu: uploadMesh(gl, build('dudu')),
      bubu: uploadMesh(gl, build('bubu')),
    };
    this.quad = skyQuad(gl);
    this.buffer = fxBuffer(gl, this.effects.data.length / FX_STRIDE);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(SKY_LOW[0], SKY_LOW[1], SKY_LOW[2], 1);
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  /** The rules were corrected from (x, z) elsewhere: glide there instead of jumping. */
  nudge(i: number, dx: number, dz: number) {
    const b = this.bodies?.[i];
    if (!b || Math.hypot(dx, dz) > 1.6) return;
    b.offX = clamp(b.offX + dx, -1.2, 1.2);
    b.offZ = clamp(b.offZ + dz, -1.2, 1.2);
  }

  /** Sparks, shakes and flashes for what just happened. */
  handle(events: readonly FightEvent[], state: FightState) {
    if (!this.bodies) return;
    for (const e of events) {
      switch (e.type) {
        case 'hit': {
          const blast = MOVES[e.move].shot !== undefined;
          if (blast) {
            const style = styleOf(e.move);
            this.effects.burst([e.at.x, e.at.y + 0.2, e.at.z], style, e.ko ? 1.3 : 1);
            this.flash(1 - e.who, ORB_LOOK[style].hot, 1);
            this.shake = Math.max(this.shake, e.ko ? 0.36 : 0.24);
            if (e.ko) this.koZoom = 1.3;
            break;
          }
          const heavy = clamp(MOVES[e.move].hitstop / 8, 0.4, 2.1);
          const color: Vec3 = heavy > 1 ? [1, 0.55, 0.15] : GOLD;
          this.effects.impact([e.at.x, e.at.y, e.at.z], e.ko ? 2.2 : heavy, color);
          this.flash(1 - e.who, WHITE, e.ko ? 1 : 0.35 + heavy * 0.3);
          this.shake = Math.max(this.shake, e.ko ? 0.3 : heavy * 0.1);
          if (e.ko) this.koZoom = 1.3;
          break;
        }
        case 'charged': {
          const f = state.fighters[e.who]!;
          const look = ORB_LOOK[STYLE[f.fighter]];
          this.effects.ring([f.x, 0.9, f.z], 1.3, look.hot, 0.45);
          this.effects.ring([f.x, 0.9, f.z], 0.8, look.core, 0.3);
          this.flash(e.who, look.hot, 0.8);
          break;
        }
        case 'shot': {
          const look = ORB_LOOK[styleOf(e.move)];
          this.effects.ring([e.at.x, e.at.y, e.at.z], 1.1, look.core, 0.28);
          this.effects.ring([e.at.x, e.at.y, e.at.z], 0.7, look.hot, 0.36);
          this.effects.impact([e.at.x, e.at.y, e.at.z], 0.9, look.hot);
          const f = state.fighters[e.who]!;
          this.effects.dust(f.x, f.z, 8, 1.6);
          this.shake = Math.max(this.shake, 0.1);
          break;
        }
        case 'shotEnd':
          this.effects.burst([e.at.x, e.at.y, e.at.z], styleOf(e.move), e.clash ? 1.2 : 0.5);
          if (e.clash) this.shake = Math.max(this.shake, 0.2);
          break;
        case 'block':
          if (MOVES[e.move].shot) {
            this.effects.burst([e.at.x, e.at.y + 0.2, e.at.z], styleOf(e.move), 0.6);
            this.shake = Math.max(this.shake, 0.1);
          }
          this.effects.ring([e.at.x, e.at.y, e.at.z], 0.5, [0.45, 0.7, 1], 0.24);
          this.effects.impact([e.at.x, e.at.y, e.at.z], 0.25, [0.6, 0.8, 1]);
          this.shake = Math.max(this.shake, 0.03);
          break;
        case 'parry':
          this.effects.ring([e.at.x, e.at.y, e.at.z], 1.2, GOLD, 0.4);
          this.effects.ring([e.at.x, e.at.y, e.at.z], 0.7, WHITE, 0.3);
          this.flash(e.who, GOLD, 0.6);
          this.shake = Math.max(this.shake, 0.08);
          break;
        case 'guardBreak':
          this.effects.impact([e.at.x, e.at.y, e.at.z], 1.4, [0.5, 0.7, 1]);
          this.shake = Math.max(this.shake, 0.14);
          break;
        case 'evade':
          this.flash(e.who, CYAN, 0.5);
          break;
        case 'boost': {
          const f = state.fighters[e.who]!;
          this.effects.ring([f.x, 0.7, f.z], 1.5, CYAN, 0.45);
          this.flash(e.who, CYAN, 0.8);
          break;
        }
        case 'dodge':
        case 'jump': {
          const f = state.fighters[e.who]!;
          this.effects.dust(f.x, f.z, 5, 1.1);
          break;
        }
        case 'land': {
          const f = state.fighters[e.who]!;
          this.effects.dust(f.x, f.z, e.hard ? 14 : 5, e.hard ? 2.2 : 1);
          if (e.hard) this.shake = Math.max(this.shake, 0.07);
          break;
        }
        case 'roundStarting':
          this.camera.ready = false;
          this.koZoom = 0;
          for (const b of this.bodies) b.offX = b.offZ = 0;
          break;
        default:
          break;
      }
    }
  }

  /** Draws the moment `alpha` (0..1) of the way from `prev` to `cur`. */
  render(prev: FightState, cur: FightState, alpha: number, dt: number) {
    this.time += dt;
    this.bodies ??= [this.newBody(cur.fighters[0]), this.newBody(cur.fighters[1])];
    for (let i = 0; i < 2; i++) this.moveBody(i, prev.fighters[i]!, cur.fighters[i]!, alpha, dt);
    this.shots(prev, cur, alpha, dt);
    this.moveCamera(cur, dt);
    this.draw(cur);
  }

  private newBody(f: FighterState): Body {
    return {
      animator: new Animator(),
      mesh: this.meshes[f.fighter],
      model: mat4(),
      x: f.x,
      y: f.y,
      z: f.z,
      facing: f.facing,
      flash: 0,
      flashColor: WHITE,
      offX: 0,
      offZ: 0,
    };
  }

  private flash(i: number, color: Vec3, amount: number) {
    const b = this.bodies?.[i];
    if (!b) return;
    b.flash = Math.max(b.flash, amount);
    b.flashColor = color;
  }

  private moveBody(i: number, p: FighterState, f: FighterState, alpha: number, dt: number) {
    const b = this.bodies![i]!;
    b.mesh = this.meshes[f.fighter];
    const far = Math.hypot(f.x - p.x, f.z - p.z) > 1.2;
    const k = far ? 1 : alpha;
    const fade = Math.exp(-dt * 11);
    b.offX *= fade;
    b.offZ *= fade;
    b.x = lerp(p.x, f.x, k) + b.offX;
    b.y = lerp(p.y, f.y, k);
    b.z = lerp(p.z, f.z, k) + b.offZ;
    // Attacks keep the exact angle their hit is worked out with.
    b.facing = wrapAngle(p.facing + wrapAngle(f.facing - p.facing) * k);
    b.flash = Math.max(0, b.flash - dt * 5.5);
    // Frozen at the contact: the one who was hit shivers.
    const hurt = f.action === 'hitstun' || f.action === 'launched' || f.action === 'blockstun';
    if (f.hitstop > 0 && hurt) {
      const j = Math.sin(this.time * 95) * 0.035;
      b.x += Math.cos(b.facing) * j;
      b.z -= Math.sin(b.facing) * j;
    }
    const same = p.action === f.action && p.serial === f.serial && p.t <= f.t;
    const t = same ? lerp(p.t, f.t, alpha) : f.t * alpha;
    const away = this.camera.yaw + Math.PI;
    const left = Math.sin(away) * Math.cos(b.facing) - Math.cos(away) * Math.sin(b.facing);
    b.animator.update(f, t, b, dt, clamp(left * 1.6, -1, 1));
    compose(b.model, b.x, b.y, b.z, b.facing, 0, 0);
    const stepped = b.animator.takeStep();
    if (stepped > 2.2) this.onStep?.(i, stepped);
    this.bodyEffects(i, f, t, dt);
  }

  /** The blasts in flight. */
  private shots(prev: FightState, cur: FightState, alpha: number, dt: number) {
    for (const shot of cur.shots) {
      const was = prev.shots.find((o) => o.owner === shot.owner && o.serial === shot.serial);
      const k = was ? alpha : 1;
      const from = was ?? shot;
      const at: Vec3 = [lerp(from.x, shot.x, k), lerp(from.y, shot.y, k), lerp(from.z, shot.z, k)];
      const speed = Math.hypot(shot.vx, shot.vz) || 1;
      const dir: Vec3 = [shot.vx / speed, 0, shot.vz / speed];
      const style = styleOf(shot.move);
      const r = MOVES[shot.move].shot!.radius;
      this.effects.orb(at, dir, r, style, 1);
      this.effects.trail(2 + shot.owner, at, ORB_LOOK[style].mid, r * 1.15);
      const n = dt * 75;
      for (let i = 0; i < n; i++)
        if (i + 1 <= n || Math.random() < n - i) this.effects.shed(at, r, style);
    }
  }

  private bodyEffects(i: number, f: FighterState, t: number, dt: number) {
    const b = this.bodies![i]!;
    if (f.action === 'attack' && f.move) {
      const spec = MOVES[f.move];
      const p = movePhase(f, t);
      const at = strikePoint({ ...f, x: b.x, y: b.y, z: b.z, facing: b.facing }, t);
      const tip: Vec3 = [at.x, at.y, at.z];
      if (spec.shot) {
        const look = ORB_LOOK[STYLE[f.fighter]];
        const style = STYLE[f.fighter];
        if (t < f.startup + SHOT_RELEASE) {
          // The power gathers between the gloves, until it leaves them.
          const k = clamp(p / 0.9, 0, 1);
          const ahead = f.fighter === 'dudu' ? 0.14 : 0.1;
          const held: Vec3 = [
            tip[0] + Math.sin(b.facing) * ahead,
            tip[1] + 0.02,
            tip[2] + Math.cos(b.facing) * ahead,
          ];
          this.effects.orb(held, [0, 0, 0], spec.shot.radius * (0.15 + 0.8 * k * k), style, k);
          for (let n = 0; n < 2; n++) this.effects.charge(held, n ? look.hot : look.mid);
          if (Math.random() < dt * 22) this.effects.aura(b.x, 0, b.z, look.hot, 0.5);
          b.flashColor = look.hot;
          b.flash = Math.max(b.flash, k * 0.34 * (0.7 + 0.3 * Math.sin(t * 1.1)));
        } else if (p < 2.1) {
          this.effects.trail(i, tip, look.hot, 0.2);
        }
      } else if (p > 0.72 && p < 2.15) {
        const color = spec.armored ? GLOW[f.fighter] : f.boost > 0 ? CYAN : WHITE;
        this.effects.trail(i, tip, color, spec.armored ? 0.3 : 0.1 + spec.damage * 0.006);
      }
      if (spec.armored && p < 1) {
        // The big wind-up glows brighter and brighter.
        for (let n = 0; n < 2; n++) this.effects.charge(tip, GLOW[f.fighter]);
        if (Math.random() < dt * 14) this.effects.aura(b.x, 0, b.z, GLOW[f.fighter], 0.5);
        b.flashColor = GLOW[f.fighter];
        b.flash = Math.max(b.flash, (0.12 + p * 0.3) * (0.6 + 0.4 * Math.sin(t * 0.9)));
      }
    }
    if (hasBlast(f) && f.hp > 0 && Math.random() < dt * 24) {
      // Unlocked: it shows at the right glove.
      const tip = b.animator.skeleton.tips.handR;
      const m = b.model;
      const put = (k: number) =>
        m[k]! * tip[0] + m[4 + k]! * tip[1] + m[8 + k]! * tip[2] + m[12 + k]!;
      this.effects.twinkle([put(0), put(1), put(2)], STYLE[f.fighter]);
    }
    if (f.boost > 0 && Math.random() < dt * 34) this.effects.aura(b.x, b.y, b.z, CYAN);
    if (f.running && Math.random() < dt * 16) this.effects.dust(b.x, b.z, 1, 0.5);
  }

  private moveCamera(s: FightState, dt: number) {
    const a = this.bodies![this.me]!;
    const b = this.bodies![1 - this.me]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const sep = Math.hypot(dx, dz);
    const c = this.camera;
    // Look across the line between the fighters, with "me" on the left.
    let yaw = c.yaw;
    if (sep > 0.3) yaw = Math.atan2(dx, dz) + Math.PI / 2;
    const aspect = this.width / this.height;
    const wide = Math.min(1, aspect / 1.9);
    const high = Math.max(a.y, b.y);
    let dist =
      (4.0 + Math.max(0, sep - 0.9) * 0.62 + Math.max(0, sep - 2.2) * 0.22 + high * 1.1) / wide;
    const finisher = s.fighters.some(
      (f) =>
        f.action === 'attack' &&
        f.move &&
        (MOVES[f.move].armored || MOVES[f.move].shot) &&
        f.t < f.startup,
    );
    if (finisher) dist *= 0.92;
    const dark = finisher || s.shots.some((shot) => !shot.spent) ? 1 : 0;
    this.dim += (dark - this.dim) * damp(dark > this.dim ? 9 : 4, dt);
    this.koZoom = Math.max(0, this.koZoom - dt);
    if (this.koZoom > 0) dist *= 0.86;
    const x = (a.x + b.x) / 2;
    const z = (a.z + b.z) / 2;
    const y = 0.92 + high * 0.5;
    if (!c.ready) {
      Object.assign(c, { yaw, dist: dist * 1.5, x, z, y, ready: true });
    }
    const turn = wrapAngle(yaw - c.yaw);
    c.yaw = wrapAngle(c.yaw + turn * damp(sep < 1.4 ? 2.6 : 4, dt));
    c.dist += (dist - c.dist) * damp(dist > c.dist ? 5 : 2.4, dt);
    c.x += (x - c.x) * damp(7, dt);
    c.z += (z - c.z) * damp(7, dt);
    c.y += (y - c.y) * damp(9, dt);
    this.cameraYaw = c.yaw;

    this.shake = Math.max(0, this.shake - dt * 0.75);
    const j = this.shake;
    const jx = Math.sin(this.time * 71) * j;
    const jy = Math.sin(this.time * 57 + 1) * j;
    const back = c.yaw + Math.PI;
    this.look[0] = c.x;
    this.look[1] = c.y + jy * 0.5;
    this.look[2] = c.z;
    this.eye[0] = c.x + Math.sin(back) * c.dist + Math.cos(c.yaw) * jx;
    this.eye[1] = c.y + 0.62 + c.dist * 0.13 + jy;
    this.eye[2] = c.z + Math.cos(back) * c.dist - Math.sin(c.yaw) * jx;
    perspective(this.proj, FOV, aspect, 0.3, 160);
    // The buttons cover the right side: keep the fight a little left of the middle.
    if (aspect > 1.4) this.proj[8] = 0.19;
    lookAt(this.view, this.eye, this.look);
    multiply(this.viewProj, this.proj, this.view);
    const v = this.view;
    this.effects.update(dt, this.eye, [v[0]!, v[4]!, v[8]!], [v[1]!, v[5]!, v[9]!]);
  }

  private draw(s: FightState) {
    const { gl } = this;
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.sky.id);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    const sky = this.dim * 0.58;
    const low = darker(SKY_LOW, sky);
    gl.uniform3f(this.sky.u.u_top!, ...darker(SKY_TOP, sky));
    gl.uniform3f(this.sky.u.u_low!, ...low);
    gl.bindVertexArray(this.quad.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);

    const { id, u } = this.body;
    gl.useProgram(id);
    gl.uniformMatrix4fv(u.u_view!, false, this.viewProj);
    gl.uniform3f(u.u_light!, ...LIGHT);
    gl.uniform3f(u.u_eye!, ...this.eye);
    gl.uniform3f(u.u_fog!, ...low);
    gl.uniform3f(u.u_shade!, ...SHADE);
    gl.uniform4f(u.u_tint!, ...NIGHT, this.dim * 0.5);

    // The arena, then its outlines.
    gl.uniformMatrix4fv(u.u_bones!, false, this.still);
    gl.uniformMatrix4fv(u.u_model!, false, this.identity);
    this.pass(this.arena, 0, 0, null);
    gl.cullFace(gl.FRONT);
    this.pass(this.arena, 0.013, 0, [0.5, 0.36, 0.3]);
    gl.cullFace(gl.BACK);
    gl.uniform4f(u.u_tint!, 0, 0, 0, 0);

    for (let i = 0; i < 2; i++) {
      const b = this.bodies![i]!;
      const f = s.fighters[i]!;
      gl.uniformMatrix4fv(u.u_bones!, false, b.animator.skeleton.bones);
      gl.uniformMatrix4fv(u.u_model!, false, b.model);
      gl.disable(gl.CULL_FACE);
      this.pass(b.mesh, 0, 1, darker(FLOOR_SHADOW, this.dim * 0.6));
      gl.enable(gl.CULL_FACE);
      const safe = f.invuln > 4 && f.action !== 'down' && Math.sin(this.time * 40) > 0.2 ? 0.25 : 0;
      const amount = Math.min(0.85, Math.max(b.flash, safe));
      gl.uniform4f(u.u_tint!, ...b.flashColor, amount);
      this.pass(b.mesh, 0, 0, null);
      gl.uniform4f(u.u_tint!, 0, 0, 0, 0);
      gl.cullFace(gl.FRONT);
      this.pass(b.mesh, 0.013, 0, INK);
      gl.cullFace(gl.BACK);
    }

    if (this.effects.count > 0) {
      gl.useProgram(this.fx.id);
      gl.uniformMatrix4fv(this.fx.u.u_view!, false, this.viewProj);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.buffer.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer.buffer);
      const used = this.effects.data.subarray(0, this.effects.count * FX_STRIDE);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, used);
      gl.drawArrays(gl.TRIANGLES, 0, this.effects.count);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);
  }

  private pass(mesh: Mesh, outline: number, shadow: number, solid: Vec3 | null) {
    const { gl } = this;
    const { u } = this.body;
    gl.uniform1f(u.u_outline!, outline);
    gl.uniform1f(u.u_shadow!, shadow);
    if (solid) gl.uniform4f(u.u_solid!, solid[0], solid[1], solid[2], 1);
    else gl.uniform4f(u.u_solid!, 0, 0, 0, 0);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }
}
