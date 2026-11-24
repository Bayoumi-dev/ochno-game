import { isRoomCode, normalizeRoomCode, ROOM_CODE_LENGTH } from '@ochno/protocol';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, SectionLabel } from '@/components/ui';
import { color, font, radius, space } from '@/design/tokens';
import { useOnline } from '@/game/online';
import { describeJoinError, OnlineSession } from '@/game/onlineSession';
import { loadDisplayName, saveDisplayName } from '@/net/identity';

/** Play online: pick a name, then create a table or join one with its code. */
export default function PlayOnline() {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loadDisplayName().then(setName);
  }, []);

  const cleanName = name.trim();
  const cleanCode = normalizeRoomCode(code);

  async function go(kind: 'create' | 'join') {
    setBusy(kind);
    setError(null);
    try {
      await saveDisplayName(cleanName);
      const session =
        kind === 'create'
          ? await OnlineSession.create(cleanName)
          : await OnlineSession.join(cleanCode, cleanName);
      useOnline.getState().set(session);
      router.replace('/lobby');
    } catch (e) {
      setError(describeJoinError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={12}>
            <Text style={styles.back}>‹ Back</Text>
          </Pressable>
          <Text style={styles.title} accessibilityRole="header">
            Play online
          </Text>

          <SectionLabel>YOUR NAME</SectionLabel>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="What should others call you?"
            placeholderTextColor={color.textMuted}
            maxLength={20}
            autoCapitalize="words"
            style={styles.input}
            accessibilityLabel="Your name"
          />

          <View style={styles.block}>
            <SectionLabel>START A TABLE</SectionLabel>
            <Text style={styles.help}>
              You get a code to share. Empty seats can be filled with bots.
            </Text>
            <Button
              label="Create table"
              variant="volt"
              onPress={() => void go('create')}
              disabled={!cleanName}
              busy={busy === 'create'}
            />
          </View>

          <View style={styles.block}>
            <SectionLabel>JOIN A FRIEND</SectionLabel>
            <TextInput
              value={code}
              onChangeText={(t) => setCode(normalizeRoomCode(t).slice(0, ROOM_CODE_LENGTH))}
              placeholder="ABC123"
              placeholderTextColor={color.textMuted}
              autoCapitalize="characters"
              autoCorrect={false}
              style={[styles.input, styles.codeInput]}
              accessibilityLabel="Table code"
            />
            <Button
              label="Join table"
              onPress={() => void go('join')}
              disabled={!cleanName || !isRoomCode(cleanCode)}
              busy={busy === 'join'}
            />
          </View>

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
  content: { padding: space.lg, gap: space.sm },
  back: { color: color.textMuted, fontFamily: font.ui, fontSize: 16 },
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
  block: { marginTop: space.xl },
  help: { color: color.textMuted, fontFamily: font.ui, fontSize: 14, marginBottom: space.md },
  error: { color: color.ember, fontFamily: font.uiBold, fontSize: 15, marginTop: space.lg },
});
