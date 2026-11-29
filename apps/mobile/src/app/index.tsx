import AsyncStorage from '@react-native-async-storage/async-storage';
import { MAX_PLAYERS, MIN_PLAYERS, type OnlinePlayer } from '@ochno/protocol';
import type { BotLevel } from '@ochno/engine';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { OnlineRow } from '@/components/OnlineRow';
import { Wordmark } from '@/components/Wordmark';
import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';
import { invitePlayer } from '@/game/invites';
import { useOnline } from '@/game/online';
import { describeJoinError, OnlineSession } from '@/game/onlineSession';
import { usePresence } from '@/game/presence';
import { clearActiveTable, loadActiveTable, type ActiveTable } from '@/net/activeTable';
import { loadAvatar, loadDisplayName } from '@/net/identity';
import { getServerUrl } from '@/net/serverUrl';
import { useServerHealth } from '@/net/useServerHealth';
import { APP_VARIANT } from '@/net/variant';

const PLAYERS_KEY = 'ochno.players';
const SIZES = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i);

type Busy = 'quick' | 'friends' | null;

export default function HomeScreen() {
  const { status, retry } = useServerHealth();
  const online = usePresence((s) => s.online);
  const connected = usePresence((s) => s.connected);
  const sent = usePresence((s) => s.sent);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<number | null>(null);
  const [players, setPlayers] = useState(2);
  const [level, setLevel] = useState<BotLevel>('normal');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [table, setTable] = useState<ActiveTable | null>(null);
  const [rejoining, setRejoining] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem(PLAYERS_KEY).then((saved) => {
      const n = Number(saved);
      if (SIZES.includes(n)) setPlayers(n);
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadDisplayName().then(setName);
      void loadAvatar().then(setAvatar);
      usePresence.getState().clearSent();
      // An online table you were still at when the app closed.
      if (!useOnline.getState().session) void loadActiveTable().then(setTable);
    }, []),
  );

  function choosePlayers(n: number) {
    setPlayers(n);
    void AsyncStorage.setItem(PLAYERS_KEY, String(n));
  }

  async function playOnline(kind: 'quick' | 'friends') {
    setBusy(kind);
    setError(null);
    try {
      const me = await loadDisplayName();
      const session =
        kind === 'quick'
          ? await OnlineSession.quick(me, players)
          : await OnlineSession.create(me, players);
      useOnline.getState().set(session);
      router.push('/lobby');
    } catch (e) {
      setError(describeJoinError(e));
    } finally {
      setBusy(null);
    }
  }

  async function invite(player: OnlinePlayer) {
    setError(null);
    try {
      await invitePlayer(player.id, players);
    } catch (e) {
      setError(describeJoinError(e));
    }
  }

  async function rejoin(saved: ActiveTable) {
    setRejoining(true);
    setError(null);
    try {
      const session = await OnlineSession.rejoin(saved, await loadDisplayName());
      useOnline.getState().set(session);
      setTable(null);
      router.push('/lobby');
    } catch {
      await clearActiveTable();
      setTable(null);
      setError('That table has ended.');
    } finally {
      setRejoining(false);
    }
  }

  const offline = status.kind === 'offline' || status.kind === 'outdated';

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Wordmark />
          <Pressable
            onPress={() => router.push('/profile')}
            accessibilityRole="button"
            accessibilityLabel={`Your profile, ${name}`}
            style={({ pressed }) => [styles.me, pressed && styles.pressed]}
          >
            <Avatar id={name} name={name || '?'} avatar={avatar} size={36} />
            <Text style={styles.meName} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {name}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Text style={styles.icon}>⚙</Text>
          </Pressable>
        </View>

        {table && (
          <View style={styles.rejoin}>
            <View style={styles.flex}>
              <Text style={styles.rejoinTitle}>{`You're still at table ${table.code}`}</Text>
              <Pressable
                onPress={() => {
                  void clearActiveTable();
                  setTable(null);
                }}
                accessibilityRole="button"
                hitSlop={8}
              >
                <Text style={styles.muted}>Leave it</Text>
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

        <View style={styles.section}>
          <Text style={styles.label}>PLAYERS</Text>
          <View style={styles.sizes} accessibilityRole="radiogroup">
            {SIZES.map((n) => (
              <Pressable
                key={n}
                onPress={() => choosePlayers(n)}
                accessibilityRole="radio"
                accessibilityLabel={`${n} players`}
                accessibilityState={{ checked: players === n }}
                style={[styles.size, players === n && styles.sizeActive]}
              >
                <Text style={[styles.sizeText, players === n && styles.sizeTextActive]}>{n}</Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            onPress={() => void playOnline('quick')}
            disabled={busy !== null || offline}
            accessibilityRole="button"
            accessibilityHint="Seats you with players online, bots fill empty seats"
            style={({ pressed }) => [styles.playButton, (pressed || offline) && styles.pressed]}
          >
            {busy === 'quick' ? (
              <ActivityIndicator color={color.ink} />
            ) : (
              <Text style={styles.playText}>Play online</Text>
            )}
          </Pressable>
          <View style={styles.row}>
            <Pressable
              onPress={() => void playOnline('friends')}
              disabled={busy !== null || offline}
              accessibilityRole="button"
              style={({ pressed }) => [styles.secondButton, (pressed || offline) && styles.pressed]}
            >
              {busy === 'friends' ? (
                <ActivityIndicator color={color.text} />
              ) : (
                <Text style={styles.secondText}>Play with friends</Text>
              )}
            </Pressable>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/game', params: { level, players: String(players) } })
              }
              accessibilityRole="button"
              style={({ pressed }) => [styles.secondButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondText}>Play vs bots</Text>
            </Pressable>
          </View>
          <View style={styles.levels} accessibilityRole="radiogroup">
            <Text style={styles.levelsLabel}>Bots</Text>
            {(['easy', 'normal', 'hard'] as const).map((l) => (
              <Pressable
                key={l}
                onPress={() => setLevel(l)}
                accessibilityRole="radio"
                accessibilityState={{ checked: level === l }}
                style={[styles.level, level === l && styles.levelActive]}
              >
                <Text style={[styles.levelText, level === l && styles.levelTextActive]}>
                  {l[0]!.toUpperCase() + l.slice(1)}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            onPress={() => router.push('/play')}
            accessibilityRole="button"
            style={styles.codeLink}
          >
            <Text style={styles.codeLinkText}>Have a table code? Join with it</Text>
          </Pressable>
          {error && <Text style={styles.error}>{error}</Text>}
          {status.kind === 'outdated' && (
            <Text style={styles.error}>
              This version of Ochno is out of date. Update it to play online.
            </Text>
          )}
          {status.kind === 'offline' && (
            <Pressable onPress={retry} accessibilityRole="button">
              <Text style={styles.error}>{"Can't reach the game server. Tap to try again."}</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.onlineHeader}>
            <Text style={styles.label}>ONLINE NOW</Text>
            {connected && <Text style={styles.count}>{`● ${online.length}`}</Text>}
          </View>
          {!connected ? (
            <Text style={styles.muted}>Connecting…</Text>
          ) : online.length === 0 ? (
            <Text style={styles.muted}>
              Nobody else is online right now. Play online and anyone who comes joins you, or bots
              do.
            </Text>
          ) : (
            online.map((p) => (
              <OnlineRow key={p.id} player={p} sent={sent[p.id]} onInvite={() => void invite(p)} />
            ))
          )}
        </View>

        {APP_VARIANT !== 'production' && (
          <View style={styles.devPanel}>
            <Text style={styles.devText} numberOfLines={1}>
              {`${APP_VARIANT} · ${getServerUrl()} · ${status.kind}`}
            </Text>
            {__DEV__ && (
              <Pressable onPress={() => router.push('/dev/cards')} accessibilityRole="button">
                <Text style={styles.devLink}>Card gallery</Text>
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  content: {
    flexGrow: 1,
    padding: space.lg,
    gap: space.lg,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  flex: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  me: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    maxWidth: 170,
    paddingLeft: 6,
    paddingRight: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
  },
  meName: { color: color.text, fontFamily: font.uiBold, fontSize: 14, flexShrink: 1 },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { color: color.text, fontSize: 20 },
  pressed: { opacity: 0.7 },
  section: { gap: space.sm },
  label: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 12, letterSpacing: 2 },
  sizes: { flexDirection: 'row', gap: space.sm },
  size: {
    flex: 1,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeActive: { backgroundColor: color.volt },
  sizeText: { color: color.text, fontFamily: font.display, fontSize: 20 },
  sizeTextActive: { color: color.ink },
  playButton: {
    height: 64,
    marginTop: space.sm,
    borderRadius: 20,
    backgroundColor: color.volt,
    borderBottomWidth: 4,
    borderBottomColor: '#C08F0C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: color.ink, fontFamily: font.uiBold, fontSize: 20 },
  row: { flexDirection: 'row', gap: space.sm },
  secondButton: {
    flex: 1,
    height: 56,
    borderRadius: 18,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondText: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  levels: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  levelsLabel: { color: color.textMuted, fontFamily: font.ui, fontSize: 13, marginRight: 2 },
  level: {
    flex: 1,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelActive: { backgroundColor: color.surfaceRaised },
  levelText: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 14 },
  levelTextActive: { color: color.text },
  codeLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  codeLinkText: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 14 },
  error: { color: color.volt, fontFamily: font.ui, fontSize: 14, textAlign: 'center' },
  onlineHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  count: { color: color.moss, fontFamily: font.uiBold, fontSize: 13 },
  muted: { color: color.textMuted, fontFamily: font.ui, fontSize: 14 },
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
  devPanel: { marginTop: 'auto', gap: 4, alignItems: 'center' },
  devText: { color: color.textMuted, fontFamily: font.ui, fontSize: 11 },
  devLink: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 12, padding: space.sm },
});
