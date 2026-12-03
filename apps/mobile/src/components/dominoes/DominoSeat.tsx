import type { AwayReason, Emote } from '@ochno/protocol';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOutUp, ZoomIn } from 'react-native-reanimated';

import { Avatar } from '@/components/Avatar';
import { Reaction } from '@/components/emotes/Reaction';
import { EmoteBubble } from '@/components/table/EmoteBubble';
import { TurnRing, type ClockProps } from '@/components/table/TurnClock';
import { color, font } from '@/design/tokens';

const AVATAR = 50;
/** The picture with its turn ring around it. */
export const SEAT_RING = 66;
export const SEAT_WIDTH = 92;
const RING = SEAT_RING;
const MAX_BACKS = 8;

type Props = {
  id: string;
  name: string;
  avatar: number | null;
  photoUrl?: string | null;
  count: number;
  /** Their points, when the match is played for points. */
  score: number | null;
  isTurn: boolean;
  clock: ClockProps | null;
  emote: { emote: Emote; n: number } | null;
  chat: { text: string; n: number } | null;
  /** A few words that pop up over them: "Pass", "+10". */
  shout: { text: string; n: number } | null;
  left: boolean;
  away: AwayReason | null;
  connected: boolean;
  onPress?: () => void;
};

/** An opponent across the table: picture with the turn ring, name, and their tiles' backs. */
export function DominoSeat(p: Props) {
  const status = p.left ? 'Left' : !p.connected ? 'Offline' : p.away ? 'Bot playing' : null;
  return (
    <View style={styles.seat}>
      <Pressable
        onPress={p.onPress}
        disabled={!p.onPress}
        accessible
        accessibilityRole={p.onPress ? 'button' : undefined}
        accessibilityLabel={`${p.name}, ${status ?? `${p.count} tiles`}${p.isTurn ? ', playing now' : ''}`}
        style={styles.picture}
      >
        {p.isTurn && <TurnRing size={RING} clock={p.clock} />}
        <Avatar
          id={p.id}
          name={p.name}
          avatar={p.avatar}
          photoUrl={p.photoUrl}
          size={AVATAR}
          style={(p.left || p.away || !p.connected) && styles.dim}
        />
        {!p.left && (
          <View style={[styles.count, p.count === 1 && styles.last]}>
            <Text style={styles.countText} allowFontScaling={false}>
              {p.count}
            </Text>
          </View>
        )}
        {p.emote && <Reaction key={p.emote.n} emote={p.emote.emote} name={p.name} />}
        {p.shout && <Shout key={p.shout.n} text={p.shout.text} />}
      </Pressable>
      <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {p.score === null ? p.name : `${p.name} · ${p.score}`}
      </Text>
      {status ? (
        <Text style={styles.status} numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {status}
        </Text>
      ) : (
        <View style={styles.backs} importantForAccessibility="no-hide-descendants">
          {Array.from({ length: Math.min(p.count, MAX_BACKS) }, (_, i) => (
            <View key={i} style={styles.back} />
          ))}
        </View>
      )}
      {p.chat && <EmoteBubble key={p.chat.n} text={p.chat.text} name={p.name} />}
    </View>
  );
}

/** A word that pops up over a player. */
export function Shout({ text }: { text: string }) {
  return (
    <Animated.View
      entering={ZoomIn.springify().damping(11)}
      exiting={FadeOutUp.duration(200)}
      pointerEvents="none"
      style={styles.shout}
    >
      <Text style={styles.shoutText} allowFontScaling={false}>
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  seat: { width: SEAT_WIDTH, alignItems: 'center' },
  picture: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.45 },
  count: {
    position: 'absolute',
    right: 2,
    bottom: 3,
    minWidth: 24,
    height: 24,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: color.ink,
    backgroundColor: color.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  last: { backgroundColor: color.volt },
  countText: { color: color.ink, fontFamily: font.uiBold, fontSize: 13, lineHeight: 16 },
  name: { color: color.text, fontFamily: font.uiBold, fontSize: 14, maxWidth: '100%' },
  status: { color: 'rgba(246,245,236,0.75)', fontFamily: font.ui, fontSize: 12 },
  backs: { flexDirection: 'row', gap: 2, marginTop: 3, height: 18 },
  back: {
    width: 9,
    height: 17,
    borderRadius: 2.5,
    backgroundColor: '#EFE7D0',
    borderBottomWidth: 2,
    borderBottomColor: '#BFB08A',
  },
  shout: {
    position: 'absolute',
    top: -2,
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: color.volt,
    zIndex: 12,
    elevation: 6,
  },
  shoutText: { color: color.ink, fontFamily: font.uiBold, fontSize: 14 },
});
