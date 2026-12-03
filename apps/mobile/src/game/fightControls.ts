import type { Button, FighterInput } from '@ochno/fight';

export type ControlId = Button | 'guard';

/** A round button on the fight screen, in dp. */
export type ControlSpot = { id: ControlId; x: number; y: number; r: number };

/** How far the thumb travels from the middle of the stick to full speed, in dp. */
export const STICK_RADIUS = 54;
const DEAD_ZONE = 0.16;

export type Insets = { left: number; right: number; bottom: number };

/** Where the buttons go: a cluster under the right thumb. */
export function controlSpots(width: number, height: number, insets: Insets): ControlSpot[] {
  const right = width - Math.max(insets.right, 18);
  const bottom = height - Math.max(insets.bottom, 14);
  // A little smaller on small phones.
  const k = Math.min(1, height / 375);
  const at = (id: ControlId, x: number, y: number, r: number): ControlSpot => ({
    id,
    x: right - x * k,
    y: bottom - y * k,
    r: r * k,
  });
  return [
    at('punch', 152, 60, 42),
    at('kick', 52, 78, 42),
    at('guard', 246, 46, 36),
    at('dodge', 138, 152, 34),
    at('jump', 48, 176, 34),
    at('boost', 222, 130, 27),
    at('finisher', 122, 232, 31),
    at('blast', 208, 206, 32),
  ];
}

export type StickView = { x: number; y: number; dx: number; dy: number; on: boolean };

/**
 * What the player's fingers are doing. Every finger is followed on its own, so moving,
 * guarding and striking work together. Nothing here is React: the game loop reads it
 * every frame.
 */
export class FightControls {
  private spots: ControlSpot[] = [];
  private split = 0;
  private top = 0;
  private stickId: string | null = null;
  private stickX = 0;
  private stickY = 0;
  private dx = 0;
  private dy = 0;
  private held = new Map<string, ControlId>();
  private presses: Button[] = [];
  private onStick: ((view: StickView) => void) | null = null;
  private onButton: ((id: ControlId, down: boolean) => void) | null = null;

  /** Who to tell when something to draw changes: the stick, or a button going down or up. */
  watch(
    onStick: ((view: StickView) => void) | null,
    onButton: ((id: ControlId, down: boolean) => void) | null,
  ) {
    this.onStick = onStick;
    this.onButton = onButton;
  }

  /** `top`: the stick doesn't start above this, where the health bars are. */
  layout(spots: ControlSpot[], width: number, top: number) {
    this.spots = spots;
    this.split = width * 0.46;
    this.top = top;
  }

  start(id: string, x: number, y: number) {
    const spot = this.spotAt(x, y);
    if (spot) {
      this.held.set(id, spot.id);
      if (spot.id !== 'guard') this.presses.push(spot.id);
      this.onButton?.(spot.id, true);
      return;
    }
    if (this.stickId === null && x < this.split && y > this.top) {
      this.stickId = id;
      this.stickX = x;
      this.stickY = y;
      this.setStick(0, 0);
    }
  }

  move(id: string, x: number, y: number) {
    if (id !== this.stickId) return;
    let dx = x - this.stickX;
    let dy = y - this.stickY;
    const size = Math.hypot(dx, dy);
    if (size > STICK_RADIUS) {
      dx *= STICK_RADIUS / size;
      dy *= STICK_RADIUS / size;
    }
    this.setStick(dx, dy);
  }

  end(id: string) {
    if (id === this.stickId) {
      this.stickId = null;
      this.setStick(0, 0);
    }
    const button = this.held.get(id);
    if (button) {
      this.held.delete(id);
      this.onButton?.(button, false);
    }
  }

  /** Lets go of everything, e.g. when a menu opens. */
  clear() {
    for (const id of [...this.held.keys()]) this.end(id);
    if (this.stickId) this.end(this.stickId);
    this.presses = [];
  }

  /** This frame's input, with the stick turned to match a camera looking along `yaw`. */
  next(yaw: number): FighterInput {
    let sx = this.dx / STICK_RADIUS;
    let sy = -this.dy / STICK_RADIUS;
    const size = Math.hypot(sx, sy);
    if (size < DEAD_ZONE) {
      sx = 0;
      sy = 0;
    } else {
      // The last bit of travel already counts as all the way: running shouldn't need force.
      const k = Math.min(1, (size - DEAD_ZONE) / (0.9 - DEAD_ZONE)) / size;
      sx *= k;
      sy *= k;
    }
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    let guard = false;
    for (const id of this.held.values()) if (id === 'guard') guard = true;
    return {
      mx: -cos * sx + sin * sy,
      mz: sin * sx + cos * sy,
      guard,
      press: this.presses.shift() ?? null,
    };
  }

  private setStick(dx: number, dy: number) {
    this.dx = dx;
    this.dy = dy;
    this.onStick?.({ x: this.stickX, y: this.stickY, dx, dy, on: this.stickId !== null });
  }

  /** The button under a finger; near misses count. */
  private spotAt(x: number, y: number): ControlSpot | null {
    let best: ControlSpot | null = null;
    let bestGap = 12;
    for (const s of this.spots) {
      const gap = Math.hypot(x - s.x, y - s.y) - s.r;
      if (gap < bestGap) {
        best = s;
        bestGap = gap;
      }
    }
    return best;
  }
}
