import { createDeck, SUITS, type BotLevel } from '@ochno/engine';
import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Wordmark } from '@/components/Wordmark';
import { color, font, radius, space, suitColor } from '@/design/tokens';
import { useOnline } from '@/game/online';
import { OnlineSession } from '@/game/onlineSession';
import { clearActiveTable, loadActiveTable, type ActiveTable } from '@/net/activeTable';
import { loadDisplayName } from '@/net/identity';
import { getServerUrl } from '@/net/serverUrl';
import { useServerHealth, type ServerStatus } from '@/net/useServerHealth';

const deckSize = createDeck().length;

const STATUS_TEXT: Record<ServerStatus['kind'], string> = {
  checking: 'Checking…',
  online: 'Online',
  outdated: 'Server is on a different protocol version',
  offline: 'Offline',
};

const STATUS_COLOR: Record<ServerStatus['kind'], string> = {
  checking: color.textMuted,
  online: color.moss,
  outdated: color.volt,
  offline: color.ember,
};

export default function HomeScreen() {
  const { status, retry } = useServerHealth();
  const [level, setLevel] = useState<BotLevel>('normal');
  const [table, setTable] = useState<ActiveTable | null>(null);
  const [rejoining, setRejoining] = useState(false);
  const [rejoinError, setRejoinError] = useState<string | null>(null);

  // An online table you were still at when the app closed.
  useFocusEffect(
    useCallback(() => {
      if (useOnline.getState().session) return;
      void loadActiveTable().then(setTable);
    }, []),
  );

  async function rejoin(saved: ActiveTable) {
    setRejoining(true);
    setRejoinError(null);
    try {
      const session = await OnlineSession.rejoin(saved, (await loadDisplayName()) || 'Player');
      useOnline.getState().set(session);
      setTable(null);
      router.push('/lobby');
    } catch {
      await clearActiveTable();
      setTable(null);
      setRejoinError('That table has ended.');
    } finally {
      setRejoining(false);
    }
  }

  function forget() {
    void clearActiveTable();
    setTable(null);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.hero}>
        <Wordmark />
        <Text style={styles.tagline}>Every suit is a colour and a shape</Text>
        <View style={styles.suits}>
          {SUITS.map((suit) => (
            <View key={suit} style={[styles.swatch, { backgroundColor: suitColor[suit] }]} />
          ))}
        </View>
      </View>

      <View style={styles.play}>
        {table && (
          <View style={styles.rejoin}>
            <View style={styles.flex}>
              <Text style={styles.rejoinTitle}>{`You're still at table ${table.code}`}</Text>
              <Pressable onPress={forget} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.rejoinForget}>Leave it</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => void rejoin(table)}
              disabled={rejoining}
              accessibilityRole="button"
              style={({ pressed }) => [styles.rejoinButton, pressed && styles.pressed]}
            >
              {rejoining ? (
                <ActivityIndicator color={color.ink} />
              ) : (
                <Text style={styles.rejoinButtonText}>Rejoin</Text>
              )}
            </Pressable>
          </View>
        )}
        {rejoinError && <Text style={styles.note}>{rejoinError}</Text>}
        <Pressable
          onPress={() => router.push('/play')}
          style={({ pressed }) => [styles.playButton, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.playText}>Play online</Text>
        </Pressable>
        {status.kind === 'outdated' && (
          <Text style={styles.note}>
            This version of Ochno is out of date. Update it to play online.
          </Text>
        )}
        <Pressable
          onPress={() => router.push({ pathname: '/game', params: { level } })}
          style={({ pressed }) => [styles.botsButton, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.botsText}>Play vs bots</Text>
        </Pressable>
        <View style={styles.levels} accessibilityRole="radiogroup">
          {(['easy', 'normal', 'hard'] as const).map((l) => (
            <Pressable
              key={l}
              onPress={() => setLevel(l)}
              style={[styles.level, level === l && styles.levelActive]}
              accessibilityRole="radio"
              accessibilityState={{ checked: level === l }}
            >
              <Text style={[styles.levelText, level === l && styles.levelTextActive]}>
                {l[0]!.toUpperCase() + l.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.label}>DEVELOPMENT</Text>
        <Text style={styles.row}>Engine deck: {deckSize} cards</Text>
        <Text style={styles.row} numberOfLines={1}>
          Server: {getServerUrl()}
        </Text>
        <View style={styles.status}>
          <View style={[styles.statusDot, { backgroundColor: STATUS_COLOR[status.kind] }]} />
          <Text style={styles.row}>{STATUS_TEXT[status.kind]}</Text>
          {status.kind === 'offline' && (
            <Text style={styles.reason} numberOfLines={1}>
              {` · ${status.reason}`}
            </Text>
          )}
        </View>
        <Pressable
          onPress={retry}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>Check again</Text>
        </Pressable>
        <Link href="/dev/cards" asChild>
          <Pressable
            style={({ pressed }) => [styles.button, styles.secondary, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={[styles.buttonText, styles.secondaryText]}>Card gallery</Text>
          </Pressable>
        </Link>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: color.ink,
    padding: space.lg,
    justifyContent: 'space-between',
  },
  hero: { marginTop: space.xl * 2, gap: space.md },
  play: { gap: space.md },
  flex: { flex: 1 },
  rejoin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: color.volt,
    backgroundColor: color.surface,
  },
  rejoinTitle: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  rejoinForget: { color: color.textMuted, fontFamily: font.ui, fontSize: 14, marginTop: 2 },
  rejoinButton: {
    minWidth: 96,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: color.volt,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  rejoinButtonText: { color: color.ink, fontFamily: font.uiBold, fontSize: 16 },
  note: { color: color.volt, fontFamily: font.ui, fontSize: 14, textAlign: 'center' },
  playButton: {
    height: 64,
    borderRadius: 20,
    backgroundColor: color.volt,
    borderBottomWidth: 4,
    borderBottomColor: '#C08F0C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: color.ink, fontFamily: font.uiBold, fontSize: 20 },
  botsButton: {
    height: 58,
    borderRadius: 20,
    backgroundColor: color.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botsText: { color: color.ink, fontFamily: font.uiBold, fontSize: 18 },
  levels: { flexDirection: 'row', gap: space.sm },
  level: {
    flex: 1,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelActive: { backgroundColor: color.cream },
  levelText: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 14 },
  levelTextActive: { color: color.ink },
  tagline: { color: color.textMuted, fontSize: 16 },
  suits: { flexDirection: 'row', gap: space.sm },
  swatch: { width: 28, height: 28, borderRadius: radius.sm },
  panel: {
    backgroundColor: color.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.sm,
  },
  label: { color: color.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  row: { color: color.text, fontSize: 15 },
  status: { flexDirection: 'row', alignItems: 'center' },
  statusDot: { width: 10, height: 10, borderRadius: 5, marginRight: space.sm },
  reason: { color: color.textMuted, fontSize: 13, flexShrink: 1 },
  button: {
    marginTop: space.sm,
    backgroundColor: color.cream,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  pressed: { opacity: 0.8 },
  buttonText: { color: color.ink, fontSize: 16, fontWeight: '700' },
  secondary: { backgroundColor: color.surfaceRaised, marginTop: 0 },
  secondaryText: { color: color.text },
});
