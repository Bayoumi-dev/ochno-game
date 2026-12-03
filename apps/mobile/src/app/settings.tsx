import { PROTOCOL_VERSION } from '@ochno/protocol';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackLink, Button, SectionLabel, ToggleRow } from '@/components/ui';
import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';
import { useSettings } from '@/feel/settings';
import { useAccount } from '@/game/account';
import { useOnline } from '@/game/online';
import { clearActiveTable } from '@/net/activeTable';
import { api, ApiError } from '@/net/api';
import {
  accountInfo,
  linkGoogle,
  resetIdentity,
  signInWithGoogle,
  type AccountInfo,
} from '@/net/identity';

/** Sound, reactions, your account, the people you blocked, and deleting your account. */
export default function Settings() {
  const settings = useSettings();
  const { me, refresh } = useAccount();
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [busy, setBusy] = useState<'google' | 'delete' | string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      void accountInfo().then(setAccount);
    }, [refresh]),
  );

  const google = async () => {
    setBusy('google');
    setNote(null);
    try {
      const result = await linkGoogle();
      if (result === 'alreadyUsed') {
        Alert.alert(
          'Google account already in use',
          'That Google account already has Games Club progress. Switch this phone to it? Progress on this phone as a guest will be left behind.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Switch',
              onPress: () =>
                void signInWithGoogle()
                  .then(() => accountInfo().then(setAccount))
                  .then(() => refresh())
                  .catch((e: unknown) => setNote(String((e as Error).message ?? e))),
            },
          ],
        );
      } else if (result === 'linked') {
        setNote('Google is linked. Your progress now follows your Google account.');
      }
      setAccount(await accountInfo());
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const unblock = async (id: string) => {
    setBusy(id);
    try {
      await useAccount.getState().unblock(id);
    } catch (e) {
      setNote(e instanceof ApiError ? e.message : 'Could not unblock. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const deleteAccount = () => {
    Alert.alert(
      'Delete your account?',
      'Your name, stats, match history and block list are deleted for good. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusy('delete');
            try {
              await api.deleteAccount();
              useOnline.getState().leave();
              await clearActiveTable();
              await resetIdentity();
              useAccount.getState().clear();
              router.replace('/');
              Alert.alert('Account deleted', 'Everything tied to your account is gone.');
            } catch (e) {
              setNote(e instanceof ApiError ? e.message : 'Could not delete the account.');
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackLink onPress={() => router.back()} />
        <Text style={styles.title} accessibilityRole="header">
          Settings
        </Text>

        <SectionLabel>GAME</SectionLabel>
        <ToggleRow
          label="Sound"
          value={settings.sound}
          onChange={(sound) => settings.set({ sound })}
        />
        <ToggleRow
          label="Music"
          value={settings.music}
          onChange={(music) => settings.set({ music })}
        />
        <ToggleRow
          label="Vibration"
          value={settings.haptics}
          onChange={(haptics) => settings.set({ haptics })}
        />
        <ToggleRow
          label="Show reactions"
          hint="Other players' emotes at online tables"
          value={settings.emotes}
          onChange={(emotes) => settings.set({ emotes })}
        />

        <View style={styles.block}>
          <SectionLabel>ACCOUNT</SectionLabel>
          <Text style={styles.text}>
            {account?.kind === 'google'
              ? `Signed in with Google${account.email ? ` (${account.email})` : ''}. Your progress follows your Google account.`
              : account?.kind === 'guest'
                ? 'You play as a guest. Link Google to keep your progress if you change phones.'
                : 'Development identity, kept on this phone only. Google sign-in needs Supabase (see supabase/README.md).'}
          </Text>
          {account?.kind === 'guest' && (
            <Button
              label="Link Google"
              onPress={() => void google()}
              busy={busy === 'google'}
              style={styles.button}
            />
          )}
        </View>

        <View style={styles.block}>
          <SectionLabel>BLOCKED PLAYERS</SectionLabel>
          {me && me.blocked.length === 0 && (
            <Text style={styles.text}>
              {"Nobody. Tap a player at a table to block them; you won't be seated together again."}
            </Text>
          )}
          {me?.blocked.map((b) => (
            <View key={b.id} style={styles.row}>
              <Text style={styles.rowName}>{b.name}</Text>
              <Button
                label="Unblock"
                variant="secondary"
                onPress={() => void unblock(b.id)}
                busy={busy === b.id}
                style={styles.small}
              />
            </View>
          ))}
        </View>

        {note && (
          <Text style={styles.note} accessibilityLiveRegion="polite">
            {note}
          </Text>
        )}

        <View style={styles.block}>
          <SectionLabel>DANGER ZONE</SectionLabel>
          <Pressable
            onPress={deleteAccount}
            disabled={busy === 'delete'}
            accessibilityRole="button"
            style={({ pressed }) => [styles.delete, pressed && styles.pressed]}
          >
            <Text style={styles.deleteText}>
              {busy === 'delete' ? 'Deleting…' : 'Delete account'}
            </Text>
          </Pressable>
        </View>

        <Text style={styles.about}>
          {`Games Club ${Constants.expoConfig?.version ?? ''} · protocol ${PROTOCOL_VERSION}`}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  content: {
    padding: space.lg,
    gap: space.xs,
    paddingBottom: space.xl * 2,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  title: {
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 34,
    letterSpacing: -0.5,
    marginTop: space.md,
    marginBottom: space.lg,
  },
  block: { marginTop: space.xl, gap: space.sm },
  text: { color: color.textMuted, fontFamily: font.ui, fontSize: 15, lineHeight: 21 },
  button: { marginTop: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.sm,
    paddingLeft: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
  },
  rowName: { flex: 1, color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  small: { minWidth: 110, height: 44, backgroundColor: color.surfaceRaised },
  note: { color: color.volt, fontFamily: font.ui, fontSize: 15, marginTop: space.md },
  delete: {
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: color.ember,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  deleteText: { color: color.ember, fontFamily: font.uiBold, fontSize: 16 },
  about: {
    color: color.textMuted,
    fontFamily: font.ui,
    fontSize: 13,
    textAlign: 'center',
    marginTop: space.xl,
  },
});
