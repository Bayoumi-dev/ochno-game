import { numbersOf, type End, type Placed, type Tile } from '@ochno/dominoes';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { color } from '@/design/tokens';
import { motionReduced } from '@/feel/flights';

import { boardFit, layChain, spotFor, type Spot } from './layout';
import { TileFace } from './TileFace';

/** How long a tile takes to fly to its place. */
export const TILE_FLIGHT_MS = 340;

/** A short chain is shown up to this much bigger; tiles are drawn that size and shrunk. */
const ZOOM = 1.4;
const ZOOM_MS = 320;

/** A tile on its way: from a point on the screen (in the window), after `delay` ms. */
export type Flight = { tile: Tile; from: { x: number; y: number } | null; delay: number };

type Props = {
  chain: readonly Placed[];
  first: number;
  /** Space to leave free inside the table, where players sit. */
  inset: { top: number; side: number };
  /** Changes with every deal: the next round's tiles are new ones. */
  deal: number;
  /** The tile that was just played. */
  flight: Flight | null;
  /** The last tile played keeps a yellow rim. */
  last: Tile | null;
  /** A tile to show places for, and what to do with one. */
  offer: { tile: Tile; ends: End[] } | null;
  onPlace: (end: End) => void;
};

/** The table: the chain of tiles, and the places a picked tile could go. */
export function DominoBoard({ chain, first, inset, deal, flight, last, offer, onPlace }: Props) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const ref = useRef<ComponentRef<typeof View>>(null);
  const fit = size ? boardFit(size.w, size.h) : null;
  const u = fit ? fit.u * ZOOM : 0;
  const reach = fit?.shape.reach ?? 6.5;
  const cx = size ? size.w / 2 : 0;
  const cy = size ? size.h / 2 : 0;
  const spots = u ? layChain(chain, first, u, reach) : [];
  const places =
    u && offer
      ? offer.ends.map((end) => ({ end, spot: spotFor(chain, first, offer.tile, end, u, reach) }))
      : [];
  const frame = size
    ? frameFor([...spots, ...places.map((p) => p.spot)], size, u)
    : { zoom: 1, x: 0, y: 0 };
  const zoom = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  useEffect(() => {
    if (!u) return;
    const how = { duration: motionReduced() ? 0 : ZOOM_MS };
    zoom.set(withTiming(frame.zoom, how));
    panX.set(withTiming(frame.x, how));
    panY.set(withTiming(frame.y, how));
  }, [frame.zoom, frame.x, frame.y, u, zoom, panX, panY]);
  const framed = useAnimatedStyle(() => ({
    transform: [{ translateX: panX.get() }, { translateY: panY.get() }, { scale: zoom.get() }],
  }));

  return (
    <View
      ref={ref}
      style={[styles.board, { marginTop: inset.top, marginHorizontal: inset.side }]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ w: width, h: height });
        ref.current?.measureInWindow((x, y) => setOrigin({ x, y }));
      }}
      accessibilityLabel={
        chain.length
          ? `The chain has ${chain.length} tiles. Its ends are ${chain[0]!.left} and ${chain.at(-1)!.right}.`
          : undefined
      }
    >
      <Animated.View style={[StyleSheet.absoluteFill, framed]}>
        {spots.map((spot) => {
          const flying = flight?.tile === spot.tile ? flight : null;
          return (
            <ChainTile
              key={`${deal}${spot.tile}`}
              spot={spot}
              u={u}
              cx={cx}
              cy={cy}
              rim={last === spot.tile}
              from={
                flying?.from
                  ? {
                      x: (flying.from.x - origin.x - cx - frame.x) / frame.zoom,
                      y: (flying.from.y - origin.y - cy - frame.y) / frame.zoom,
                    }
                  : null
              }
              delay={flying?.delay ?? 0}
            />
          );
        })}
        {places.map(({ end, spot }) => (
          <Place key={end} spot={spot} u={u} cx={cx} cy={cy} onPress={() => onPlace(end)} />
        ))}
      </Animated.View>
    </View>
  );
}

