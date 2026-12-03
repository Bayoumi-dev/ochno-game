import type { OnlinePlayer } from '@ochno/protocol';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { gameName } from '@/game/games';
import { color, font, radius, space } from '@/design/tokens';
import type { SentStatus } from '@/game/presence';

const INVITE_LABEL: Record<SentStatus, string> = {
  sending: 'Sending…',
  sent: 'Sent…',
  accepted: 'Joining…',
  declined: 'Invite again',
  expired: 'Invite again',
  unavailable: 'Busy',
};

/** Someone online, with an Invite button that shows what happened to your invite. */
export function OnlineRow({
  player,
  sent,
  onInvite,
}: {
  player: OnlinePlayer;
  sent: SentStatus | undefined;
  onInvite: () => void;
}) {
  const playing = player.status === 'playing';
  const canInvite = !playing && (sent === undefined || sent === 'declined' || sent === 'expired');
  const label = playing ? 'Busy' : sent ? INVITE_LABEL[sent] : 'Invite';
  const note = sent === 'declined' ? 'Said not now' : sent === 'expired' ? 'No answer' : null;
  return (
    <View style={styles.player}>
      <Avatar
        id={player.id}
        name={player.name}
        avatar={player.avatar}
        photoUrl={player.photoUrl}
        size={40}
        dot={playing ? color.volt : color.moss}
      />
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {player.name}
        </Text>
        <Text style={styles.status} maxFontSizeMultiplier={1.3}>
          {note ?? (playing ? `Playing ${gameName(player.game)}` : 'In the menu')}
        </Text>
      </View>
      <Pressable
        onPress={onInvite}
        disabled={!canInvite}
        accessibilityRole="button"
        accessibilityLabel={canInvite ? `Invite ${player.name}` : `${player.name}: ${label}`}
        style={({ pressed }) => [
          styles.invite,
          !canInvite && styles.off,
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.inviteText, !canInvite && styles.offText]}>{label}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.sm,
    paddingLeft: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
  },
  name: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  status: { color: color.textMuted, fontFamily: font.ui, fontSize: 13 },
  invite: {
    minWidth: 104,
    height: 48,
    paddingHorizontal: space.md,
    borderRadius: 14,
    backgroundColor: color.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: { backgroundColor: color.surfaceRaised },
  inviteText: { color: color.ink, fontFamily: font.uiBold, fontSize: 14 },
  offText: { color: color.textMuted },
  pressed: { opacity: 0.7 },
});
