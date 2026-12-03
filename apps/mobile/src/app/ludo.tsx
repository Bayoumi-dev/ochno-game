import {
  HOME_PROGRESS,
  movableTokens,
  type BotLevel,
  type Colour,
  type TokenIndex,
} from '@ochno/ludo';
import { LUDO_TURN_SECONDS, type Emote } from '@ochno/protocol';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, AVATARS } from '@/components/Avatar';
import { ChatSheet } from '@/components/ChatSheet';
import { Board } from '@/components/ludo/Board';
import { ROLL_MS } from '@/components/ludo/Dice';
import { cellOf, cornerOf, GRID, type Cell, type Corner } from '@/components/ludo/geometry';
import { LudoBackground, ludoColor } from '@/components/ludo/LudoBackground';
import { LudoSeat } from '@/components/ludo/LudoSeat';
import { Token } from '@/components/ludo/Token';
import { PlayerSheet, type SheetPlayer } from '@/components/PlayerSheet';
import { EmojiBar } from '@/components/table/EmojiBar';
import { MenuSheet } from '@/components/table/MenuSheet';
import { TopBar } from '@/components/table/TopBar';
import { Button } from '@/components/ui';
import { color, font, radius, space } from '@/design/tokens';
import { announce } from '@/feel/a11y';
import { EMOTE_TEXT } from '@/feel/emotes';
import { LUDO_HUMAN_ID, OfflineLudo, type LudoClient } from '@/game/ludoClient';
import { useOnline } from '@/game/online';
import { tokenKey, useLudo } from '@/game/useLudo';
import { loadAvatar, loadPhotoUrl } from '@/net/identity';

/** Offline bots are the people in the profile pictures, never the one you chose. */
function newOfflineLudo(
  level: BotLevel,
  seats: number,
  yourAvatar: number,
  goal: 2 | 4,
): OfflineLudo {
  const others = AVATARS.map((a, avatar) => ({ name: a.name, avatar })).filter(
    (a) => a.avatar !== yourAvatar,
  );
  const start = Math.floor(Math.random() * others.length);
  const picked = [...others.slice(start), ...others.slice(0, start)].slice(0, seats - 1);
  return new OfflineLudo(
    picked.map(({ name }) => ({ id: name.toLowerCase(), name, level })),
    LUDO_TURN_SECONDS * 1000,
    goal,
  );
}

function botAvatar(id: string): number | null {
  const i = AVATARS.findIndex((a) => a.name.toLowerCase() === id);
  return i === -1 ? null : i;
}

function seatCount(param: string | undefined): number {
  const n = Number(param);
  return Number.isInteger(n) && n >= 2 && n <= 4 ? n : 2;
}

/** Tokens sharing a square sit a little apart, and smaller. */
function stackOffsets(count: number, cell: number) {
  if (count <= 1) return [{ dx: 0, dy: 0, scale: 1 }];
  const d = cell * 0.2;
  if (count === 2)
    return [
      { dx: -d, dy: -d * 0.4, scale: 0.78 },
      { dx: d, dy: d * 0.4, scale: 0.78 },
    ];
  return [
    { dx: -d, dy: -d, scale: 0.68 },
    { dx: d, dy: -d, scale: 0.68 },
    { dx: -d, dy: d, scale: 0.68 },
    { dx: d, dy: d, scale: 0.68 },
  ];
}

/** Hold a roll on the roller's dice this long after a turn passes, so everyone sees it. */
const HOLD_ROLL_MS = 1400;
/** When it's your turn next, the last player's roll steps aside sooner so you can roll. */
const HOLD_BEFORE_YOURS_MS = ROLL_MS + 350;

/**
 * Ludo. Offline: you against 1–3 bots (`players=2|3|4`). Online (`mode=online`): the table
 * you joined in the lobby. Your colour is always bottom left.
 */
