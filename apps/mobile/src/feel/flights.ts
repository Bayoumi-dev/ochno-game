import type { Card } from '@ochno/engine';
import type { ComponentRef } from 'react';
import { AccessibilityInfo, type View } from 'react-native';
import { create } from 'zustand';

import type { AnchorKey, FlightPlan } from './choreography';

export type Rect = { x: number; y: number; width: number; height: number };

/** A card in the air, with screen positions resolved. */
export type Flight = {
  id: number;
  card: Card | null;
  from: Rect;
  to: Rect;
  delay: number;
  /** Stays where it landed until released (your own play, waiting for the server). */
  hold?: boolean;
};

// ---------------------------------------------------------------------------
// Anchors: the views cards fly between, measured when a flight starts
// ---------------------------------------------------------------------------

type ViewNode = ComponentRef<typeof View>;

const anchors = new Map<string, ViewNode>();

/** Ref callback that registers a view as an anchor while it's mounted. */
export function anchorRef(key: AnchorKey | `card:${string}`) {
  return (node: ViewNode | null) => {
    if (node) anchors.set(key, node);
    else if (anchors.get(key)) anchors.delete(key);
  };
}

export function measureAnchor(key: string): Promise<Rect | null> {
  const node = anchors.get(key);
  if (!node) return Promise.resolve(null);
  return new Promise((resolve) => {
    node.measureInWindow((x, y, width, height) =>
      resolve(width > 0 ? { x, y, width, height } : null),
    );
  });
}

// ---------------------------------------------------------------------------
// Reduced motion
// ---------------------------------------------------------------------------

let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled().then((on) => (reduceMotion = on));
AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => (reduceMotion = on));

/** True when the phone's "Remove animations" setting is on. */
export const motionReduced = () => reduceMotion;

// ---------------------------------------------------------------------------
// Flights in the air
// ---------------------------------------------------------------------------

type FlightStore = {
  flights: Flight[];
  land: (id: number) => void;
};

export const useFlights = create<FlightStore>((set) => ({
  flights: [],
  land: (id) => set((s) => ({ flights: s.flights.filter((f) => f.id !== id) })),
}));

let nextId = 1;
/** Bumped by `clearFlights`, so flights still waiting for their turn are dropped. */
let generation = 0;

/** Takes every card out of the air, including ones still waiting to fly. */
export function clearFlights(): void {
  generation++;
  useFlights.setState({ flights: [] });
}
/** Hand flights land on a card-sized spot in the middle of the hand, not the whole strip. */
const HAND_CARD_SHARE = 0.22;

function cardSpot(rect: Rect, key: string): Rect {
  if (key === 'hand') {
    const width = rect.width * HAND_CARD_SHARE;
    return { x: rect.x + (rect.width - width) / 2, y: rect.y + 12, width, height: width * 1.4 };
  }
  if (key.startsWith('seat:')) {
    // A small card over the player's avatar, at the left of their chip.
    const height = rect.height * 0.8;
    const width = height / 1.4;
    return { x: rect.x + 10, y: rect.y + (rect.height - height) / 2, width, height };
  }
  return rect;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** How long to wait for the table to draw its anchors (the very first deal). */
const ANCHOR_WAIT_FRAMES = 10;

/** Measures the anchors and launches the flights. Skipped when animations are off. */
export async function launch(plans: FlightPlan[]): Promise<void> {
  if (plans.length === 0 || reduceMotion) return;
  const keys = [...new Set(plans.flatMap((p) => [p.from, p.to]))];
  // The update can arrive before the table is on screen: wait for it, briefly.
  for (let i = 0; i < ANCHOR_WAIT_FRAMES && keys.some((k) => !anchors.has(k)); i++) {
    await nextFrame();
  }
  const rects = new Map(
    await Promise.all(keys.map(async (k) => [k, await measureAnchor(k)] as const)),
  );
  // Each card joins the air when its turn comes, so a deal never mounts 28 cards at once.
  for (const p of plans) {
    const from = rects.get(p.from);
    const to = rects.get(p.to);
    if (!from || !to) continue;
    const flight: Flight = {
      id: nextId++,
      card: p.card,
      from: cardSpot(from, p.from),
      to: cardSpot(to, p.to),
      delay: 0,
    };
    const born = generation;
    const add = () => {
      if (born === generation) useFlights.setState((s) => ({ flights: [...s.flights, flight] }));
    };
    if (p.delay <= 0) add();
    else setTimeout(add, p.delay);
  }
}

/**
 * Your own card, flying from where it sits in your hand the moment you tap Play.
 * It waits on the pile until `release`, so a slow server never leaves a gap.
 * Returns the flight id, or null when nothing flew.
 */
export async function launchFromHand(card: Card): Promise<number | null> {
  if (reduceMotion) return null;
  const [from, to] = await Promise.all([
    measureAnchor(`card:${card.id}`),
    measureAnchor('discard'),
  ]);
  if (!from || !to) return null;
  const id = nextId++;
  useFlights.setState((s) => ({
    flights: [...s.flights, { id, card, from, to, delay: 0, hold: true }],
  }));
  return id;
}

/** Lets a held flight go after `afterMs`. */
export function release(id: number, afterMs = 0): void {
  setTimeout(() => useFlights.getState().land(id), afterMs);
}
