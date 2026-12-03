import type { Colour } from '@ochno/ludo';
import type { AwayReason, Emote } from '@ochno/protocol';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Reaction } from '@/components/emotes/Reaction';
import { EmoteBubble } from '@/components/table/EmoteBubble';
import { TurnRing, type ClockProps } from '@/components/table/TurnClock';
import { color, font } from '@/design/tokens';

import { Dice } from './Dice';
import { LUDO_COLOR } from './geometry';

export type SeatDice = {
  value: number | null;
  rollKey: number;
  active: boolean;
  waiting: boolean;
  onPress?: () => void;
};

type Props = {
  id: string;
  name: string;
  avatar: number | null;
  photoUrl?: string | null;
  colour: Colour;
  home: number;
  /** Tokens home needed to win (2 or 4). */
  goal: number;
  /** Which side of the screen: the picture sits on the outside edge. */
  align: 'left' | 'right';
  isTurn: boolean;
  clock: ClockProps | null;
  own?: boolean;
  dice: SeatDice | null;
  emote: { emote: Emote; n: number } | null;
  /** The chat line they just wrote. */
  chat?: { text: string; n: number } | null;
  /** They left the match: out of the game. */
  left?: boolean;
  away: AwayReason | null;
  connected: boolean;
  onPress?: () => void;
};

const AVATAR = 46;
const RING = 60;
const DICE = 42;

/** A player at a corner of the board: picture with the turn ring, name, and their dice. */
export function LudoSeat(p: Props) {
  const status = p.left
    ? 'Left the game'
    : !p.connected
      ? 'Offline'
      : p.away
        ? 'Bot playing'
        : `${p.home} / ${p.goal} home`;
  const picture = (
    <Pressable
      onPress={p.onPress}
      disabled={!p.onPress}
      accessibilityRole={p.onPress ? 'button' : undefined}
      accessibilityLabel={`${p.name}, ${status}`}
      style={styles.picture}
    >
      {p.isTurn && <TurnRing size={RING} clock={p.clock} own={p.own} />}
      <View style={[styles.frame, { borderColor: LUDO_COLOR[p.colour] }, p.left && styles.gone]}>
        <Avatar id={p.id} name={p.name} avatar={p.avatar} photoUrl={p.photoUrl} size={AVATAR - 6} />
      </View>
      {p.emote && <Reaction key={p.emote.n} emote={p.emote.emote} name={p.name} />}
    </Pressable>
  );
  const text = (
    <View style={[styles.text, p.align === 'right' && styles.textRight]}>
      <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {p.name}
      </Text>
      <Text style={styles.sub} numberOfLines={1} maxFontSizeMultiplier={1.2}>
        {status}
      </Text>
    </View>
  );
  const dice = p.dice ? (
    <Dice
      size={DICE}
      value={p.dice.value}
      rollKey={p.dice.rollKey}
      active={p.dice.active}
      waiting={p.dice.waiting}
      onPress={p.dice.onPress}
    />
  ) : (
    <View style={{ width: DICE }} />
  );
  const parts = p.align === 'left' ? [picture, text, dice] : [dice, text, picture];
  return (
    <View style={[styles.seat, p.align === 'right' && styles.seatRight]}>
      {parts.map((part, i) => (
        <View key={i}>{part}</View>
      ))}
      {p.chat && <EmoteBubble key={p.chat.n} text={p.chat.text} name={p.name} />}
    </View>
  );
}

const styles = StyleSheet.create({
  seat: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: RING },
  seatRight: { justifyContent: 'flex-end' },
  picture: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  frame: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  text: { maxWidth: 96 },
  gone: { opacity: 0.35 },
  textRight: { alignItems: 'flex-end' },
  name: {
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 14,
    textShadowColor: 'rgba(0,0,0,0.4)',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
  sub: { color: 'rgba(255,255,255,0.65)', fontFamily: font.ui, fontSize: 12 },
});