export default function LudoScreen() {
  const {
    level = 'normal',
    mode = 'offline',
    players,
    goal: goalParam,
  } = useLocalSearchParams<{
    level?: BotLevel;
    mode?: 'offline' | 'online';
    players?: string;
    goal?: string;
  }>();
  const online = mode === 'online';
  const seats = seatCount(players);
  const offlineGoal = goalParam === '2' ? 2 : 4;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const connectionLost = useOnline((s) => online && Boolean(s.snapshot?.closed));
  const reconnecting = useOnline((s) => online && Boolean(s.snapshot?.reconnecting));
  const lobby = useOnline((s) => (online ? (s.snapshot?.lobby ?? null) : null));
  const emotes = useOnline((s) => (online ? s.snapshot?.emotes : undefined));
  const bubbles = useOnline((s) => (online ? s.snapshot?.bubbles : undefined));
  const unread = useOnline((s) => (online ? (s.snapshot?.unread ?? 0) : 0));
  const [chatOpen, setChatOpen] = useState(false);
  const [yourPhoto, setYourPhoto] = useState<string | null>(null);
  const onlineMe = useOnline((s) => s.snapshot?.playerId ?? null);
  const me = online ? onlineMe : LUDO_HUMAN_ID;
  const [yourAvatar, setYourAvatar] = useState<number | null>(null);
  const [client, setClient] = useState<LudoClient | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sheetPlayer, setSheetPlayer] = useState<SheetPlayer | null>(null);
  // Clock for the dice: when a roll stops tumbling and leaves the roller's dice.
  const [now, setNow] = useState(() => Date.now());
  const sentVersion = useRef(-1);
  const g = useLudo(client, me);

  useEffect(() => {
    void loadAvatar().then(setYourAvatar);
    void loadPhotoUrl().then(setYourPhoto);
  }, []);

  useEffect(() => {
    if (!online) return;
    const session = useOnline.getState().session;
    if (!session) {
      router.replace('/');
      return;
    }
    const c = session.ludoClient();
    queueMicrotask(() => setClient(c));
    return () => useOnline.getState().leave();
  }, [online]);

  useEffect(() => {
    if (online || yourAvatar === null) return;
    const c = newOfflineLudo(level, seats, yourAvatar, offlineGoal);
    queueMicrotask(() => setClient(c));
  }, [level, online, seats, yourAvatar, offlineGoal]);

  const goHome = useCallback(() => router.replace('/'), []);
  const openMenu = useCallback(() => {
    setMenuOpen(true);
    return true;
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', openMenu);
    return () => sub.remove();
  }, [openMenu]);

  useEffect(() => {
    if (connectionLost) {
      Alert.alert('Connection lost', 'You were disconnected from the table.', [
        { text: 'Back home', onPress: goHome },
      ]);
    }
  }, [connectionLost, goHome]);

  // Re-render when a roll finishes tumbling, and when a held roll should leave the dice.
  const lastRoll = g.lastRoll;
  useEffect(() => {
    if (!lastRoll) return;
    const refresh = () => setNow(Date.now());
    const timers = [ROLL_MS, HOLD_BEFORE_YOURS_MS, HOLD_ROLL_MS].map((ms) =>
      setTimeout(refresh, ms + 30),
    );
    return () => timers.forEach(clearTimeout);
  }, [lastRoll]);

  const spoken = g.error ?? g.announcement;
  useEffect(() => {
    if (spoken) announce(spoken);
  }, [spoken]);

  const view = g.view;
  const mine = view?.players.find((p) => p.id === me);
  const you: Colour = mine?.colour ?? 'red';
  const playing = view?.status === 'playing';
  const turnId = view ? view.players[view.turn]?.id : undefined;
  const seatOf = (id: string) => lobby?.seats.find((s) => s.id === id);
  const away = Boolean(me && seatOf(me)?.away);
  const yourTurn = Boolean(playing && turnId === me && !away);
  const tumbling = Boolean(lastRoll && now - lastRoll.at < ROLL_MS);
  const hot: TokenIndex[] =
    yourTurn && view?.phase === 'move' && view.dice !== null && !tumbling && me
      ? movableTokens(view.tokens[me]!, view.dice)
      : [];
  // One real choice (or none that differ): move it for the player.
  const autoToken =
    hot.length > 0 && me && hot.every((t) => view!.tokens[me]![t] === view!.tokens[me]![hot[0]!])
      ? hot[0]!
      : null;
  const version = view?.version ?? -1;
  const send = g.send;
  useEffect(() => {
    if (autoToken === null || sentVersion.current === version) return;
    const t = setTimeout(() => {
      sentVersion.current = version;
      send({ type: 'move', token: autoToken });
    }, 260);
    return () => clearTimeout(t);
  }, [autoToken, version, send]);

  const roll = () => {
    if (!yourTurn || view?.phase !== 'roll' || sentVersion.current === version) return;
    sentVersion.current = version;
    send({ type: 'roll' });
  };
  const move = (token: TokenIndex) => {
    if (!hot.includes(token) || sentVersion.current === version) return;
    sentVersion.current = version;
    send({ type: 'move', token });
  };

  // Sizes: the board takes the width, leaving room for the seats above and below.
  const usable = height - insets.top - insets.bottom;
  const boardSize = Math.floor(
    Math.min(width - 16, usable - 64 - 2 * 76 - 60 - (online ? 48 : 0), 560),
  );
  const cell = boardSize / GRID;

  if (!view) {
    return (
      <View style={styles.screen}>
        <LudoBackground />
      </View>
    );
  }

  // Which player sits at each corner.
  const atCorner = (corner: Corner) => view.players.find((p) => cornerOf(p.colour, you) === corner);
  // The last roll stays on its roller's dice for a moment, so everyone sees it, even when it
  // passed the turn on (no moves).
  const holdMs = turnId === me && lastRoll?.playerId !== me ? HOLD_BEFORE_YOURS_MS : HOLD_ROLL_MS;
  const holding = lastRoll && now - lastRoll.at < holdMs ? lastRoll.playerId : null;
  const holder = holding ? view.players.find((p) => p.id === holding) : undefined;
  const passedOn = Boolean(holding && lastRoll?.passed);
  const diceOwner = holding ?? turnId;
  const emoteOf = (id: string) => {
    const e = emotes?.[id];
    return e ? { text: EMOTE_TEXT[e.emote], n: e.n } : null;
  };
  const clockFor = (id: string) =>
    playing && g.clock?.playerId === id && turnId === id && !seatOf(id)?.away
      ? { deadline: g.clock.deadline, totalMs: g.clock.totalMs }
      : null;

  const seatFor = (corner: Corner, align: 'left' | 'right') => {
    const p = atCorner(corner);
    if (!p) return <View style={styles.seatSlot} />;
    const isYou = p.id === me;
    const r = g.rolls[p.id];
    const owner = diceOwner === p.id;
    const showRoll = owner ? Boolean(r && (holding === p.id || view.phase === 'move')) : Boolean(r);
    const waiting = isYou && yourTurn && view.phase === 'roll' && !holding;
    const lobbySeat = seatOf(p.id);
    return (
      <View style={styles.seatSlot}>
        <LudoSeat
          id={p.id}
          name={isYou ? 'You' : p.name}
          avatar={isYou ? yourAvatar : online ? (lobbySeat?.avatar ?? null) : botAvatar(p.id)}
          photoUrl={isYou ? yourPhoto : (lobbySeat?.photoUrl ?? null)}
          chat={bubbles?.[p.id] ?? null}
          left={lobbySeat?.left ?? false}
          colour={p.colour}
          home={view.tokens[p.id]!.filter((t) => t >= HOME_PROGRESS).length}
          goal={view.rules.goal}
          align={align}
          isTurn={Boolean(playing && turnId === p.id)}
          clock={clockFor(p.id)}
          own={isYou}
          dice={{
            value: showRoll ? r!.value : null,
            rollKey: r?.n ?? 0,
            active: owner && playing,
            waiting,
            onPress: waiting ? roll : undefined,
          }}
          emote={emoteOf(p.id)}
          away={lobbySeat?.away ?? null}
          connected={lobbySeat?.connected ?? true}
          onPress={
            online && lobbySeat && !lobbySeat.isBot && !isYou
              ? () => setSheetPlayer({ id: p.id, name: p.name })
              : undefined
          }
        />
      </View>
    );
  };

  // Tokens, with the ones sharing a square spread out.
  const groups = new Map<string, string[]>();
  for (const p of view.players) {
    if (view.out.includes(p.id)) continue;
    view.tokens[p.id]!.forEach((progress, t) => {
      if (progress < 0) return;
      const [x, y] = cellOf(p.colour, progress, t, you);
      const k = `${x},${y}`;
      groups.set(k, [...(groups.get(k) ?? []), tokenKey(p.id, t)]);
    });
  }
  const stackOf = (key: string, cellAt: Cell) => {
    const group = groups.get(`${cellAt[0]},${cellAt[1]}`) ?? [key];
    const offsets = stackOffsets(group.length, cell);
    return offsets[Math.max(0, group.indexOf(key)) % offsets.length]!;
  };

  const turnPlayer = view.players.find((p) => p.id === turnId);
  const prompt = !playing
    ? ' '
    : tumbling && holder
      ? holder.id === me
        ? 'Rolling…'
        : `${holder.name} is rolling…`
      : passedOn && lastRoll && holder
        ? holder.id === me
          ? `You rolled a ${lastRoll.value} · no move`
          : `${holder.name} rolled a ${lastRoll.value}`
        : away && turnId === me
          ? 'A bot is playing your turn'
          : yourTurn
            ? view.phase === 'roll'
              ? 'Your turn · tap the dice'
              : tumbling
                ? 'Rolling…'
                : hot.length > 1 && autoToken === null
                  ? `You rolled a ${view.dice} · tap a token`
                  : `You rolled a ${view.dice}`
            : `${turnPlayer?.name ?? ''}'s turn`;

  const winner = view.winner ? view.players.find((p) => p.id === view.winner) : null;
  const votes = lobby?.rematchVotes ?? [];
  const voted = Boolean(me && votes.includes(me));

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <LudoBackground />
      <TopBar
        word="ludo"
        onMenu={openMenu}
        onChat={online ? () => setChatOpen(true) : undefined}
        unread={unread}
      />
      {reconnecting && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>Connection lost · reconnecting…</Text>
        </View>
      )}
      {!reconnecting && away && (
        <View style={[styles.banner, styles.awayBanner]}>
          <Text style={[styles.bannerText, styles.awayText]}>
            You ran out of time. A bot is playing for you.
          </Text>
          <Pressable
            onPress={() => useOnline.getState().session?.resume()}
            accessibilityRole="button"
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <Text style={styles.backText}>{"I'm back"}</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.middle}>
        <View style={[styles.seatRow, { width: boardSize }]}>
          {seatFor('TL', 'left')}
          {seatFor('TR', 'right')}
        </View>
        <View style={[styles.board, { width: boardSize, height: boardSize }]}>
          <Board size={boardSize} you={you} inPlay={view.players.map((p) => p.colour)} />
          {view.players.map((p) =>
            // A player who left is out: their tokens leave the board.
            view.out.includes(p.id)
              ? null
              : view.tokens[p.id]!.map((progress, t) => {
                  const key = tokenKey(p.id, t);
                  const motion = g.motions[key];
                  if (!motion) return null;
                  const isHot = p.id === me && hot.includes(t as TokenIndex) && autoToken === null;
                  return (
                    <Token
                      key={key}
                      colour={p.colour}
                      index={t}
                      you={you}
                      cell={cell}
                      motion={motion}
                      stack={
                        progress < 0
                          ? { dx: 0, dy: 0, scale: 1 }
                          : stackOf(key, cellOf(p.colour, progress, t, you))
                      }
                      hot={isHot}
                      label={`${p.id === me ? 'Your' : `${p.name}'s`} ${p.colour} token`}
                      onPress={isHot ? () => move(t as TokenIndex) : undefined}
                    />
                  );
                }),
          )}
        </View>
        <View style={[styles.seatRow, { width: boardSize }]}>
          {seatFor('BL', 'left')}
          {seatFor('BR', 'right')}
        </View>
        <View style={styles.status}>
          <Text style={[styles.prompt, yourTurn && styles.promptYours]} numberOfLines={1}>
            {prompt}
          </Text>
          <Text style={[styles.announcement, g.error && styles.error]} numberOfLines={1}>
            {g.error ?? g.announcement ?? ' '}
          </Text>
        </View>
      </View>
      {online && (
        <EmojiBar onPick={(emote: Emote) => useOnline.getState().session?.sendEmote(emote)} />
      )}

      <Modal
        visible={view.status === 'over'}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={goHome}
      >
        <View style={styles.backdrop}>
          <View style={styles.card}>
            {winner && (
              <Avatar
                id={winner.id}
                name={winner.name}
                avatar={
                  winner.id === me
                    ? yourAvatar
                    : online
                      ? (seatOf(winner.id)?.avatar ?? null)
                      : botAvatar(winner.id)
                }
                photoUrl={winner.id === me ? yourPhoto : (seatOf(winner.id)?.photoUrl ?? null)}
                size={84}
              />
            )}
            <Text style={styles.title} accessibilityRole="header">
              {winner?.id === me ? 'You win!' : `${winner?.name ?? 'Someone'} wins`}
            </Text>
            <Text style={styles.sub}>
              {winner?.id === me
                ? `${view.rules.goal === 2 ? 'Two' : 'All four'} tokens home first.`
                : 'Better luck next game.'}
            </Text>
            <View style={styles.buttons}>
              {online ? (
                <Button
                  label={voted ? 'Waiting for the others…' : 'Rematch'}
                  variant="volt"
                  disabled={voted}
                  onPress={() => useOnline.getState().session?.rematch()}
                />
              ) : (
                <Button
                  label="Play again"
                  variant="volt"
                  onPress={() =>
                    setClient(newOfflineLudo(level, seats, yourAvatar ?? 0, offlineGoal))
                  }
                />
              )}
              <Button label="Home" variant="secondary" onPress={goHome} />
            </View>
          </View>
        </View>
      </Modal>

      <MenuSheet
        visible={menuOpen}
        online={online}
        onResume={() => setMenuOpen(false)}
        onLeave={() => {
          setMenuOpen(false);
          goHome();
        }}
      />
      {online && (
        <PlayerSheet
          player={sheetPlayer}
          tableCode={lobby?.code ?? ''}
          onClose={() => setSheetPlayer(null)}
        />
      )}
      {online && (
        <ChatSheet
          visible={chatOpen}
          onClose={() => setChatOpen(false)}
          seats={lobby?.seats ?? []}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: ludoColor.edge },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  seatRow: { flexDirection: 'row', justifyContent: 'space-between', minHeight: 64 },
  seatSlot: { flex: 1 },
  board: {
    borderRadius: 14,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  status: { alignItems: 'center', paddingHorizontal: space.md, minHeight: 44 },
  prompt: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 15 },
  promptYours: { color: color.volt },
  announcement: { color: 'rgba(255,255,255,0.7)', fontFamily: font.ui, fontSize: 13, marginTop: 2 },
  error: { color: color.ember },
  banner: {
    marginHorizontal: space.md,
    marginBottom: space.xs,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: color.ember,
    alignItems: 'center',
  },
  bannerText: { color: color.white, fontFamily: font.uiBold, fontSize: 14 },
  awayBanner: {
    flexDirection: 'row',
    gap: space.sm,
    paddingLeft: space.md,
    paddingRight: 6,
    paddingVertical: 6,
    backgroundColor: color.volt,
  },
  awayText: { flex: 1, color: color.ink, fontSize: 13 },
  backButton: {
    backgroundColor: color.ink,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  backText: { color: color.text, fontFamily: font.uiBold, fontSize: 14 },
  pressed: { opacity: 0.75 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: color.surface,
    borderRadius: 28,
    padding: space.lg,
    alignItems: 'center',
    gap: space.sm,
  },
  title: { color: color.text, fontFamily: font.display, fontSize: 30, marginTop: space.sm },
  sub: { color: color.textMuted, fontFamily: font.ui, fontSize: 15 },
  buttons: { alignSelf: 'stretch', gap: space.sm, marginTop: space.md },
});
