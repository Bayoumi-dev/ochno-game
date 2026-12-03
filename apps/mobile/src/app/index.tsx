import AsyncStorage from '@react-native-async-storage/async-storage';
import { GAMES, type GameId, type OnlinePlayer } from '@ochno/protocol';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Avatar } from '@/components/Avatar';
import { GameArt } from '@/components/GameArt';
import { Logo } from '@/components/Logo';
import { OnlineRow } from '@/components/OnlineRow';
import { Wordmark } from '@/components/Wordmark';
import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';
import { GAME_INFO, isFight, playersKey } from '@/game/games';
import { invitePlayer } from '@/game/invites';
import { useOnline } from '@/game/online';
import { describeJoinError, OnlineSession } from '@/game/onlineSession';
import { usePresence } from '@/game/presence';
import { clearActiveTable, loadActiveTable, type ActiveTable } from '@/net/activeTable';
import { loadAvatar, loadDisplayName, loadPhotoUrl } from '@/net/identity';
import { getServerUrl } from '@/net/serverUrl';
import { useServerHealth } from '@/net/useServerHealth';
import { APP_VARIANT } from '@/net/variant';

/** Each game's tile colours: lit centre, dark edge. */
const TILE: Record<GameId, [string, string]> = {
  ochno: ['#16805F', '#0A4E3A'],
  dominoes: ['#A96A3E', '#3A1E0D'],
  ludo: ['#34479A', '#151D45'],
  fight: ['#FF9BB3', '#C2456A'],
  catfight: ['#8ED3CC', '#2C7C83'],
};

/** Games Club: pick a game, see who's online, rejoin a table you left. */
export default function HomeScreen() {
  const { status, retry } = useServerHealth();
  const online = usePresence((s) => s.online);
  const connected = usePresence((s) => s.connected);
  const sent = usePresence((s) => s.sent);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<number | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [table, setTable] = useState<ActiveTable | null>(null);
  const [rejoining, setRejoining] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void loadDisplayName().then(setName);
      void loadAvatar().then(setAvatar);
      void loadPhotoUrl().then(setPhoto);
      usePresence.getState().clearSent();
      // An online table you were still at when the app closed.
      if (!useOnline.getState().session) void loadActiveTable().then(setTable);
    }, []),
  );

  async function invite(player: OnlinePlayer, game: GameId) {
    setError(null);
    try {
      const saved = Number(await AsyncStorage.getItem(playersKey(game)));
      const players = saved >= 2 && saved <= 4 ? saved : game === 'ludo' ? 4 : 2;
      await invitePlayer(player.id, players, game);
    } catch (e) {
      setError(describeJoinError(e));
    }
  }

  function chooseGameFor(player: OnlinePlayer) {
    Alert.alert(`Invite ${player.name}`, 'Which game?', [
      ...GAMES.map((game) => ({
        text: GAME_INFO[game].name,
        onPress: () => void invite(player, game),
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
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

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Logo size={48} />
          <Pressable
            onPress={() => router.push('/profile')}
            accessibilityRole="button"
            accessibilityLabel={`Your profile, ${name}`}
            style={({ pressed }) => [styles.me, pressed && styles.pressed]}
          >
            <Avatar id={name} name={name || '?'} avatar={avatar} photoUrl={photo} size={32} />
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
          <Text style={styles.label}>PICK A GAME</Text>
          {GAMES.map((game) => {
            const playing = online.filter((p) => p.status === 'playing' && p.game === game).length;
            return (
              <Pressable
                key={game}
                onPress={() => router.push({ pathname: '/start', params: { game } })}
                accessibilityRole="button"
                accessibilityLabel={`${GAME_INFO[game].name}. ${GAME_INFO[game].tagline}`}
                style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
              >
                <Svg style={StyleSheet.absoluteFill}>
                  <Defs>
                    <RadialGradient id={`t-${game}`} cx="70%" cy="40%" rx="90%" ry="90%">
                      <Stop offset="0" stopColor={TILE[game][0]} />
                      <Stop offset="1" stopColor={TILE[game][1]} />
                    </RadialGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill={`url(#t-${game})`} />
                </Svg>
                <View
                  style={[
                    styles.tileArt,
                    game === 'ludo' && { right: 64, top: 10 },
                    game === 'dominoes' && { right: 58, top: 8 },
                    isFight(game) && { right: 58, top: 16 },
                  ]}
                >
                  <GameArt game={game} size={isFight(game) ? 170 : 140} />
                </View>
                <View style={styles.live}>
                  <View style={[styles.liveDot, playing === 0 && styles.liveDotIdle]} />
                  <Text style={styles.liveText}>
                    {playing > 0 ? `${playing} playing` : 'Play now'}
                  </Text>
                </View>
                <View style={styles.tileText}>
                  <Wordmark size={isFight(game) ? 22 : 30} text={GAME_INFO[game].wordmark} />
                  <Text style={styles.tagline}>{GAME_INFO[game].tagline}</Text>
                </View>
                <View style={styles.go}>
                  <Text style={styles.goText}>›</Text>
                </View>
              </Pressable>
            );
          })}
          <View style={styles.soon}>
            <Text style={styles.soonText}>More games coming soon</Text>
          </View>
          {error && <Text style={styles.error}>{error}</Text>}
          {status.kind === 'outdated' && (
            <Text style={styles.error}>
              This version of Games Club is out of date. Update it to play online.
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
              <OnlineRow
                key={p.id}
                player={p}
                sent={sent[p.id]}
                onInvite={() => chooseGameFor(p)}
              />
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
    minHeight: 44,
    maxWidth: 150,
    paddingLeft: 5,
    paddingRight: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
  },
  meName: { color: color.text, fontFamily: font.uiBold, fontSize: 13, flexShrink: 1 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { color: color.text, fontSize: 19 },
  pressed: { opacity: 0.7 },
  section: { gap: space.sm },
  label: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 12, letterSpacing: 2 },
  tile: {
    height: 160,
    borderRadius: 24,
    overflow: 'hidden',
    borderBottomWidth: 4,
    borderBottomColor: 'rgba(0,0,0,0.45)',
  },
  tilePressed: { transform: [{ scale: 0.98 }] },
  tileArt: { position: 'absolute', right: 18, top: 14 },
  live: {
    position: 'absolute',
    left: 16,
    top: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#5DCAA5' },
  liveDotIdle: { backgroundColor: color.volt },
  liveText: { color: color.text, fontFamily: font.uiBold, fontSize: 12 },
  tileText: { position: 'absolute', left: 16, bottom: 14 },
  tagline: { color: 'rgba(255,255,255,0.78)', fontFamily: font.ui, fontSize: 12, marginTop: 2 },
  go: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: color.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: { color: color.ink, fontSize: 24, fontWeight: '900', marginTop: -2 },
  soon: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#34363F',
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  soonText: { color: '#6E6F78', fontFamily: font.uiBold, fontSize: 13 },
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
