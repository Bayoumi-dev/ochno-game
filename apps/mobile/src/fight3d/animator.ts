import { MOVES, movePhase, strikePath, type FighterState } from '@ochno/fight';

import { clamp, damp, lerp, smooth, wrapAngle, type Vec3 } from './math';
import {
  ATTACKS,
  BLOCKED,
  BOOST,
  CHEER,
  GETUP,
  GUARD,
  HURTS,
  JUMP_DOWN,
  JUMP_SQUAT,
  JUMP_UP,
  LAND,
  LIMP,
  LYING,
  samplePose,
  STAGGER,
  STANCE,
  withStance,
} from './poses';
import { mixPose, Skeleton, type Pin, type Pose } from './skeleton';

/** A foot on the ground: it stays put in the world until it has to step. */
type Foot = {
  x: number;
  z: number;
  y: number;
  fromX: number;
  fromZ: number;
  /** 0..1 through a step, or -1 when planted. */
  step: number;
  stepTime: number;
  stride: number;
};

const guardPose = withStance(GUARD);
const squatPose = withStance(JUMP_SQUAT);
const upPose = withStance(JUMP_UP);
const downPose = withStance(JUMP_DOWN);
const limpPose = withStance(LIMP);
const lyingPose = withStance(LYING);

/** How fast (seconds) to blend into an action from whatever came before. */
const BLEND: Partial<Record<FighterState['action'], number>> = {
  attack: 0.07,
  hitstun: 0.03,
  blockstun: 0.04,
  stagger: 0.04,
  launched: 0.05,
  dodge: 0.05,
  guard: 0.08,
  jump: 0.06,
  down: 0.12,
};

/**
 * Turns what the rules say a fighter is doing into a moving body: picks the pose for the
 * moment, blends smoothly between actions, makes the feet step rather than slide, and puts
 * the striking fist or foot exactly where the rules have it.
 */
export class Animator {
  readonly skeleton = new Skeleton();
  readonly pose: Pose = { ...STANCE };
  private readonly target: Pose = { ...STANCE };
  private readonly from: Pose = { ...STANCE };
  private readonly scratch: Pose = { ...STANCE };
  private key = '';
  private blend = 1;
  private blendTime = 0.1;
  private clock = Math.random() * 10;
  private feet: { L: Foot; R: Foot } | null = null;
  private lastX = 0;
  private lastZ = 0;
  private speedX = 0;
  private speedZ = 0;
  private leanF = 0;
  private leanS = 0;
  private swing = 0;
  private stepped = 0;
  private glance = 0;
  private readonly plants = { L: [0, 0, 0] as Vec3, R: [0, 0, 0] as Vec3 };
  private readonly pin: Pin = { limb: 'handL', at: [0, 0, 0], weight: 0 };

  /**
   * `t` is the action's time in frames, with the part of a frame in between. Root position
   * and facing are the ones drawn (smoothed).
   */
  update(
    f: FighterState,
    t: number,
    root: { x: number; y: number; z: number; facing: number },
    dt: number,
    /** Which way the camera is, to the fighter's left (1) or right (-1): the face turns to it. */
    camera = 0,
  ) {
    this.clock += dt;
    this.glance += (camera * 0.42 - this.glance) * damp(6, dt);
    this.locomotion(f, root, dt);

    const key = f.action === 'attack' ? `attack${f.serial}` : f.action;
    if (key !== this.key) {
      this.key = key;
      mixPose(this.from, this.pose, this.pose, 0);
      // A finished turn is no turn: don't unwind it.
      this.from.spin = wrapAngle(this.from.spin);
      this.from.flip = wrapAngle(this.from.flip);
      this.blend = 0;
      this.blendTime = BLEND[f.action] ?? 0.11;
    }
    this.blend = Math.min(1, this.blend + dt / this.blendTime);

    let pin: Pin | null = null;
    this.choosePose(f, t);
    if (f.action === 'attack' && f.move) {
      const p = movePhase(f, t);
      const at = strikePath(f.move, p);
      this.pin.limb = MOVES[f.move].limb;
      this.pin.at[0] = at.s;
      this.pin.at[1] = at.h;
      this.pin.at[2] = at.f;
      // Fully on the path well before it can hit; let go of it while recovering.
      this.pin.weight = p < 2.2 ? smooth(this.blend) : 1 - smooth((p - 2.2) / 0.75);
      pin = this.pin;
    }
    mixPose(this.pose, this.from, this.target, smooth(this.blend));
    this.addLife(f, root);
    this.pose.hyaw += this.glance * (f.action === 'attack' ? 0.8 : 1);
    this.placePlants(root);
    this.skeleton.solve(this.pose, this.plants, pin);
  }

