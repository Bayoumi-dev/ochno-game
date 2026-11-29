import { isRoomCode, normalizeRoomCode, ROOM_CODE_LENGTH } from '@ochno/protocol';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackLink, Button, SectionLabel } from '@/components/ui';
import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';
import { useOnline } from '@/game/online';
import { describeJoinError, OnlineSession } from '@/game/onlineSession';
import { loadDisplayName } from '@/net/identity';

/** Join a friend's table with its code (typed, or from a shared invite link). */
export default function JoinWithCode() {
  const params = useLocalSearchParams<{ code?: string; invited?: string }>();
  const invited = params.invited === '1' && Boolean(params.code);
  const [code, setCode] = useState(params.code ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cleanCode = normalizeRoomCode(code);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const session = await OnlineSession.join(cleanCode, await loadDisplayName());
      useOnline.getState().set(session);
      router.replace('/lobby');
    } catch (e) {
      setError(describeJoinError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <BackLink onPress={() => router.back()} />
          <Text style={styles.title} accessibilityRole="header">
            Join a table
          </Text>
          {invited && (
            <Text style={styles.invite} accessibilityLiveRegion="polite">
              {`You're invited to table ${params.code}. Tap Join table.`}
            </Text>
          )}
          <SectionLabel>TABLE CODE</SectionLabel>
          <TextInput
            value={code}
            onChangeText={(t) => setCode(normalizeRoomCode(t).slice(0, ROOM_CODE_LENGTH))}
            placeholder="ABC123"
            placeholderTextColor={color.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus={!invited}
            style={[styles.input, styles.codeInput]}
            accessibilityLabel="Table code"
          />
          <Button
            label="Join table"
            variant="volt"
            onPress={() => void join()}
            disabled={!isRoomCode(cleanCode)}
            busy={busy}
          />
          {error && (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {error}
            </Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  flex: { flex: 1 },
  content: {
    padding: space.lg,
    gap: space.sm,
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
  input: {
    height: 56,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 18,
    paddingHorizontal: space.md,
  },
  codeInput: { letterSpacing: 6, fontSize: 24, textAlign: 'center', marginBottom: space.sm },
  error: { color: color.ember, fontFamily: font.uiBold, fontSize: 15, marginTop: space.lg },
  invite: {
    color: color.ink,
    backgroundColor: color.volt,
    fontFamily: font.uiBold,
    fontSize: 15,
    padding: space.md,
    borderRadius: radius.md,
    overflow: 'hidden',
    marginBottom: space.md,
  },
});
