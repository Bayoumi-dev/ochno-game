import AsyncStorage from '@react-native-async-storage/async-storage';
import { DOMINO_MODES, DOMINO_TARGETS, type DominoRules } from '@ochno/dominoes';
import {
  dominoRulesOf,
  dominoTableId,
  DominoTableId,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type OnlinePlayer,
  type RoomSummary,
} from '@ochno/protocol';
import type { BotLevel } from '@ochno/engine';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { CreateRoomSheet, type NewRoom } from '@/components/CreateRoomSheet';
import { FighterPicker } from '@/components/fight/FighterPicker';
import { HowToDominoes } from '@/components/dominoes/HowToDominoes';
import { HowToFight } from '@/components/fight/HowToFight';
import type { FighterName } from '@/components/fight/sprites';
import { GameArt } from '@/components/GameArt';
import { OnlineRow } from '@/components/OnlineRow';
import { Wordmark } from '@/components/Wordmark';
import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';
import { useMusic } from '@/feel/music';
import {
  DOMINO_HELP_KEY,
  DOMINO_MODE_NAME,
  DOMINO_TABLE_KEY,
  dominoLabel,
  FIGHT_HELP_KEY,
  fighterKey,
  GAME_INFO,
  gameScreen,
  isFight,
  isGameId,
  LUDO_GOAL_KEY,
  playersKey,
} from '@/game/games';
import { invitePlayer } from '@/game/invites';
import { useOnline } from '@/game/online';
import { describeJoinError, OnlineSession } from '@/game/onlineSession';
import { usePresence } from '@/game/presence';
import { api } from '@/net/api';
import { loadDisplayName } from '@/net/identity';
import { useServerHealth } from '@/net/useServerHealth';

const SIZES = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i);
const MODE_HINT = { draw: 'Classic', block: 'No pile', fives: 'American' } as const;
const MODE_TEXT = {
  draw: 'No match? Draw from the pile until you can play.',
  block: 'No drawing: no match means you pass.',
  fives: 'Score whenever the open ends add up to a multiple of 5.',
} as const;
/** How often the room list refreshes while you look at it. */
const ROOMS_REFRESH_MS = 5000;

type Busy = 'quick' | 'create' | string | null;

/**
 * One game's start: quick play with random people, create a public or private room, join a
 * public room from the list, or play against bots.
 */