  /** The speed at which a foot just came down, once; 0 if none did. */
  takeStep(): number {
    const speed = this.stepped;
    this.stepped = 0;
    return speed;
  }

  private choosePose(f: FighterState, t: number) {
    const out = this.target;
    switch (f.action) {
      case 'move':
        this.movePose(f, out);
        return;
      case 'attack':
        samplePose(out, ATTACKS[f.move!], movePhase(f, t));
        return;
      case 'guard':
        mixPose(out, guardPose, guardPose, 0);
        return;
      case 'blockstun':
        samplePose(out, BLOCKED, t / Math.max(1, f.dur));
        return;
      case 'hitstun':
        samplePose(out, HURTS[f.hurt], t / Math.max(1, f.dur));
        return;
      case 'stagger':
        samplePose(out, STAGGER, t / Math.max(1, f.dur));
        return;
      case 'jump':
        if (f.y <= 0) mixPose(out, STANCE, squatPose, smooth(t / 4));
        else mixPose(out, upPose, downPose, smooth(0.5 - f.vy / 7));
        return;
      case 'land':
        samplePose(out, LAND, t / Math.max(1, f.dur));
        return;
      case 'boost':
        samplePose(out, BOOST, t / Math.max(1, f.dur));
        return;
      case 'dodge':
        this.dodgePose(f, t, out);
        return;
      case 'launched': {
        // Thrown back: the legs come up and the body turns flat as it falls.
        const k = smooth(t / 26);
        mixPose(out, limpPose, limpPose, 0);
        const legs = f.hurt === 'legs';
        out.flip = (legs ? -1.2 : -1.0) * k - (f.vy < 0 ? 0.35 * smooth(-f.vy / 4) : 0);
        out.spin = f.hurt === 'spin' ? -4.2 * smooth(t / 34) : 0;
        out.flz = 0.2 + 0.12 * k;
        out.frz = 0.1 + 0.16 * k;
        out.fly = 0.14 + 0.14 * k;
        out.hpitch = -0.35 * (1 - k);
        out.lift = -0.12 * k;
        return;
      }
      case 'down':
      case 'ko': {
        mixPose(out, lyingPose, lyingPose, 0);
        // A little bounce on the ground.
        out.lift += Math.abs(Math.sin(Math.min(Math.PI, t * 0.3))) * Math.exp(-t * 0.16) * 0.22;
        if (f.action === 'ko') {
          out.eye = 0.1;
          out.mouth = 0.35;
          out.brow = -0.3;
        }
        return;
      }
      case 'getup':
        samplePose(out, GETUP, t / Math.max(1, f.dur));
        return;
      case 'win':
        samplePose(out, CHEER, (t / 34) % 1);
        return;
    }
  }

  /** Standing, walking and running: the upper body goes with the legs. */
  private movePose(f: FighterState, out: Pose) {
    const speed = Math.hypot(this.speedX, this.speedZ);
    const run = smooth((speed - 3.4) / 1.4) * (f.running ? 1 : 0.35);
    mixPose(out, STANCE, STANCE, 0);
    const bob = Math.sin(this.clock * 3.1);
    out.py += bob * 0.012;
    out.ly += bob * 0.014;
    out.ry += Math.sin(this.clock * 3.1 - 0.5) * 0.014;
    out.yaw = lerp(STANCE.yaw, -0.05, run);
    out.pitch += run * 0.22 + this.leanF * 0.5;
    out.roll += this.leanS * 0.5;
    out.py += run * 0.03;
    // Arms swing against the legs.
    const s = this.swing * run;
    out.lx = lerp(out.lx, 0.3, run);
    out.rx = lerp(out.rx, -0.3, run);
    out.ly = lerp(out.ly, 0.72, run) + Math.max(0, -s) * 0.22;
    out.ry = lerp(out.ry, 0.72, run) + Math.max(0, s) * 0.22;
    out.lz = lerp(out.lz, 0.12, run) - s * 0.36;
    out.rz = lerp(out.rz, 0.12, run) + s * 0.36;
    out.cyaw += -s * 0.3;
    out.frt = lerp(out.frt, 0, run);
    if (f.hp <= 25) {
      // Worn out: lower guard, heavy breathing.
      const breath = Math.sin(this.clock * 6);
      out.cpitch += 0.16 + breath * 0.04;
      out.ly -= 0.08;
      out.ry -= 0.08;
      out.mouth = 0.35 + breath * 0.15;
      out.brow = -0.1;
      out.eye = 0.75;
    }
  }

