import type { PlayerSummary } from '@ochno/engine';
import type { AwayReason } from '@ochno/protocol';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { Avatar } from '@/components/Avatar';
import { cardColor, color, font, radius } from '@/design/tokens';
import { anchorRef } from '@/feel/flights';

import { EmoteBubble } from './EmoteBubble';
import { TurnRing, useSecondsLeft, type ClockProps } from './TurnClock';

/** Space between an avatar and its turn ring, on each side. */
const RING_GAP = 8;
/** Name and card backs under an opponent's avatar. */
const LABEL_HEIGHT = 40;
const MAX_BACKS = 6;

/** Sizes for one table: phones as designed, tablets a size up. */
export function seatMetrics(large: boolean) {
  const avatar = large ? 64 : 52;
  const youAvatar = large ? 56 : 46;
  const ring = avatar + RING_GAP * 2;
  const youRing = youAvatar + RING_GAP * 2;
  return {
    avatar,
    ring,
    youAvatar,
    youRing,
    /** Width of an opponent's seat (name included). */
    width: Math.max(84, ring + 20),
    /** Height of an opponent's seat, from the top of the ring to the card backs. */
    height: ring + LABEL_HEIGHT,
  };
}
export type SeatMetrics = ReturnType<typeof seatMetrics>;

/** Kept short: seats are narrow. A bot plays for all of these. */
const AWAY_TEXT: Record<AwayReason, string> = { idle: 'away', offline: 'offline' };

export type OpponentSeatProps = {
  player: PlayerSummary;
  /** Their profile picture, when known. */
  avatar?: number | null;
  /** Their own photo, when they uploaded one. */
  photoUrl?: string | null;
  /** Online: they left the match (out of the game). */
  left?: boolean;
  /** Online: the chat line they just wrote. */
  chat?: { text: string; n: number } | null;
  isTurn: boolean;
  /** Their running turn clock (people only; a bot's turn has none). */
  clock: ClockProps | null;
  /** Online: a bot is playing for them. */
  away: AwayReason | null;
  /** Online: false while their connection is down. */
  connected: boolean;
  /** Online: the reaction they just sent. */
  emote: { text: string; n: number } | null;
  /** Online, people only: opens block / report. */
  onPress?: () => void;
};

/**
 * An opponent seated at the table: avatar with their card count, name and card backs.
 * A ring marks their turn; it pulses Volt on one card and Ember when they can be caught.
 * Cards fly to and from the avatar.
 */
export function OpponentSeat({
  player,
  avatar,
  photoUrl,
  left = false,
  chat,
  isTurn,
  clock,
  away,
  connected,
  emote,
  onPress,
  m,
}: OpponentSeatProps & { m: SeatMetrics }) {
  const lastCard = player.cardCount === 1;
  const dimmed = left || Boolean(away) || !connected;
  const awayText = left ? 'left' : away ? AWAY_TEXT[away] : !connected ? 'offline' : null;
  const tint = player.catchable ? color.ember : lastCard ? color.volt : null;
  const cards = lastCard ? '1 card!' : `${player.cardCount} cards`;
  const label = [
    player.name,
    player.catchable ? `${cards}, catch them!` : cards,
    left ? 'left the game' : away ? 'a bot is playing for them' : !connected ? 'offline' : null,
    isTurn ? 'playing now' : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={{ width: m.width }}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        style={styles.seat}
        accessible
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityHint={onPress ? 'Block or report this player' : undefined}
        accessibilityLabel={label}
      >
        <View style={{ width: m.ring, height: m.ring }}>
          {tint && <Pulse size={m.ring} tint={tint} />}
          {isTurn && <TurnRing size={m.ring} clock={clock} />}
          <View ref={anchorRef(`seat:${player.id}`)} style={[styles.center, { inset: RING_GAP }]}>
            <Avatar
              id={player.id}
              name={player.name}
              avatar={avatar}
              photoUrl={photoUrl}
              size={m.avatar}
              style={dimmed && styles.dimmed}
            />
          </View>
          {emote && (
            <EmoteBubble key={emote.n} text={emote.text} name={player.name} placement="over" big />
          )}
          <View
            style={[
              styles.count,
              { right: RING_GAP - 8, bottom: RING_GAP - 4 },
              tint && { backgroundColor: tint },
            ]}
          >
            <Text allowFontScaling={false} style={styles.countText}>
              {player.cardCount}
            </Text>
          </View>
        </View>
        <Text maxFontSizeMultiplier={1.3} style={styles.name} numberOfLines={1}>
          {player.name}
        </Text>
        {awayText ? (
          <Text maxFontSizeMultiplier={1.3} style={styles.away} numberOfLines={1}>
            {awayText}
          </Text>
        ) : (
          <Backs count={player.cardCount} />
        )}
      </Pressable>
      {chat && <EmoteBubble key={chat.n} text={chat.text} name={player.name} />}
    </View>
  );
}