export default function StartScreen() {
  const params = useLocalSearchParams<{ game?: string }>();
  const game = isGameId(params.game) ? params.game : 'ochno';
  const info = GAME_INFO[game];
  const { status, retry } = useServerHealth();
  const online = usePresence((s) => s.online);
  const connected = usePresence((s) => s.connected);
  const sent = usePresence((s) => s.sent);
  const [players, setPlayers] = useState(game === 'ludo' ? 4 : 2);
  const [level, setLevel] = useState<BotLevel>('normal');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [me, setMe] = useState('');
  /** Ludo: tokens home needed to win, 2 (quick) or 4 (classic). */
  const [goal, setGoal] = useState<2 | 4>(4);
  const ludo = game === 'ludo';
  /** Dudu Bubu fight: always two, and you pick your character. */
  const fight = isFight(game);
  const [fighter, setFighter] = useState<FighterName>('dudu');
  const [helpOpen, setHelpOpen] = useState(false);
  const dominoes = game === 'dominoes';
  const [rules, setRules] = useState<DominoRules>({ mode: 'draw', target: 0 });
  const table = dominoTableId(rules);
  const seats = fight ? 2 : players;
  useMusic(fight ? 'fightMenu' : null);

  useEffect(() => {
    void AsyncStorage.getItem(playersKey(game)).then((saved) => {
      const n = Number(saved);
      if (SIZES.includes(n)) setPlayers(n);
    });
    void loadDisplayName().then(setMe);
    if (fight || dominoes) {
      void AsyncStorage.getItem(fight ? FIGHT_HELP_KEY : DOMINO_HELP_KEY).then((seen) => {
        if (!seen) setHelpOpen(true);
      });
    }
    void AsyncStorage.getItem(DOMINO_TABLE_KEY).then((saved) => {
      const id = DominoTableId.safeParse(saved);
      if (id.success) setRules(dominoRulesOf(id.data));
    });
    void AsyncStorage.getItem(fighterKey(game)).then((saved) => {
      if (saved === 'dudu' || saved === 'bubu') setFighter(saved);
    });
    void AsyncStorage.getItem(LUDO_GOAL_KEY).then((saved) => {
      if (saved === '2' || saved === '4') setGoal(saved === '2' ? 2 : 4);
    });
  }, [game, fight, dominoes]);

  // The room list, refreshed while this screen is in front.
  useFocusEffect(
    useCallback(() => {
      usePresence.getState().clearSent();
      let stopped = false;
      const load = () =>
        api
          .rooms(game)
          .then((r) => !stopped && setRooms(r.rooms))
          .catch(() => !stopped && setRooms((old) => old ?? []));
      void load();
      const timer = setInterval(() => void load(), ROOMS_REFRESH_MS);
      return () => {
        stopped = true;
        clearInterval(timer);
      };
    }, [game]),
  );

  function closeHelp() {
    setHelpOpen(false);
    void AsyncStorage.setItem(fight ? FIGHT_HELP_KEY : DOMINO_HELP_KEY, '1');
  }

  function chooseFighter(f: FighterName) {
    setFighter(f);
    void AsyncStorage.setItem(fighterKey(game), f);
  }

  function chooseGoal(g: 2 | 4) {
    setGoal(g);
    void AsyncStorage.setItem(LUDO_GOAL_KEY, String(g));
  }

  function chooseRules(change: Partial<DominoRules>) {
    const next = { ...rules, ...change };
    setRules(next);
    void AsyncStorage.setItem(DOMINO_TABLE_KEY, dominoTableId(next));
  }

  function choosePlayers(n: number) {
    setPlayers(n);
    void AsyncStorage.setItem(playersKey(game), String(n));
  }

  async function open(make: () => Promise<OnlineSession>, kind: Busy) {
    setBusy(kind);
    setError(null);
    try {
      useOnline.getState().set(await make());
      router.push('/lobby');
      return true;
    } catch (e) {
      setError(describeJoinError(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function create(room: NewRoom) {
    setCreateError(null);
    setBusy('create');
    try {
      const session = await OnlineSession.create(
        game,
        await loadDisplayName(),
        fight ? 2 : room.players,
        {
          visibility: room.visibility,
          roomName: room.name,
          ...(ludo ? { goal } : {}),
          ...(fight ? { fighter } : {}),
          ...(dominoes ? { dominoTable: table } : {}),
        },
      );
      useOnline.getState().set(session);
      setCreateOpen(false);
      router.push('/lobby');
    } catch (e) {
      setCreateError(describeJoinError(e));
    } finally {
      setBusy(null);
    }
  }

  async function invite(player: OnlinePlayer) {
    setError(null);
    try {
      await invitePlayer(player.id, players, game);
    } catch (e) {
      setError(describeJoinError(e));
    }
  }

  const offline = status.kind === 'offline' || status.kind === 'outdated';
  const waiting = rooms?.filter((r) => r.status === 'lobby').length ?? 0;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            accessibilityRole="button"
            accessibilityLabel="Back to Games Club"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Text style={styles.icon}>‹</Text>
          </Pressable>
          <Wordmark size={34} text={info.wordmark} />
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Text style={styles.icon}>⚙</Text>
          </Pressable>
        </View>

        {!fight && !dominoes && (
          <View style={styles.art}>
            <GameArt game={game} size={game === 'ludo' ? 170 : 160} />
          </View>
        )}

        <View style={styles.section}>
          {fight && (
            <>
              <Text style={styles.label}>CHOOSE YOUR FIGHTER</Text>
              <FighterPicker
                cast={game === 'catfight' ? 'cats' : 'bears'}
                value={fighter}
                onChange={chooseFighter}
              />
              <Pressable
                onPress={() => setHelpOpen(true)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.help, pressed && styles.pressed]}
              >
                <Text style={styles.helpText}>❔ How to fight</Text>
              </Pressable>
            </>
          )}
          {!fight && <Text style={styles.label}>PLAYERS</Text>}
          {!fight && (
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
          )}

          {ludo && (
            <>
              <Text style={[styles.label, styles.goalLabel]}>GOAL</Text>
              <View style={styles.sizes} accessibilityRole="radiogroup">
                {([2, 4] as const).map((g) => (
                  <Pressable
                    key={g}
                    onPress={() => chooseGoal(g)}
                    accessibilityRole="radio"
                    accessibilityLabel={`${g} goals: first to get ${g} tokens home wins`}
                    accessibilityState={{ checked: goal === g }}
                    style={[styles.size, styles.goal, goal === g && styles.sizeActive]}
                  >
                    <Text style={[styles.goalText, goal === g && styles.sizeTextActive]}>
                      {`${g} goals`}
                    </Text>
                    <Text style={[styles.goalHint, goal === g && styles.sizeTextActive]}>
                      {g === 2 ? 'Quick game' : 'Classic'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {dominoes && (
            <>
              <Text style={[styles.label, styles.goalLabel]}>RULES</Text>
              <View style={styles.sizes} accessibilityRole="radiogroup">
                {DOMINO_MODES.map((mode) => {
                  const on = rules.mode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => chooseRules({ mode })}
                      accessibilityRole="radio"
                      accessibilityHint={MODE_TEXT[mode]}
                      accessibilityState={{ checked: on }}
                      style={[styles.size, styles.goal, on && styles.sizeActive]}
                    >
                      <Text style={[styles.goalText, on && styles.sizeTextActive]}>
                        {DOMINO_MODE_NAME[mode]}
                      </Text>
                      <Text style={[styles.goalHint, on && styles.sizeTextActive]}>
                        {MODE_HINT[mode]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.ruleText}>{MODE_TEXT[rules.mode]}</Text>
              <Text style={styles.label}>GOAL</Text>
              <View style={styles.sizes} accessibilityRole="radiogroup">
                {DOMINO_TARGETS.map((target) => {
                  const on = rules.target === target;
                  return (
                    <Pressable
                      key={target}
                      onPress={() => chooseRules({ target })}
                      accessibilityRole="radio"
                      accessibilityLabel={target ? `First to ${target} points` : 'One round'}
                      accessibilityState={{ checked: on }}
                      style={[styles.size, styles.goal, on && styles.sizeActive]}
                    >
                      <Text style={[styles.goalText, on && styles.sizeTextActive]}>
                        {target || '1 round'}
                      </Text>
                      <Text style={[styles.goalHint, on && styles.sizeTextActive]}>
                        {target ? 'points' : 'Quick game'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Pressable
                onPress={() => setHelpOpen(true)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.help, pressed && styles.pressed]}
              >
                <Text style={styles.helpText}>❔ How to play</Text>
              </Pressable>
            </>
          )}

          <Pressable
            onPress={() =>
              void open(() => OnlineSession.quick(game, me, seats, goal, fighter, table), 'quick')
            }
            disabled={busy !== null || offline}
            accessibilityRole="button"
            accessibilityHint="Seats you with random people online; bots fill empty seats"
            style={({ pressed }) => [styles.playButton, (pressed || offline) && styles.pressed]}
          >
            {busy === 'quick' ? (
              <ActivityIndicator color={color.ink} />
            ) : (
              <Text style={styles.playText}>⚡ Quick play</Text>
            )}
          </Pressable>
          <View style={styles.row}>
            <Pressable
              onPress={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
              disabled={busy !== null || offline}
              accessibilityRole="button"
              style={({ pressed }) => [styles.secondButton, (pressed || offline) && styles.pressed]}
            >
              <Text style={styles.secondText}>＋ Create room</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: gameScreen(game),
                  params: { level, players: String(seats), goal: String(goal), fighter, table },
                })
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
            <Text style={styles.label}>{`PUBLIC ROOMS${rooms ? ` · ${waiting}` : ''}`}</Text>
          </View>
          {rooms === null ? (
            <Text style={styles.muted}>Loading rooms…</Text>
          ) : rooms.length === 0 ? (
            <Text style={styles.muted}>
              No public rooms right now. Create one and others can join it.
            </Text>
          ) : (
            rooms.map((room) => (
              <RoomRow
                key={room.code}
                room={room}
                busy={busy === room.code}
                onJoin={() => void open(() => OnlineSession.join(room.code, me), room.code)}
              />
            ))
          )}
          <Pressable
            onPress={() => router.push('/play')}
            accessibilityRole="button"
            style={styles.codeLink}
          >
            <Text style={styles.codeLinkText}>Have a code? Join a private room</Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <View style={styles.onlineHeader}>
            <Text style={styles.label}>{`INVITE TO ${info.name.toUpperCase()}`}</Text>
            {connected && <Text style={styles.count}>{`● ${online.length}`}</Text>}
          </View>
          {!connected ? (
            <Text style={styles.muted}>Connecting…</Text>
          ) : online.length === 0 ? (
            <Text style={styles.muted}>Nobody else is online right now.</Text>
          ) : (
            online.map((p) => (
              <OnlineRow key={p.id} player={p} sent={sent[p.id]} onInvite={() => void invite(p)} />
            ))
          )}
        </View>
      </ScrollView>

      {fight && <HowToFight visible={helpOpen} onClose={closeHelp} />}
      {dominoes && <HowToDominoes visible={helpOpen} onClose={closeHelp} />}
      <CreateRoomSheet
        visible={createOpen}
        game={game}
        you={me}
        defaultPlayers={seats}
        fixedPlayers={fight ? 2 : undefined}
        busy={busy === 'create'}
        error={createError}
        onCreate={(room) => void create(room)}
        onClose={() => setCreateOpen(false)}
      />
    </SafeAreaView>
  );
}

/** A public room: host's picture, name, seats taken, and Join (or Full while it plays). */
function RoomRow({ room, busy, onJoin }: { room: RoomSummary; busy: boolean; onJoin: () => void }) {
  const open = room.status === 'lobby' && room.players < room.maxPlayers;
  return (
    <View style={styles.room}>
      <Avatar
        id={room.code}
        name={room.host.name}
        avatar={room.host.avatar}
        photoUrl={room.host.photoUrl}
        size={40}
      />
      <View style={styles.flex}>
        <Text style={styles.roomName} numberOfLines={1}>
          {room.name}
        </Text>
        <Text style={styles.roomSub} numberOfLines={1}>
          {room.status === 'playing'
            ? 'Playing now'
            : `${room.players} / ${room.maxPlayers} players${room.goal ? ` · ${room.goal} goals` : ''}${room.domino ? ` · ${dominoLabel(room.domino)}` : ''} · waiting`}
        </Text>
        <View style={styles.dots}>
          {Array.from({ length: room.maxPlayers }, (_, i) => (
            <View key={i} style={[styles.dot, i < room.players && styles.dotOn]} />
          ))}
        </View>
      </View>
      <Pressable
        onPress={onJoin}
        disabled={!open || busy}
        accessibilityRole="button"
        accessibilityLabel={open ? `Join ${room.name}` : `${room.name} is full`}
        style={({ pressed }) => [styles.join, !open && styles.joinOff, pressed && styles.pressed]}
      >
        {busy ? (
          <ActivityIndicator color={color.ink} />
        ) : (
          <Text style={[styles.joinText, !open && styles.joinTextOff]}>
            {open ? 'Join' : 'Full'}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  help: { alignSelf: 'center', paddingVertical: space.sm, paddingHorizontal: space.md },
  helpText: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 14 },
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
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { color: color.text, fontSize: 22 },
  pressed: { opacity: 0.7 },
  art: { alignItems: 'center' },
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
  goalLabel: { marginTop: space.sm },
  goal: { height: 58, gap: 1 },
  goalText: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  goalHint: { color: color.textMuted, fontFamily: font.ui, fontSize: 12 },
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
  ruleText: {
    color: '#C3C4CC',
    fontFamily: font.ui,
    fontSize: 14,
    lineHeight: 19,
    marginBottom: space.xs,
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
  room: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    padding: space.sm + 2,
    borderRadius: radius.md,
    backgroundColor: '#171922',
  },
  roomName: { color: color.text, fontFamily: font.uiBold, fontSize: 15 },
  roomSub: { color: color.textMuted, fontFamily: font.ui, fontSize: 12, marginTop: 2 },
  dots: { flexDirection: 'row', gap: 4, marginTop: 5 },
  dot: { width: 10, height: 10, borderRadius: 3, backgroundColor: '#34363F' },
  dotOn: { backgroundColor: '#5DCAA5' },
  join: {
    minWidth: 72,
    height: 40,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: color.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinOff: { backgroundColor: '#2C2C2A' },
  joinText: { color: color.ink, fontFamily: font.uiBold, fontSize: 15 },
  joinTextOff: { color: color.textMuted },
});
