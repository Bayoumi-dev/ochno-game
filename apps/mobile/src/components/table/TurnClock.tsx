import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { color, font, radius, space } from '@/design/tokens';
import { giveFeedback } from '@/feel/sound';

/** The clock turns Ember for the last few seconds. */
export const CLOCK_WARNING_MS = 5000;

export type ClockProps = { deadline: number; totalMs: number };

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Whole seconds until `deadline` (Date.now() ms). Re-renders once a second, on the
 * second, so a running clock doesn't keep the screen busy.
 */
export function useSecondsLeft(deadline: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const left = deadline - Date.now();
      if (left <= 0) return;
      timer = setTimeout(
        () => {
          setNow(Date.now());
          schedule();
        },
        left % 1000 || 1000,
      );
    };
    schedule();
    return () => clearTimeout(timer);
  }, [deadline]);
  return deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** 1 → 0 as the clock runs out, animated on the UI thread. */
function useClockProgress({ deadline, totalMs }: ClockProps): SharedValue<number> {
  const progress = useSharedValue(1);
  useEffect(() => {
    const left = Math.max(0, deadline - Date.now());
    progress.set(totalMs > 0 ? Math.min(1, left / totalMs) : 0);
    progress.set(withTiming(0, { duration: left, easing: Easing.linear }));
    return () => cancelAnimation(progress);
  }, [deadline, totalMs, progress]);
  return progress;
}

/** A ring that empties around an avatar while that player's turn clock runs. */
export function ClockRing({ size, ...clock }: ClockProps & { size: number }) {
  const progress = useClockProgress(clock);
  const warning = useSecondsLeft(clock.deadline) * 1000 <= CLOCK_WARNING_MS;
  const stroke = 3;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.get()),
  }));
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
      <AnimatedCircle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={warning ? color.ember : color.cream}
        strokeWidth={stroke}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${circumference} ${circumference}`}
        animatedProps={animatedProps}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </Svg>
  );
}

/** Your own turn clock: a bar that empties, with the seconds left. */
export function ClockBar(clock: ClockProps) {
  const progress = useClockProgress(clock);
  const seconds = useSecondsLeft(clock.deadline);
  const warning = seconds * 1000 <= CLOCK_WARNING_MS;
  // A tick and a tap when your time is nearly up.
  useEffect(() => {
    if (warning && seconds > 0) {
      giveFeedback({
        sounds: ['tick'],
        haptic: seconds * 1000 === CLOCK_WARNING_MS ? 'light' : null,
      });
    }
  }, [warning, seconds]);
  const fillStyle = useAnimatedStyle(() => ({ width: `${progress.get() * 100}%` }));
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${seconds} seconds left in your turn`}
    >
      <View style={styles.track}>
        <Animated.View
          style={[styles.fill, fillStyle, warning && { backgroundColor: color.ember }]}
        />
      </View>
      <Text style={[styles.seconds, warning && { color: color.ember }]}>{`${seconds}s`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    marginBottom: space.xs,
  },
  track: {
    flex: 1,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: color.surfaceRaised,
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: radius.pill, backgroundColor: color.volt },
  seconds: {
    width: 32,
    textAlign: 'right',
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 13,
  },
});