type Pill = { label: string; a11y?: string; onPress: () => void };

type YouSeatProps = {
  m: SeatMetrics;
  /** Your profile picture. */
  avatar?: number | null;
  /** Your own photo. */
  photoUrl?: string | null;
  isTurn: boolean;
  clock: ClockProps | null;
  emote: { text: string; n: number } | null;
  /** The chat line you just wrote. */
  chat?: { text: string; n: number } | null;
  /** Left of your avatar, e.g. Pass after drawing a playable card. */
  side: Pill | null;
  /** Right of your avatar: "Ochno!" or a catch, only while you can. */
  shout: Pill | null;
};

/** Your place at the bottom of the table, with the moves that aren't cards beside it. */
export function YouSeat({
  m,
  avatar,
  photoUrl,
  isTurn,
  clock,
  emote,
  chat,
  side,
  shout,
}: YouSeatProps) {
  return (
    <View style={[styles.youRow, { height: m.youRing }]}>
      <View style={[styles.slot, styles.slotLeft]}>
        {side && (
          <Animated.View key={side.label} entering={ZoomIn.springify().damping(14)}>
            <Pressable
              onPress={side.onPress}
              accessibilityRole="button"
              accessibilityLabel={side.a11y ?? side.label}
              style={({ pressed }) => [styles.pill, styles.sidePill, pressed && styles.pressed]}
            >
              <Text maxFontSizeMultiplier={1.3} style={styles.sideText} numberOfLines={1}>
                {side.label}
              </Text>
            </Pressable>
          </Animated.View>
        )}
      </View>
      <View style={{ width: m.youRing, height: m.youRing }}>
        {isTurn && <TurnRing size={m.youRing} clock={clock} own />}
        <YouAvatar
          m={m}
          avatar={avatar ?? null}
          photoUrl={photoUrl ?? null}
          clock={isTurn ? clock : null}
        />
        {emote && <EmoteBubble key={emote.n} text={emote.text} name="You" placement="over" big />}
        {chat && !emote && (
          <EmoteBubble key={chat.n} text={chat.text} name="You" placement="center" />
        )}
      </View>
      <View style={[styles.slot, styles.slotRight]}>{shout && <ShoutPill pill={shout} />}</View>
    </View>
  );
}

/** Your own picture; without one, a circle that says YOU. */
const YOU_FILL = '#FAC775';
const YOU_INK = '#412402';

function YouAvatar({
  m,
  avatar,
  photoUrl,
  clock,
}: {
  m: SeatMetrics;
  avatar: number | null;
  photoUrl: string | null;
  clock: ClockProps | null;
}) {
  const seconds = useSecondsLeft(clock?.deadline ?? null);
  return (
    <View
      style={[styles.center, { inset: RING_GAP }]}
      accessible
      accessibilityLabel={clock ? `You, ${seconds} seconds left in your turn` : 'You'}
    >
      {avatar !== null || photoUrl ? (
        <Avatar id="you" name="You" avatar={avatar} photoUrl={photoUrl} size={m.youAvatar} />
      ) : (
        <View
          style={[
            styles.you,
            { width: m.youAvatar, height: m.youAvatar, borderRadius: m.youAvatar / 2 },
          ]}
        >
          <Text allowFontScaling={false} style={[styles.youText, { fontSize: m.youAvatar * 0.3 }]}>
            YOU
          </Text>
        </View>
      )}
    </View>
  );
}

