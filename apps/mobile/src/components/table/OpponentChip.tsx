import type { PlayerSummary } from '@ochno/engine';
import { StyleSheet, Text, View } from 'react-native';

import { color, font, radius, space } from '@/design/tokens';

type Props = {
  player: PlayerSummary;
  avatarColor: string;
  isTurn: boolean;
};

/** Opponent avatar, name and card count. Glows Volt on one card, Ember when catchable. */
export function OpponentChip({ player, avatarColor, isTurn }: Props) {
  const lastCard = player.cardCount === 1;
  const border = player.catchable
    ? color.ember
    : lastCard
      ? color.volt
      : isTurn
        ? 'rgba(246, 245, 236, 0.35)'
        : 'transparent';
  const status = player.catchable
    ? 'Catch them!'
    : lastCard
      ? '1 card!'
      : `${player.cardCount} cards`;

  return (
    <View
      style={[styles.chip, { borderColor: border }]}
      accessible
      accessibilityLabel={`${player.name}, ${status}${isTurn ? ', playing now' : ''}`}
    >
      <View style={[styles.avatar, { backgroundColor: avatarColor }]}>
        <Text style={[styles.initials, avatarColor === color.volt && { color: color.ink }]}>
          {player.name.slice(0, 2).toUpperCase()}
        </Text>
      </View>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {player.name}
        </Text>
        <Text
          style={[
            styles.status,
            lastCard && { color: color.volt },
            player.catchable && { color: color.ember },
          ]}
          numberOfLines={1}
        >
          {status}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 2,
    backgroundColor: color.surface,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: color.white, fontFamily: font.uiBold, fontSize: 13 },
  text: { flex: 1 },
  name: { color: color.text, fontFamily: font.uiBold, fontSize: 15 },
  status: { color: color.textMuted, fontFamily: font.ui, fontSize: 13 },
});
