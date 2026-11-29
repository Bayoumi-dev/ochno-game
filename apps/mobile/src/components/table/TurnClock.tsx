import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { color, font } from '@/design/tokens';
import { announce, SPOKEN_CLOCK_SECONDS } from '@/feel/a11y';
import { motionReduced } from '@/feel/flights';
import { giveFeedback } from '@/feel/sound';

/** The ring turns Ember for the last quarter of the turn. */
export const CLOCK_WARNING_SHARE = 0.25;

export type ClockProps = { deadline: number; totalMs: number };

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const STROKE = 4;
const TRACK = 'rgba(246, 245, 236, 0.14)';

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

type RingProps = {
  /** Outer size of the ring; the avatar sits centred inside it. */
  size: number;
  /** The running turn clock, or null for a turn without one (a bot thinking). */
  clock: ClockProps | null;
  /** Your own clock: ticks near the end and is read out to TalkBack. */
  own?: boolean;
};

/**
 * Marks whose turn it is, around their avatar. With a clock it empties over the turn,
 * shows the seconds left and turns Ember for the last quarter; without one (bots) a short
 * arc circles while they think.
 */
export function TurnRing({ size, clock, own = false }: RingProps) {
  return clock ? <ClockRing size={size} clock={clock} own={own} /> : <ThinkingRing size={size} />;
}

function ClockRing({ size, clock, own }: { size: number; clock: ClockProps; own: boolean }) {
  const progress = useClockProgress(clock);
  const seconds = useSecondsLeft(clock.deadline);
  const warning = seconds * 1000 <= clock.totalMs * CLOCK_WARNING_SHARE;
  const tint = warning ? color.ember : color.volt;
  const r = (size - STROKE) / 2;
  const circumference = 2 * Math.PI * r;
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.get()),
  }));

  // A tick each second, and a tap as the ring turns Ember, when your time is nearly up.
  const warnFrom = Math.floor((clock.totalMs * CLOCK_WARNING_SHARE) / 1000);
  useEffect(() => {
    if (own && warning && seconds > 0) {
      giveFeedback({ sounds: ['tick'], haptic: seconds === warnFrom ? 'light' : null });
    }
  }, [own, warning, seconds, warnFrom]);
  // TalkBack users can't watch the ring: read the time out.
  useEffect(() => {
    if (own && SPOKEN_CLOCK_SECONDS.includes(seconds)) announce(`${seconds} seconds left`);
  }, [own, seconds]);

  return (
    <>
      <Svg
        width={size}
        height={size}
        style={[styles.ring, { width: size, height: size }]}
        pointerEvents="none"
      >
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={TRACK} strokeWidth={STROKE} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={tint}
          strokeWidth={STROKE}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={animatedProps}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View
        pointerEvents="none"
        style={[styles.badge, { backgroundColor: tint }]}
        importantForAccessibility="no-hide-descendants"
      >
        <Text allowFontScaling={false} style={styles.badgeText}>
          {seconds}
        </Text>
      </View>
    </>
  );
}

function ThinkingRing({ size }: { size: number }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    if (motionReduced()) return;
    turn.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(turn);
  }, [turn]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 360}deg` }] }));
  const r = (size - STROKE) / 2;
  const circumference = 2 * Math.PI * r;
  return (
    <Animated.View pointerEvents="none" style={[styles.ring, { width: size, height: size }, spin]}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={TRACK} strokeWidth={STROKE} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color.volt}
          strokeWidth={STROKE}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference * 0.3} ${circumference}`}
        />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', left: 0, top: 0 },
  badge: {
    position: 'absolute',
    left: -4,
    top: -4,
    minWidth: 26,
    height: 22,
    paddingHorizontal: 4,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: color.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: color.ink, fontFamily: font.uiBold, fontSize: 12, lineHeight: 15 },
});