  /** A roll forwards, a hop back, a spin to the side: whichever way the dodge goes. */
  private dodgePose(f: FighterState, t: number, out: Pose) {
    const k = clamp(t / 22, 0, 1);
    const sin = Math.sin(f.facing);
    const cos = Math.cos(f.facing);
    const ahead = f.dirX * sin + f.dirZ * cos;
    const left = f.dirX * cos - f.dirZ * sin;
    mixPose(out, STANCE, STANCE, 0);
    const duck = Math.sin(Math.PI * Math.min(1, k * 1.15));
    out.mouth = 0.2;
    if (ahead > 0.75) {
      out.flip = smooth(k * 1.08) * Math.PI * 2;
      out.py = 0.55 - duck * 0.1;
      out.lift = duck * 0.3;
      out.cpitch = 0.14 + duck * 0.8;
      out.pitch = 0.06 + duck * 0.3;
      const tuck = duck;
      out.flw = Math.min(1, duck * 2);
      out.frw = out.flw;
      out.flx = 0.13;
      out.frx = -0.13;
      out.fly = 0.07 + tuck * 0.22;
      out.fry = out.fly;
      out.flz = 0.16 * (1 - tuck) + tuck * 0.26;
      out.frz = -0.18 * (1 - tuck) + tuck * 0.26;
      out.ly = 0.95 - tuck * 0.35;
      out.ry = out.ly;
      return;
    }
    if (ahead < -0.6) {
      out.py = 0.55 - duck * 0.08;
      out.lift = duck * 0.1;
      out.pitch = 0.06 - duck * 0.22;
      out.cpitch = 0.14 + duck * 0.3;
      out.flw = duck * 0.8;
      out.frw = duck * 0.8;
      out.flz = 0.32;
      out.fly = 0.14;
      out.frz = 0.06;
      out.fry = 0.1;
      out.lz = 0.46;
      out.rz = 0.42;
      return;
    }
    const way = left > 0 ? 1 : -1;
    out.spin = way * smooth(k * 1.05) * Math.PI * 2;
    out.py = 0.55 - duck * 0.15;
    out.lift = duck * 0.06;
    out.side = -way * duck * 0.3;
    out.lx = 0.12;
    out.rx = -0.12;
    out.ly = 0.84;
    out.ry = 0.84;
    out.flw = duck * 0.85;
    out.frw = duck * 0.85;
    out.flx = 0.14;
    out.frx = -0.14;
    out.flz = 0.1;
    out.frz = -0.1;
    out.fly = 0.07 + Math.max(0, Math.sin(k * Math.PI * 4)) * 0.12;
    out.fry = 0.07 + Math.max(0, -Math.sin(k * Math.PI * 4)) * 0.12;
  }

  /** Small things on top of any pose: the hips drop as the feet spread, the head bobs. */
  private addLife(f: FighterState, root: { y: number }) {
    if (!this.feet || root.y > 0 || f.action === 'down' || f.action === 'ko') return;
    const { L, R } = this.feet;
    const spread = Math.hypot(L.x - R.x, L.z - R.z);
    this.pose.py -= clamp((spread - 0.5) * 0.22, 0, 0.12);
    const up = Math.max(L.y, R.y);
    this.pose.py += up * 0.18;
  }

  // -------------------------------------------------------------------------
  // Feet
  // -------------------------------------------------------------------------

  private home(
    side: 'L' | 'R',
    root: { x: number; z: number; facing: number },
    run: number,
  ): { x: number; z: number } {
    const s = lerp(side === 'L' ? STANCE.flx : STANCE.frx, side === 'L' ? 0.1 : -0.1, run);
    const f = lerp(side === 'L' ? STANCE.flz : STANCE.frz, 0, run);
    const sin = Math.sin(root.facing);
    const cos = Math.cos(root.facing);
    return { x: root.x + sin * f + cos * s, z: root.z + cos * f - sin * s };
  }