/** The big Volt "Ochno!": pops in when you can call it, squashes when you shout it. */
function ShoutPill({ pill }: { pill: Pill }) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({
    transform: [{ scaleX: 2 - scale.get() }, { scaleY: scale.get() }],
  }));
  const press = () => {
    scale.set(
      withSequence(
        withTiming(0.82, { duration: 70 }),
        withSpring(1, { damping: 6, stiffness: 260 }),
      ),
    );
    pill.onPress();
  };
  return (
    <Animated.View
      key={pill.label}
      entering={ZoomIn.springify().damping(12)}
      exiting={FadeOut.duration(150)}
      style={style}
    >
      <Pressable
        onPress={press}
        accessibilityRole="button"
        accessibilityLabel={pill.a11y ?? pill.label}
        style={({ pressed }) => [styles.pill, styles.shout, pressed && styles.pressed]}
      >
        <Text maxFontSizeMultiplier={1.3} style={styles.shoutText} numberOfLines={1}>
          {pill.label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

/** A few tiny card backs: how big their hand looks from across the table. */
function Backs({ count }: { count: number }) {
  const shown = Math.min(count, MAX_BACKS);
  return (
    <View style={styles.backs} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: shown }, (_, i) => (
        <View key={i} style={[styles.back, i > 0 && styles.backOverlap]} />
      ))}
    </View>
  );
}

/** A soft glow that breathes around the avatar while someone is on their last card. */
function Pulse({ size, tint }: { size: number; tint: string }) {
  const glow = useSharedValue(0);
  useEffect(() => {
    glow.set(withRepeat(withTiming(1, { duration: 650 }), -1, true));
    return () => cancelAnimation(glow);
  }, [glow]);
  const style = useAnimatedStyle(() => ({ opacity: 0.15 + glow.get() * 0.5 }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pulse,
        { width: size, height: size, borderRadius: size / 2, borderColor: tint },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  seat: { alignItems: 'center' },
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.45 },
  you: { alignItems: 'center', justifyContent: 'center', backgroundColor: YOU_FILL },
  youText: { color: YOU_INK, fontFamily: font.uiBold },
  count: {
    position: 'absolute',
    minWidth: 26,
    height: 26,
    paddingHorizontal: 5,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: color.ink,
    backgroundColor: color.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { color: color.ink, fontFamily: font.uiBold, fontSize: 13, lineHeight: 16 },
  name: {
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 14,
    marginTop: 1,
    maxWidth: '100%',
  },
  away: {
    color: color.textMuted,
    fontFamily: font.ui,
    fontSize: 12,
    marginTop: 1,
  },
  backs: { flexDirection: 'row', marginTop: 3, height: 17 },
  back: {
    width: 12,
    height: 17,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: cardColor.backRing,
    backgroundColor: cardColor.backBody,
  },
  backOverlap: { marginLeft: -5 },
  pulse: { position: 'absolute', left: 0, top: 0, borderWidth: 4 },
  youRow: { flexDirection: 'row', alignItems: 'center', width: '100%' },
  slot: { flex: 1, flexDirection: 'row', paddingHorizontal: 8 },
  slotLeft: { justifyContent: 'flex-end' },
  slotRight: { justifyContent: 'flex-start' },
  pill: {
    height: 48,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidePill: {
    backgroundColor: color.surfaceRaised,
    borderWidth: 1,
    borderColor: 'rgba(246, 245, 236, 0.18)',
  },
  sideText: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  shout: {
    backgroundColor: color.volt,
    borderBottomWidth: 4,
    borderBottomColor: '#C08F0C',
    boxShadow: '0 0 0 5px rgba(255, 194, 26, 0.28)',
  },
  shoutText: { color: color.ink, fontFamily: font.uiBold, fontSize: 18 },
  pressed: { opacity: 0.8 },
});
