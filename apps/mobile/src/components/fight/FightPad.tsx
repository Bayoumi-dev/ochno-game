import { FIGHT_RULES, type Fighter } from '@ochno/fight';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { font } from '@/design/tokens';
import { BLAST } from './FightHud';
import {
  STICK_RADIUS,
  type ControlId,
  type ControlSpot,
  type FightControls,
} from '@/game/fightControls';

const LOOK: Record<ControlId, { icon: string; label: string; color: string }> = {
  punch: { icon: '👊', label: 'PUNCH', color: '#E8452B' },
  kick: { icon: '🦶', label: 'KICK', color: '#1E9A5F' },
  guard: { icon: '🛡', label: 'GUARD', color: '#2A62E0' },
  dodge: { icon: '💨', label: 'DODGE', color: '#7A5AE0' },
  jump: { icon: '⬆', label: 'JUMP', color: '#E08A1E' },
  boost: { icon: '⚡', label: 'SPEED', color: '#12A5C9' },
  finisher: { icon: '💥', label: 'FINISH', color: '#F5B915' },
  blast: { icon: '🔥', label: 'BLAST', color: '#FF6A1F' },
};

type Props = {
  controls: FightControls;
  spots: ControlSpot[];
  width: number;
  height: number;
  /** Whether each meter move can be paid for. */
  canBoost: boolean;
  canFinish: boolean;
  fighter: Fighter;
  /** Hits in a row towards the blast. */
  streak: number;
};

/**
 * The stick (it appears under the left thumb) and the buttons. The whole screen is one
 * touch area, so any number of fingers work at once.
 */
export function FightPad({
  controls,
  spots,
  width,
  height,
  canBoost,
  canFinish,
  fighter,
  streak,
}: Props) {
  const canBlast = streak >= FIGHT_RULES.blastHits;
  const stickX = useSharedValue(0);
  const stickY = useSharedValue(0);
  const knobX = useSharedValue(0);
  const knobY = useSharedValue(0);
  const stickOn = useSharedValue(0);
  const [down, setDown] = useState<Partial<Record<ControlId, boolean>>>({});

  useEffect(() => {
    controls.watch(
      (v) => {
        if (v.on) {
          stickX.set(v.x);
          stickY.set(v.y);
        }
        knobX.set(v.dx);
        knobY.set(v.dy);
        stickOn.set(withTiming(v.on ? 1 : 0, { duration: 120 }));
      },
      (id, on) => setDown((d) => ({ ...d, [id]: on })),
    );
    return () => controls.watch(null, null);
  }, [controls, stickX, stickY, knobX, knobY, stickOn]);

  const each = (e: GestureResponderEvent, run: (id: string, x: number, y: number) => void) => {
    for (const t of e.nativeEvent.changedTouches) run(String(t.identifier), t.pageX, t.pageY);
  };

  return (
    <View
      style={StyleSheet.absoluteFill}
      onTouchStart={(e) => each(e, (id, x, y) => controls.start(id, x, y))}
      onTouchMove={(e) => each(e, (id, x, y) => controls.move(id, x, y))}
      onTouchEnd={(e) => each(e, (id) => controls.end(id))}
      onTouchCancel={(e) => each(e, (id) => controls.end(id))}
    >
      <Stick
        x={stickX}
        y={stickY}
        dx={knobX}
        dy={knobY}
        on={stickOn}
        homeX={Math.max(110, width * 0.13)}
        homeY={height - 104}
      />
      {spots.map((s) => {
        const blast = s.id === 'blast';
        const look = blast ? { ...LOOK.blast, ...BLAST[fighter] } : LOOK[s.id];
        const off =
          (s.id === 'boost' && !canBoost) ||
          (s.id === 'finisher' && !canFinish) ||
          (blast && !canBlast);
        const ready = (s.id === 'finisher' && canFinish) || (blast && canBlast);
        return (
          <View
            key={s.id}
            pointerEvents="none"
            accessible
            accessibilityRole="button"
            accessibilityLabel={blast && !canBlast ? `Blast, ${streak} of 3 hits` : look.label}
            style={[
              styles.button,
              {
                left: s.x - s.r,
                top: s.y - s.r,
                width: s.r * 2,
                height: s.r * 2,
                borderRadius: s.r,
                backgroundColor: look.color,
              },
              off && (blast && streak > 0 ? styles.part : styles.off),
              ready && styles.ready,
              down[s.id] && styles.down,
            ]}
          >
            <Text style={{ fontSize: s.r * 0.66 }} allowFontScaling={false}>
              {look.icon}
            </Text>
            <Text style={[styles.label, s.r < 32 && styles.small]} allowFontScaling={false}>
              {blast && !canBlast ? `${streak} / ${FIGHT_RULES.blastHits}` : look.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function Stick({
  x,
  y,
  dx,
  dy,
  on,
  homeX,
  homeY,
}: Record<'x' | 'y' | 'dx' | 'dy' | 'on', SharedValue<number>> & {
  homeX: number;
  homeY: number;
}) {
  // At rest it waits in the corner, faded, so you know it's there.
  const base = useAnimatedStyle(() => ({
    opacity: 0.45 + on.get() * 0.4,
    transform: [
      { translateX: (on.get() > 0.01 ? x.get() : homeX) - STICK_RADIUS },
      { translateY: (on.get() > 0.01 ? y.get() : homeY) - STICK_RADIUS },
    ],
  }));
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.get() }, { translateY: dy.get() }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[styles.stick, base]}>
      <Animated.View style={[styles.knob, knob]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.9)',
    opacity: 0.88,
  },
  down: { opacity: 1, transform: [{ scale: 0.9 }], borderColor: '#FFF3C4' },
  off: { opacity: 0.28 },
  part: { opacity: 0.55 },
  ready: { opacity: 1, borderColor: '#FFFFFF', transform: [{ scale: 1.12 }] },
  label: { color: '#FFFFFF', fontFamily: font.uiBold, fontSize: 10, marginTop: -2 },
  small: { fontSize: 8 },
  stick: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: STICK_RADIUS * 2,
    height: STICK_RADIUS * 2,
    borderRadius: STICK_RADIUS,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.85)',
    backgroundColor: 'rgba(60,30,20,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  knob: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
});
