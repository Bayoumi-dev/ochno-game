import { FIGHT_RULES } from '@ochno/fight';
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { font } from '@/design/tokens';
import type { HudSide } from '@/game/fightLoop';

import { FACES, type Cast } from './sprites';

const INK = '#3A2019';
/** The colour and sign of each fighter's blast. */
export const BLAST = {
  dudu: { color: '#FF6A1F', icon: '🔥' },
  bubu: { color: '#3F7BF0', icon: '🌟' },
} as const;

/** One side of the top bar: face, name, rounds won, health and meter. */
export function FighterHud({
  cast,
  side,
  name,
  right = false,
}: {
  cast: Cast;
  side: HudSide;
  name: string;
  right?: boolean;
}) {
  const share = useSharedValue(side.hp / FIGHT_RULES.maxHp);
  // The health just lost stays visible for a moment, then drains.
  const ghost = useSharedValue(side.hp / FIGHT_RULES.maxHp);
  useEffect(() => {
    const to = Math.max(0, side.hp) / FIGHT_RULES.maxHp;
    share.set(withTiming(to, { duration: 90 }));
    ghost.set(withDelay(380, withTiming(to, { duration: 360 })));
  }, [side.hp, share, ghost]);
  const fill = useAnimatedStyle(() => ({ width: `${share.get() * 100}%` }));
  const trail = useAnimatedStyle(() => ({ width: `${ghost.get() * 100}%` }));
  const low = side.hp <= 25;
  const dots = Array.from({ length: FIGHT_RULES.roundsToWin }, (_, i) => i < side.wins);
  const full = side.meter >= 1;

  return (
    <View
      style={[styles.hud, right && styles.reverse]}
      accessible
      accessibilityLabel={`${name}: ${Math.max(0, side.hp)} health, ${side.wins} rounds won`}
    >
      <View style={[styles.portrait, side.boost && styles.portraitBoost]}>
        <Image
          source={FACES[cast][side.fighter][side.face]}
          style={styles.face}
          contentFit="contain"
        />
      </View>
      <View style={styles.flex}>
        <View style={[styles.nameRow, right && styles.reverse]}>
          <Text style={styles.name} numberOfLines={1} allowFontScaling={false}>
            {name}
          </Text>
          <View style={[styles.dots, right && styles.reverse]}>
            {dots.map((won, i) => (
              <View key={i} style={[styles.dot, won && styles.dotWon]} />
            ))}
          </View>
        </View>
        <View style={[styles.bar, right && styles.mirror]}>
          <Animated.View style={[styles.layer, styles.ghost, trail]} />
          <Animated.View
            style={[styles.layer, { backgroundColor: low ? '#E8452B' : '#58C98F' }, fill]}
          />
        </View>
        <View style={[styles.under, right && styles.reverse]}>
          <View style={[styles.meter, right && styles.mirror]}>
            <View
              style={[
                styles.meterFill,
                { width: `${side.meter * 100}%` },
                side.meter >= 0.5 && styles.meterHalf,
                full && styles.meterFull,
              ]}
            />
            <View style={styles.meterMark} />
          </View>
          <BlastPips side={side} />
          {side.guard < 1 && (
            <View style={[styles.guard, right && styles.mirror]}>
              <View style={[styles.guardFill, { width: `${side.guard * 100}%` }]} />
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

/** Three hits in a row unlock the blast: one light for each, then the word. */
function BlastPips({ side }: { side: HudSide }) {
  const look = BLAST[side.fighter];
  const ready = side.streak >= FIGHT_RULES.blastHits;
  const beat = useSharedValue(0);
  useEffect(() => {
    if (ready) beat.set(withRepeat(withTiming(1, { duration: 380 }), -1, true));
    else beat.set(withTiming(0, { duration: 120 }));
    return () => cancelAnimation(beat);
  }, [ready, beat]);
  const pulse = useAnimatedStyle(() => ({ transform: [{ scale: 1 + beat.get() * 0.1 }] }));
  return (
    <Animated.View
      style={[
        styles.blast,
        ready && { backgroundColor: look.color, borderColor: '#FFFFFF' },
        pulse,
      ]}
      accessibilityLabel={
        ready ? 'Blast ready' : `Blast: ${side.streak} of ${FIGHT_RULES.blastHits} hits`
      }
    >
      <Text style={styles.blastIcon} allowFontScaling={false}>
        {look.icon}
      </Text>
      {ready ? (
        <Text style={styles.blastWord} allowFontScaling={false}>
          BLAST
        </Text>
      ) : (
        Array.from({ length: FIGHT_RULES.blastHits }, (_, i) => (
          <Pip key={i} on={i < side.streak} color={look.color} />
        ))
      )}
    </Animated.View>
  );
}

function Pip({ on, color }: { on: boolean; color: string }) {
  // Pops as it lights up.
  const pop = useSharedValue(1);
  useEffect(() => {
    if (on)
      pop.set(withSequence(withTiming(1.9, { duration: 70 }), withTiming(1, { duration: 180 })));
  }, [on, pop]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return <Animated.View style={[styles.pip, on && { backgroundColor: color }, style]} />;
}

/** The round clock between the two health bars. */
export function RoundClock({ seconds, round }: { seconds: number | null; round: number }) {
  return (
    <View style={styles.clock} accessibilityLabel={`Round ${round}`}>
      <Text style={styles.seconds} allowFontScaling={false}>
        {seconds ?? '–'}
      </Text>
      <Text style={styles.round} allowFontScaling={false}>{`ROUND ${round}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hud: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  reverse: { flexDirection: 'row-reverse' },
  flex: { flex: 1 },
  mirror: { transform: [{ scaleX: -1 }] },
  portrait: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 3,
    borderColor: INK,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  portraitBoost: { borderColor: '#19C3EA', backgroundColor: '#D9F7FF' },
  face: { width: 44, height: 38 },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: {
    color: INK,
    fontFamily: font.uiBold,
    fontSize: 13,
    flexShrink: 1,
    textShadowColor: 'rgba(255,255,255,0.8)',
    textShadowRadius: 4,
  },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: INK },
  dotWon: { backgroundColor: '#F5B915' },
  bar: {
    height: 17,
    marginTop: 2,
    borderRadius: 6,
    borderWidth: 2.5,
    borderColor: INK,
    backgroundColor: 'rgba(40,16,8,0.45)',
    overflow: 'hidden',
  },
  layer: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  ghost: { backgroundColor: '#FFE08A' },
  under: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  meter: {
    flex: 1,
    height: 9,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: 'rgba(40,16,8,0.3)',
    overflow: 'hidden',
  },
  meterFill: { height: '100%', backgroundColor: '#8FA6C9' },
  meterHalf: { backgroundColor: '#19C3EA' },
  meterFull: { backgroundColor: '#F5B915' },
  meterMark: {
    position: 'absolute',
    left: '50%',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: INK,
  },
  blast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    width: 74,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: 'rgba(255,248,236,0.85)',
  },
  blastIcon: { fontSize: 10, lineHeight: 14 },
  blastWord: { color: '#FFFFFF', fontFamily: font.uiBold, fontSize: 10, lineHeight: 14 },
  pip: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: 'rgba(40,16,8,0.15)',
  },
  guard: {
    width: '22%',
    height: 7,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: INK,
    overflow: 'hidden',
    backgroundColor: 'rgba(40,16,8,0.3)',
  },
  guardFill: { height: '100%', backgroundColor: '#4F8BFF' },
  clock: {
    width: 70,
    alignItems: 'center',
    borderRadius: 14,
    paddingVertical: 3,
    backgroundColor: 'rgba(255,248,236,0.82)',
  },
  seconds: { color: INK, fontFamily: font.display, fontSize: 28, lineHeight: 32 },
  round: { color: '#7A4A34', fontFamily: font.uiBold, fontSize: 10, letterSpacing: 1 },
});