  private locomotion(
    f: FighterState,
    root: { x: number; y: number; z: number; facing: number },
    dt: number,
  ) {
    const h = Math.max(dt, 1e-3);
    const moved = Math.hypot(root.x - this.lastX, root.z - this.lastZ);
    const jumped = !this.feet || moved > 1.2;
    const vx = jumped ? 0 : (root.x - this.lastX) / h;
    const vz = jumped ? 0 : (root.z - this.lastZ) / h;
    this.lastX = root.x;
    this.lastZ = root.z;
    const ax = (vx - this.speedX) * 0.02;
    const az = (vz - this.speedZ) * 0.02;
    const k = damp(16, dt);
    this.speedX += (vx - this.speedX) * k;
    this.speedZ += (vz - this.speedZ) * k;
    const sin = Math.sin(root.facing);
    const cos = Math.cos(root.facing);
    // Lean into speeding up, back when braking.
    const lean = damp(10, dt);
    const ahead = this.speedX * sin + this.speedZ * cos;
    const left = this.speedX * cos - this.speedZ * sin;
    this.leanF += (clamp(ahead * 0.05 + (ax * sin + az * cos), -0.35, 0.35) - this.leanF) * lean;
    this.leanS += (clamp(-left * 0.05 - (ax * cos - az * sin), -0.3, 0.3) - this.leanS) * lean;

    const speed = Math.hypot(this.speedX, this.speedZ);
    const run = smooth((speed - 3.2) / 1.5) * (f.running ? 1 : 0);
    const homes = { L: this.home('L', root, run), R: this.home('R', root, run) };
    if (jumped || root.y > 0 || !this.feet) {
      const foot = (side: 'L' | 'R'): Foot => ({
        ...homes[side],
        y: 0,
        fromX: homes[side].x,
        fromZ: homes[side].z,
        step: -1,
        stepTime: 0.2,
        stride: 0,
      });
      this.feet = { L: foot('L'), R: foot('R') };
      return;
    }
    const { L, R } = this.feet;
    // Faster: longer, quicker steps.
    const stepTime = clamp(0.24 - speed * 0.024, 0.105, 0.24);
    const reach = clamp(speed * stepTime * 1.05, 0, 0.62);
    const loose = lerp(0.12, 0.24, clamp(speed / 3, 0, 1));
    for (const side of ['L', 'R'] as const) {
      const foot = this.feet[side];
      const other = side === 'L' ? R : L;
      const home = homes[side];
      const off = Math.hypot(home.x - foot.x, home.z - foot.z);
      if (foot.step < 0) {
        const otherFree = other.step < 0 || other.step > 0.75;
        const worse =
          other.step >= 0 ||
          off >=
            Math.hypot(
              homes[side === 'L' ? 'R' : 'L'].x - other.x,
              homes[side === 'L' ? 'R' : 'L'].z - other.z,
            );
        if ((off > loose && otherFree && worse) || off > 0.75) {
          foot.step = 0;
          foot.fromX = foot.x;
          foot.fromZ = foot.z;
          foot.stepTime = stepTime;
          foot.stride = off;
        }
      }
      if (foot.step >= 0) {
        foot.step += dt / foot.stepTime;
        const e = smooth(foot.step);
        // Land ahead of home, so the body passes over the foot.
        const dirX = speed > 0.2 ? this.speedX / speed : 0;
        const dirZ = speed > 0.2 ? this.speedZ / speed : 0;
        foot.x = lerp(foot.fromX, home.x + dirX * reach * 0.55, e);
        foot.z = lerp(foot.fromZ, home.z + dirZ * reach * 0.55, e);
        foot.y =
          Math.sin(Math.PI * clamp(foot.step, 0, 1)) *
          clamp(0.05 + speed * 0.028 + run * 0.06, 0, 0.26);
        if (foot.step >= 1) {
          foot.step = -1;
          foot.y = 0;
          this.stepped = speed;
        }
      }
    }
    // Which leg is ahead, -1..1, for the arm swing.
    const gap = (L.x - R.x) * sin + (L.z - R.z) * cos;
    this.swing += (clamp(gap / 0.5, -1, 1) - this.swing) * damp(22, dt);
  }

  private placePlants(root: { x: number; y: number; z: number; facing: number }) {
    if (!this.feet) return;
    const sin = Math.sin(root.facing);
    const cos = Math.cos(root.facing);
    for (const side of ['L', 'R'] as const) {
      const foot = this.feet[side];
      const dx = foot.x - root.x;
      const dz = foot.z - root.z;
      const out = this.plants[side];
      out[0] = dx * cos - dz * sin;
      out[1] = 0.07 + foot.y;
      out[2] = dx * sin + dz * cos;
    }
  }
}
