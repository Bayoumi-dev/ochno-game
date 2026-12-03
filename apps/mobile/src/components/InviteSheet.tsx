import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Avatar } from '@/components/Avatar';
import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';
import { announce } from '@/feel/a11y';
import { gameName } from '@/game/games';
import { acceptInvite } from '@/game/invites';
import { describeJoinError } from '@/game/onlineSession';
import { usePresence } from '@/game/presence';

/** "Guest4821 invites you": shown over the menus while an invite is open. */
export function InviteSheet({ hidden }: { hidden: boolean }) {
  const invite = usePresence((s) => s.invite);
  const [joining, setJoining] = useState(false);
  // Tied to the invite it belongs to, so a new invite starts clean.
  const [error, setError] = useState<{ inviteId: string; text: string } | null>(null);
  const left = useSharedValue(1);

  useEffect(() => {
    if (!invite) return;
    announce(`${invite.from.name} invites you to play ${gameName(invite.game)}`);
    const remaining = Math.max(0, invite.expiresInMs - (Date.now() - invite.receivedAt));
    left.value = remaining / invite.expiresInMs;
    left.value = withTiming(0, { duration: remaining, easing: Easing.linear });
    // Expired on the server too; it says so, but don't leave a dead invite up meanwhile.
    const timer = setTimeout(() => usePresence.getState().reply(false), remaining + 500);
    return () => clearTimeout(timer);
  }, [invite, left]);

  const bar = useAnimatedStyle(() => ({ width: `${left.value * 100}%` }));

  if (!invite || hidden) return null;

  async function play() {
    if (!invite) return;
    setJoining(true);
    setError(null);
    try {
      await acceptInvite();
    } catch (e) {
      setError({ inviteId: invite.inviteId, text: describeJoinError(e) });
    } finally {
      setJoining(false);
    }
  }

  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={() => usePresence.getState().reply(false)}
    >
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <Avatar
            id={invite.from.id}
            name={invite.from.name}
            avatar={invite.from.avatar}
            photoUrl={invite.from.photoUrl}
            size={64}
          />
          <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
            {`${invite.from.name} invites you to ${gameName(invite.game)}`}
          </Text>
          <Text style={styles.sub} maxFontSizeMultiplier={1.3}>
            {`${invite.players} players · starts when you join`}
          </Text>
          <View style={styles.track}>
            <Animated.View style={[styles.fill, bar]} />
          </View>
          {error?.inviteId === invite.inviteId && <Text style={styles.error}>{error.text}</Text>}
          <View style={styles.buttons}>
            <Pressable
              onPress={() => usePresence.getState().reply(false)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, styles.no, pressed && styles.pressed]}
            >
              <Text style={styles.noText}>Not now</Text>
            </Pressable>
            <Pressable
              onPress={() => void play()}
              disabled={joining}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, styles.yes, pressed && styles.pressed]}
            >
              {joining ? (
                <ActivityIndicator color={color.ink} />
              ) : (
                <Text style={styles.yesText}>Play</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
  },
  card: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignItems: 'center',
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: color.volt,
    backgroundColor: color.surface,
  },
  title: {
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 20,
    marginTop: space.sm,
    textAlign: 'center',
  },
  sub: { color: color.textMuted, fontFamily: font.ui, fontSize: 14 },
  track: {
    width: 140,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: color.surfaceRaised,
    marginVertical: space.sm,
  },
  fill: { height: 6, backgroundColor: color.volt },
  error: { color: color.volt, fontFamily: font.ui, fontSize: 14, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: space.sm, alignSelf: 'stretch', marginTop: space.sm },
  button: { height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  no: { flex: 1, backgroundColor: color.surfaceRaised },
  yes: { flex: 1.4, backgroundColor: color.volt },
  noText: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  yesText: { color: color.ink, fontFamily: font.uiBold, fontSize: 17 },
  pressed: { opacity: 0.8 },
});