/** How to show the board so the whole chain is in the middle of it, as big as fits. */
function frameFor(
  spots: readonly Spot[],
  size: { w: number; h: number },
  u: number,
): { zoom: number; x: number; y: number } {
  let [l, r, t, b] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const s of spots) {
    const w = s.standing ? u / 2 : u;
    const h = s.standing ? u : u / 2;
    l = Math.min(l, s.x - w);
    r = Math.max(r, s.x + w);
    t = Math.min(t, s.y - h);
    b = Math.max(b, s.y + h);
  }
  if (l > r) return { zoom: 1, x: 0, y: 0 };
  // A little room around it, as far as it goes.
  const fit = Math.min((size.w - 8) / (r - l + u * 1.5), (size.h - 8) / (b - t + u));
  const zoom = Math.max(1 / ZOOM, Math.min(1, fit));
  return { zoom, x: (-(l + r) / 2) * zoom, y: (-(t + b) / 2) * zoom };
}

function ChainTile({
  spot,
  u,
  cx,
  cy,
  rim,
  from,
  delay,
}: {
  spot: Spot;
  u: number;
  cx: number;
  cy: number;
  rim: boolean;
  /** Where it flies in from, from the middle of the board; null to just be there. */
  from: { x: number; y: number } | null;
  delay: number;
}) {
  // Only how it arrived matters: it never moves again.
  const [start] = useState(from);
  const [wait] = useState(delay);
  const [w, h] = spot.standing ? [u, 2 * u] : [2 * u, u];
  const way = useSharedValue(start && !motionReduced() ? 0 : 1);
  useEffect(() => {
    way.set(
      withDelay(
        wait,
        withTiming(1, { duration: TILE_FLIGHT_MS, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [way, wait]);
  const turned = spot.standing ? 0 : 90;
  const fly = useAnimatedStyle(() => {
    const k = way.get();
    const back = 1 - k;
    const hop = Math.sin(Math.PI * k) * 22;
    return {
      opacity: k === 0 ? 0 : 1,
      zIndex: k < 1 ? 5 : 0,
      transform: [
        { translateX: start ? (start.x - spot.x) * back : 0 },
        { translateY: (start ? (start.y - spot.y) * back : 0) - hop },
        { rotate: `${-turned * back}deg` },
        { scale: 1 + back * 0.7 },
      ],
    };
  });
  return (
    <Animated.View
      style={[styles.tile, { left: cx + spot.x - w / 2, top: cy + spot.y - h / 2 }, fly]}
      accessibilityLabel={`${numbersOf(spot.tile).join(' ')}`}
    >
      {rim && (
        <View
          style={[
            styles.rim,
            {
              left: -3,
              top: -3,
              width: w + 6,
              height: h + 6 + u * 0.1,
              borderRadius: u * 0.17 + 3,
            },
          ]}
        />
      )}
      <TileFace p={spot.p} q={spot.q} u={u} standing={spot.standing} />
    </Animated.View>
  );
}

/** A glowing place where the picked tile can go. */
function Place({
  spot,
  u,
  cx,
  cy,
  onPress,
}: {
  spot: Spot;
  u: number;
  cx: number;
  cy: number;
  onPress: () => void;
}) {
  const glow = useSharedValue(0);
  useEffect(() => {
    glow.set(withRepeat(withTiming(1, { duration: 520 }), -1, true));
    return () => cancelAnimation(glow);
  }, [glow]);
  const pulse = useAnimatedStyle(() => ({ opacity: 0.7 + glow.get() * 0.3 }));
  const [w, h] = spot.standing ? [u, 2 * u] : [2 * u, u];
  return (
    <Animated.View
      style={[
        styles.place,
        pulse,
        {
          left: cx + spot.x - w / 2 - 3,
          top: cy + spot.y - h / 2 - 3,
          width: w + 6,
          height: h + 6,
        },
      ]}
    >
      <Pressable
        onPress={onPress}
        hitSlop={16}
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={`Play it here, next to the ${spot.tile}`}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  board: { flex: 1, alignSelf: 'stretch' },
  tile: { position: 'absolute' },
  rim: { position: 'absolute', backgroundColor: color.volt },
  place: {
    position: 'absolute',
    zIndex: 10,
    borderWidth: 2.5,
    borderStyle: 'dashed',
    borderColor: color.volt,
    borderRadius: 8,
    backgroundColor: 'rgba(245,185,21,0.32)',
  },
});
