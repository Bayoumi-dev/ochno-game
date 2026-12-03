import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { color } from '@/design/tokens';
import { motionReduced } from '@/feel/flights';

/** How long the dice tumbles before showing the roll (ms). */
export const ROLL_MS = 650;

/** Starts the tumble on a random face, not the last one shown. */
function setTumbleSoon(set: (n: number) => void) {
  queueMicrotask(() => set(1 + Math.floor(Math.random() * 6)));
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [27, 27],
    [50, 50],
    [73, 73],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [27, 27],
    [73, 27],
    [50, 50],
    [27, 73],
    [73, 73],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

type Props = {
  size: number;
  /** The face to show; null shows a blank, waiting dice. */
  value: number | null;
  /** Changes on every roll: the dice tumbles, then lands on `value`. */
  rollKey: number;
  /** Bright with a Volt ring: it's this player's dice now. */
  active: boolean;
  /** Your turn to roll: the dice bounces until tapped. */
  waiting?: boolean;
  /** Faded (default: when not active). */
  muted?: boolean;
  onPress?: () => void;
};

/** A white dice with pips. */
export function Dice({ size, value, rollKey, active, waiting = false, muted, onPress }: Props) {
  const faded = muted ?? !active;
  // The roll the dice last landed on. While `rollKey` is newer, or right after you tapped
  // (before the result is back), it tumbles.
  const [landedKey, setLandedKey] = useState(rollKey);
  const [tappedAt, setTappedAt] = useState<number | null>(null);
  const [tumble, setTumble] = useState(1);
  const turn = useSharedValue(0);
  const pop = useSharedValue(0);
  const bounce = useSharedValue(0);
  const newRoll = rollKey !== landedKey;
  const rolling = newRoll || tappedAt !== null;

  // Tumbling: random faces, a spin and a lift; then it settles flat on the real face.
  useEffect(() => {
    if (!rolling) return;
    setTumbleSoon(setTumble);
    const tick = setInterval(() => setTumble(1 + Math.floor(Math.random() * 6)), 75);
    if (!motionReduced()) {
      turn.set(0);
      turn.set(withRepeat(withTiming(1, { duration: 420, easing: Easing.linear }), -1, false));
      pop.set(withTiming(1, { duration: 120 }));
    }
    return () => {
      clearInterval(tick);
      cancelAnimation(turn);
      turn.set(withSpring(turn.get() > 0.5 ? 1 : 0, { damping: 11, stiffness: 180 }));
      pop.set(withSpring(0, { damping: 9, stiffness: 220 }));
    };
  }, [rolling, turn, pop]);

  // The result is in: keep tumbling until it has rolled for ROLL_MS, then land.
  useEffect(() => {
    if (!newRoll) return;
    const started = tappedAt ?? Date.now();
    const wait = motionReduced() ? 0 : Math.max(0, started + ROLL_MS - Date.now());
    const t = setTimeout(() => {
      setLandedKey(rollKey);
      setTappedAt(null);
    }, wait);
    return () => clearTimeout(t);
  }, [newRoll, rollKey, tappedAt]);

  // A tap that never got an answer (an error, a lost connection): stop after a while.
  useEffect(() => {
    if (tappedAt === null || newRoll) return;
    const t = setTimeout(() => setTappedAt(null), 3000);
    return () => clearTimeout(t);
  }, [tappedAt, newRoll]);

  useEffect(() => {
    if (!waiting || rolling || motionReduced()) {
      bounce.set(withTiming(0, { duration: 100 }));
      return;
    }
    bounce.set(
      withRepeat(
        withSequence(withTiming(1, { duration: 320 }), withTiming(0, { duration: 320 })),
        -1,
      ),
    );
    return () => cancelAnimation(bounce);
  }, [waiting, rolling, bounce]);

  const motion = useAnimatedStyle(() => ({
    transform: [
      { translateY: -bounce.get() * size * 0.12 - pop.get() * size * 0.15 },
      { rotate: `${turn.get() * 360}deg` },
      { scale: 1 + pop.get() * 0.22 },
    ],
  }));

  const press =
    onPress &&
    (() => {
      setTappedAt(Date.now());
      onPress();
    });
  const face = rolling ? tumble : value;

  const pip = size * 0.19;
  const borderRadius = size * 0.24;
  return (
    <Pressable
      onPress={press || undefined}
      disabled={!press || rolling}
      accessibilityRole="button"
      accessibilityLabel={
        rolling ? 'Rolling' : waiting ? 'Roll the dice' : face ? `Dice shows ${face}` : 'Dice'
      }
      hitSlop={10}
    >
      <Animated.View style={[{ width: size, height: size }, motion]}>
        {/* The dice's edge, peeking out below the face. Drawn apart from the face so the
            dots are always laid out on the full, centred square. */}
        {!faded && <View style={[styles.edge, { width: size, height: size, borderRadius }]} />}
        <View
          style={[styles.face, { width: size, height: size, borderRadius }, faded && styles.off]}
        >
          {face !== null &&
            PIPS[face]!.map(([px, py], i) => (
              <View
                key={i}
                style={[
                  styles.pip,
                  {
                    width: pip,
                    height: pip,
                    borderRadius: pip / 2,
                    left: (px / 100) * size - pip / 2,
                    top: (py / 100) * size - pip / 2,
                  },
                  faded && styles.pipOff,
                ]}
              />
            ))}
        </View>
        {active && (
          <View
            pointerEvents="none"
            style={[
              styles.ring,
              { width: size + 6, height: size + 6, borderRadius: borderRadius + 3 },
            ]}
          />
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  face: { backgroundColor: '#FFFFFF', overflow: 'hidden' },
  edge: { position: 'absolute', left: 0, top: 3, backgroundColor: '#C9C7BD' },
  ring: { position: 'absolute', left: -3, top: -3, borderWidth: 3, borderColor: color.volt },
  off: { backgroundColor: 'rgba(255,255,255,0.14)' },
  pip: { position: 'absolute', backgroundColor: '#1E2029' },
  pipOff: { backgroundColor: 'rgba(255,255,255,0.4)' },
});
