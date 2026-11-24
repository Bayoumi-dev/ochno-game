import type { PlayerSummary } from '@ochno/engine';
import type { AwayReason } from '@ochno/protocol';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { color, font, radius, space } from '@/design/tokens';
import { anchorRef } from '@/feel/flights';

import { EmoteBubble } from './EmoteBubble';
import { ClockRing, type ClockProps } from './TurnClock';

type Props = {
  player: PlayerSummary;
  avatarColor: string;
  isTurn: boolean;
  /** Online: their turn clock, while it runs. */
  clock?: ClockProps | null;
  /** Online: a bot is playing for them. */
  away?: AwayReason | null;
  /** Online: false while their connection is down. */
  connected?: boolean;
  /** Online: the reaction they just sent. */
  emote?: { text: string; n: number } | null;
};

/** Kept short: chips are a third of the screen wide. A bot plays for all of these. */
const AWAY_TEXT: Record<AwayReason, string> = { idle: 'away', offline: 'offline', left: 'left' };

const AVATAR = 34;
const RING = AVATAR + 8;

/**
 * Opponent avatar, name and card count. Pulses Volt on one card, Ember when catchable.
 * Online, a ring around the avatar shows their turn clock. Cards fly to and from here.
 */
export function OpponentChip({
  player,
  avatarColor,
  isTurn,
  clock,
  away,
  connected = true,
  emote,
}: Props) {
  const lastCard = player.cardCount === 1;
  const border = player.catchable
    ? color.ember
    : lastCard
      ? color.volt
      : isTurn
        ? 'rgba(246, 245, 236, 0.35)'
        : 'transparent';
  const cards = lastCard ? '1 card!' : `${player.cardCount} cards`;
  const status = player.catchable
    ? 'Catch them!'
    : away
      ? `${player.cardCount} · ${AWAY_TEXT[away]}`
      : !connected
        ? `${player.cardCount} · offline`
        : cards;
  const dimmed = Boolean(away) || !connected;

  return (
    <View style={styles.slot}>
      <View
        ref={anchorRef(`seat:${player.id}`)}
        style={[styles.chip, { borderColor: border }]}
        accessible
        accessibilityLabel={`${player.name}, ${status}${away ? ', a bot is playing for them' : ''}${isTurn ? ', playing now' : ''}`}
      >
        <Pulse on={lastCard || player.catchable} tint={border} />
        <View style={styles.ringBox}>
          <View style={[styles.avatar, { backgroundColor: avatarColor }, dimmed && styles.dimmed]}>
            <Text style={[styles.initials, avatarColor === color.volt && { color: color.ink }]}>
              {player.name.slice(0, 2).toUpperCase()}
            </Text>
          </View>
          {clock && <ClockRing deadline={clock.deadline} totalMs={clock.totalMs} size={RING} />}
        </View>
        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={1}>
            {player.name}
          </Text>
          <Text
            style={[
              styles.status,
              lastCard && !dimmed && { color: color.volt },
              player.catchable && { color: color.ember },
            ]}
            numberOfLines={1}
          >
            {status}
          </Text>
        </View>
      </View>
      {emote && <EmoteBubble key={emote.n} text={emote.text} name={player.name} />}
    </View>
  );
}

/** A soft glow that breathes around the chip while someone is on their last card. */
function Pulse({ on, tint }: { on: boolean; tint: string }) {
  const glow = useSharedValue(0);
  useEffect(() => {
    if (!on) {
      cancelAnimation(glow);
      glow.set(0);
      return;
    }
    glow.set(withRepeat(withTiming(1, { duration: 650 }), -1, true));
    return () => cancelAnimation(glow);
  }, [on, glow]);
  const style = useAnimatedStyle(() => ({ opacity: glow.get() * 0.55 }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.pulse, { borderColor: tint, shadowColor: tint }, style]}
    />
  );
}

const styles = StyleSheet.create({
  slot: { flex: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: radius.md,
    borderWidth: 2,
    backgroundColor: color.surface,
  },
  pulse: {
    ...StyleSheet.absoluteFill,
    margin: -6,
    borderRadius: radius.md + 6,
    borderWidth: 4,
  },
  ringBox: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmed: { opacity: 0.45 },
  initials: { color: color.white, fontFamily: font.uiBold, fontSize: 13 },
  text: { flex: 1 },
  name: { color: color.text, fontFamily: font.uiBold, fontSize: 15 },
  status: { color: color.textMuted, fontFamily: font.ui, fontSize: 13 },
});
