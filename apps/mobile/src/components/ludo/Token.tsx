import type { Colour } from '@ochno/ludo';

import type { ProgressMotion } from '@/game/useLudo';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { motionReduced } from '@/feel/flights';

import { cellOf, LUDO_COLOR } from './geometry';

/** Time for each square a token hops (ms). */
export const STEP_MS = 120;

type Props = {
  colour: Colour;
  /** Which of the player's four tokens. */
  index: number;
  /** The colour drawn bottom left. */
  you: Colour;
  /** Size of one board cell, in px. */
  cell: number;
  motion: ProgressMotion;
  /** Several tokens on one square sit a little apart and smaller. */
  stack: { dx: number; dy: number; scale: number };
  /** You may move this token now. */
  hot: boolean;
  label: string;
  onPress?: () => void;
};

/** A token on the board. Hops square by square when it moves. */
export function Token({ colour, index, you, cell, motion, stack, hot, label, onPress }: Props) {
  const last = cellOf(colour, motion.path[motion.path.length - 1]!, index, you);
  const x = useSharedValue(last[0] * cell);
  const y = useSharedValue(last[1] * cell);
  const hop = useSharedValue(1);
  const pulse = useSharedValue(0);
  const first = useRef(true);

  useEffect(() => {
    const steps = motion.path.map((progress) => cellOf(colour, progress, index, you));
    const end = steps[steps.length - 1]!;
    if (first.current || motionReduced()) {
      first.current = false;
      x.set(end[0] * cell);
      y.set(end[1] * cell);
      return;
    }
    const n = steps.length;
    const one = n === 1 ? 280 : STEP_MS;
    const ease = { duration: one, easing: Easing.out(Easing.quad) };
    const xs = steps.map(([sx]) => withTiming(sx * cell, ease));
    const ys = steps.map(([, sy]) => withTiming(sy * cell, ease));
    x.set(withDelay(motion.delay, n === 1 ? xs[0]! : withSequence(...xs)));
    y.set(withDelay(motion.delay, n === 1 ? ys[0]! : withSequence(...ys)));
    hop.set(
      withDelay(
        motion.delay,
        withRepeat(
          withSequence(
            withTiming(1.22, { duration: one / 2 }),
            withTiming(1, { duration: one / 2 }),
          ),
          n,
        ),
      ),
    );
  }, [motion, cell, colour, index, you, x, y, hop]);

  useEffect(() => {
    if (!hot || motionReduced()) {
      pulse.set(0);
      return;
    }
    pulse.set(withRepeat(withTiming(1, { duration: 700 }), -1, true));
    return () => cancelAnimation(pulse);
  }, [hot, pulse]);

  const place = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() + stack.dx },
      { translateY: y.get() + stack.dy },
      { scale: hop.get() * stack.scale },
    ],
  }));
  const ring = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + pulse.get() * 0.18 }],
    opacity: 1 - pulse.get() * 0.35,
  }));

  const r = cell * 0.45;
  return (
    <Animated.View
      style={[styles.box, { width: cell, height: cell, zIndex: hot ? 3 : 2 }, place]}
      pointerEvents="box-none"
    >
      {hot && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ring,
            { width: r * 2 + 10, height: r * 2 + 10, borderRadius: r + 5 },
            ring,
          ]}
        />
      )}
      <View
        pointerEvents="none"
        style={[
          styles.shadow,
          { width: r * 1.8, height: r * 0.7, borderRadius: r, top: cell / 2 + r * 0.45 },
        ]}
      />
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !onPress }}
        hitSlop={cell * 0.3}
        style={[
          styles.token,
          {
            width: r * 2,
            height: r * 2,
            borderRadius: r,
            borderWidth: Math.max(2, cell * 0.11),
            backgroundColor: LUDO_COLOR[colour],
          },
        ]}
      >
        <View
          style={{
            width: r * 0.9,
            height: r * 0.9,
            borderRadius: r,
            backgroundColor: 'rgba(255,255,255,0.35)',
          }}
        />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 3, borderColor: '#F5B915' },
  shadow: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.25)' },
  token: {
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -2,
  },
});
