import { duty, endsFor, openEnds, playableTiles, type End, type Tile } from '@ochno/dominoes';
import type { BotLevel } from '@ochno/engine';
import { DOMINO_TURN_SECONDS, dominoRulesOf, DominoTableId, type Emote } from '@ochno/protocol';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, AVATARS } from '@/components/Avatar';
import { ChatSheet } from '@/components/ChatSheet';
import { DominoBoard } from '@/components/dominoes/Board';
import { DominoBackground, dominoColor } from '@/components/dominoes/DominoBackground';
import { DominoHand } from '@/components/dominoes/DominoHand';
import { DominoRoundSheet } from '@/components/dominoes/DominoRoundSheet';
import { DominoSeat, SEAT_RING, SEAT_WIDTH, Shout } from '@/components/dominoes/DominoSeat';
import { PlayerSheet, type SheetPlayer } from '@/components/PlayerSheet';
import { EmojiBar } from '@/components/table/EmojiBar';
import { EmoteBubble } from '@/components/table/EmoteBubble';
import { MenuSheet } from '@/components/table/MenuSheet';
import { TopBar } from '@/components/table/TopBar';
import { TurnRing, useSecondsLeft } from '@/components/table/TurnClock';
import { Button } from '@/components/ui';
import { color, font, radius, space } from '@/design/tokens';
import { announce } from '@/feel/a11y';
import { EMOTE_TEXT } from '@/feel/emotes';
import { DOMINO_HUMAN_ID, OfflineDominoes, type DominoClient } from '@/game/dominoClient';
import { useOnline } from '@/game/online';
import { OPENING_DELAY_MS, useDominoes } from '@/game/useDominoes';
import { loadAvatar, loadPhotoUrl } from '@/net/identity';

/** What a seat across the table takes: picture, name and tiles. */
const SEAT_HEIGHT = 108;
const YOU_RING = 60;
/** A forced pass goes by itself after this long. */
const AUTO_PASS_MS = 1600;
/** The result waits for the last tile to land. */
const SHEET_DELAY_MS = 1500;

/** Offline bots are the people in the profile pictures, never the one you chose. */
function newOffline(level: BotLevel, seats: number, yourAvatar: number, table: DominoTableId) {
  const others = AVATARS.map((a, avatar) => ({ name: a.name, avatar })).filter(
    (a) => a.avatar !== yourAvatar,
  );
  const start = Math.floor(Math.random() * others.length);
  const picked = [...others.slice(start), ...others.slice(0, start)].slice(0, seats - 1);
  return new OfflineDominoes(
    picked.map(({ name }) => ({ id: name.toLowerCase(), name, level })),
    DOMINO_TURN_SECONDS * 1000,
    dominoRulesOf(table),
  );
}

function botAvatar(id: string): number | null {
  const i = AVATARS.findIndex((a) => a.name.toLowerCase() === id);
  return i === -1 ? null : i;
}

/**
 * Dominoes. Offline: you against 1–3 bots (`players`, `level`, `table` for the rules).
 * Online (`mode=online`): the table you joined in the lobby.
 */
export default function DominoScreen() {
  const params = useLocalSearchParams<{
    level?: BotLevel;
    mode?: 'offline' | 'online';
    players?: string;
    table?: string;
  }>();
  const online = params.mode === 'online';
  const level = params.level ?? 'normal';
  const n = Number(params.players);
  const seats = Number.isInteger(n) && n >= 2 && n <= 4 ? n : 2;
  const tableId = DominoTableId.catch('draw-0').parse(params.table);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const connectionLost = useOnline((s) => online && Boolean(s.snapshot?.closed));
  const reconnecting = useOnline((s) => online && Boolean(s.snapshot?.reconnecting));
  const lobby = useOnline((s) => (online ? (s.snapshot?.lobby ?? null) : null));
  const emotes = useOnline((s) => (online ? s.snapshot?.emotes : undefined));
  const bubbles = useOnline((s) => (online ? s.snapshot?.bubbles : undefined));
  const unread = useOnline((s) => (online ? (s.snapshot?.unread ?? 0) : 0));
  const onlineMe = useOnline((s) => s.snapshot?.playerId ?? null);
  const me = online ? onlineMe : DOMINO_HUMAN_ID;
  const [client, setClient] = useState<DominoClient | null>(null);
  const [yourAvatar, setYourAvatar] = useState<number | null>(null);
  const [yourPhoto, setYourPhoto] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [sheetPlayer, setSheetPlayer] = useState<SheetPlayer | null>(null);
  const [picked, setPicked] = useState<{ tile: Tile; version: number } | null>(null);
  /** The result sheet is up for this state. */
  const [sheetFor, setSheetFor] = useState(-1);
  /** Where you last tapped a tile, so it flies from there. */
  const [tap, setTap] = useState<{ tile: Tile; x: number; y: number } | null>(null);
  /** The table, inside the screen. */
  const [table, setTable] = useState({ y: 0, w: 0, h: 0 });
  const sentVersion = useRef(-1);
  const g = useDominoes(client, me);
  const { view, send } = g;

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
    const c = session.dominoClient();
    queueMicrotask(() => setClient(c));
    return () => useOnline.getState().leave();
  }, [online]);

  useEffect(() => {
    if (online || yourAvatar === null) return;
    const c = newOffline(level, seats, yourAvatar, tableId);
    queueMicrotask(() => setClient(c));
  }, [online, level, seats, yourAvatar, tableId]);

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

  const spoken = g.error ?? g.announcement;
  useEffect(() => {
    if (spoken) announce(spoken);
  }, [spoken]);

  const version = view?.version ?? -1;
  const resting = view?.status === 'roundOver' || view?.status === 'over';
  useEffect(() => {
    if (!resting) return;
    const t = setTimeout(() => setSheetFor(version), SHEET_DELAY_MS);
    return () => clearTimeout(t);
  }, [resting, version]);

  const seatOf = (id: string) => lobby?.seats.find((s) => s.id === id);
  const away = Boolean(me && seatOf(me)?.away);
  const turnId = view ? view.players[view.turn]?.id : undefined;
  const playing = view?.status === 'playing';
  const yourTurn = Boolean(playing && turnId === me && !away);
  const must = view && yourTurn ? duty(view.chain, view.hand, view.pile, view.rules) : null;

  const act = useCallback(
    (move: Parameters<typeof send>[0]) => {
      if (sentVersion.current === version) return;
      sentVersion.current = version;
      send(move);
    },
    [send, version],
  );
  const actRef = useRef(act);
  useEffect(() => {
    actRef.current = act;
  });
  // Nothing to play and nothing to draw: pass, after a moment to see why.
  useEffect(() => {
    if (must !== 'pass') return;
    const t = setTimeout(() => actRef.current({ type: 'pass' }), AUTO_PASS_MS);
    return () => clearTimeout(t);
  }, [must, version]);
  // A refused move can be tried again.
  useEffect(() => {
    if (g.error) sentVersion.current = -1;
  }, [g.error]);

  const nextRoundIn = useSecondsLeft(g.nextRoundAt);

  if (!view) {
    return (
      <View style={styles.screen}>
        <DominoBackground />
      </View>
    );
  }

  const ends = openEnds(view.chain);
  const playable = must === 'play' ? playableTiles(view.chain, view.hand) : [];
  const chosen =
    picked && picked.version === version && playable.includes(picked.tile) ? picked.tile : null;
  const offer = chosen ? { tile: chosen, ends: endsFor(view.chain, chosen) } : null;

  const seat = view.players.findIndex((p) => p.id === me);
  const others = view.players.map((_, i) => view.players[(seat + 1 + i) % view.players.length]!);
  const opponents = others.slice(0, -1);
  const forPoints = view.rules.target > 0 || view.rules.mode === 'fives';
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? 'Someone';
  const avatarOf = (id: string) =>
    id === me ? yourAvatar : online ? (seatOf(id)?.avatar ?? null) : botAvatar(id);
  const photoOf = (id: string) => (id === me ? yourPhoto : (seatOf(id)?.photoUrl ?? null));
  const emoteOf = (id: string) => {
    const e = emotes?.[id];
    return e ? { text: EMOTE_TEXT[e.emote], n: e.n } : null;
  };
  const clockFor = (id: string) =>
    playing && g.clock?.playerId === id && turnId === id && !seatOf(id)?.away
      ? { deadline: g.clock.deadline, totalMs: g.clock.totalMs }
      : null;

  const playTile = (tile: Tile, end: End) => {
    setPicked(null);
    act({ type: 'play', tile, end });
  };
  const onTile = (tile: Tile, at: { x: number; y: number }) => {
    if (!playable.includes(tile)) return;
    setTap({ tile, ...at });
    const fits = endsFor(view.chain, tile);
    if (fits.length === 1) playTile(tile, fits[0]!);
    else setPicked(chosen === tile ? null : { tile, version });
  };

  // Around the table, in turn order clockwise from you: one across, two at the top corners,
  // three left, top, right (as at Ochno).
  const sides = opponents.length >= 3;
  const mid = table.w / 2 - SEAT_WIDTH / 2;
  const corner = Math.min(mid - 4, Math.max(table.w * 0.27, SEAT_WIDTH / 2 + 8));
  const sideY = (table.h - YOU_RING) / 2 - SEAT_RING / 2;
  const spots =
    opponents.length === 1
      ? [{ x: mid, y: 0 }]
      : opponents.length === 2
        ? [
            { x: mid - corner, y: 0 },
            { x: mid + corner, y: 0 },
          ]
        : [
            { x: 2, y: sideY },
            { x: mid, y: 0 },
            { x: table.w - SEAT_WIDTH - 2, y: sideY },
          ];
  const rim = sides ? SEAT_WIDTH / 2 + 2 : 14;

  // Where the newest tile comes from: your finger, or the player across the table.
  const last = g.lastPlay;
  const flightFrom = () => {
    if (!last) return null;
    if (last.playerId === me) {
      if (tap?.tile === last.tile) return { x: tap.x, y: tap.y };
      return { x: width / 2, y: height - insets.bottom - 70 };
    }
    const spot = spots[opponents.findIndex((p) => p.id === last.playerId)];
    if (!spot) return null;
    return { x: spot.x + SEAT_WIDTH / 2, y: table.y + spot.y + SEAT_RING / 2 };
  };

  const turnName = turnId ? nameOf(turnId) : '';
  const prompt = !playing
    ? ' '
    : away && turnId === me
      ? 'A bot is playing your turn'
      : !yourTurn
        ? `${turnName}'s turn`
        : offer
          ? 'It fits both ends · tap one'
          : must === 'draw'
            ? 'No match · draw a tile'
            : must === 'pass'
              ? 'No match · you pass'
              : ends.left === ends.right
                ? `Your turn · match a ${ends.left}`
                : `Your turn · match a ${ends.left} or a ${ends.right}`;

  const votes = lobby?.rematchVotes ?? [];
  const voted = Boolean(me && votes.includes(me));
  const meta =
    view.rules.target > 0
      ? `Round ${view.round} · to ${view.rules.target}`
      : view.rules.mode === 'fives'
        ? 'Fives'
        : undefined;
  const myEmote = me ? emoteOf(me) : null;
  const myShout = me ? g.shouts[me] : undefined;
  const myChat = me ? bubbles?.[me] : undefined;
  const mustDraw = must === 'draw';

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <DominoBackground />
      <TopBar
        word="dominoes"
        meta={meta}
        onMenu={openMenu}
        onEmote={online ? () => setEmojiOpen((v) => !v) : undefined}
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

      <View
        style={styles.table}
        onLayout={(e) => {
          const { y, width: w, height: h } = e.nativeEvent.layout;
          setTable({ y, w, h });
        }}
      >
        <View
          pointerEvents="none"
          style={[
            styles.rim,
            {
              left: rim,
              right: rim,
              top: SEAT_RING / 2,
              bottom: YOU_RING / 2,
              borderRadius: Math.max(0, table.w / 2 - rim),
            },
          ]}
        />
        {opponents.map((p, i) => {
          const s = seatOf(p.id);
          const spot = spots[i];
          if (!spot || !table.w) return null;
          return (
            <View key={p.id} style={[styles.seat, { left: spot.x, top: spot.y }]}>
              <DominoSeat
                id={p.id}
                name={p.name}
                avatar={avatarOf(p.id)}
                photoUrl={photoOf(p.id)}
                count={p.count}
                score={forPoints ? view.scores[p.id]! : null}
                isTurn={Boolean(playing && turnId === p.id)}
                clock={clockFor(p.id)}
                emote={emoteOf(p.id)}
                chat={bubbles?.[p.id] ?? null}
                shout={g.shouts[p.id] ?? null}
                left={view.out.includes(p.id)}
                away={s?.away ?? null}
                connected={s?.connected ?? true}
                onPress={
                  online && s && !s.isBot
                    ? () => setSheetPlayer({ id: p.id, name: p.name })
                    : undefined
                }
              />
            </View>
          );
        })}

        <DominoBoard
          chain={view.chain}
          first={view.first}
          inset={{ top: SEAT_HEIGHT, side: sides ? SEAT_WIDTH - 4 : 8 }}
          deal={g.deal}
          last={last?.tile ?? null}
          flight={
            last
              ? {
                  tile: last.tile,
                  from: flightFrom(),
                  delay: last.opening ? OPENING_DELAY_MS : 0,
                }
              : null
          }
          offer={offer}
          onPlace={(end) => chosen && playTile(chosen, end)}
        />

        <View style={styles.youRow}>
          <View style={styles.side}>
            {view.rules.mode === 'block' ? (
              <Text style={styles.note}>{view.pile > 0 ? `${view.pile} set aside` : ' '}</Text>
            ) : view.players.length === 4 ? (
              <Text style={styles.note}>All tiles dealt</Text>
            ) : (
              <Pressable
                onPress={mustDraw ? () => act({ type: 'draw' }) : undefined}
                disabled={!mustDraw}
                accessibilityRole="button"
                accessibilityLabel={
                  mustDraw
                    ? `Draw a tile, ${view.pile} left`
                    : `${view.pile} tiles left in the pile`
                }
                style={({ pressed }) => [
                  styles.pile,
                  mustDraw && styles.pileReady,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.pileArt}>
                  <View style={[styles.pileTile, styles.pileBack]} />
                  <View style={[styles.pileTile, styles.pileFront]} />
                </View>
                <Text
                  style={[styles.pileText, mustDraw && styles.pileTextReady]}
                  maxFontSizeMultiplier={1.1}
                >
                  {`${mustDraw ? 'Draw' : 'Pile'}\n${view.pile} left`}
                </Text>
              </Pressable>
            )}
          </View>
          <View style={styles.you}>
            {yourTurn && <TurnRing size={YOU_RING} clock={me ? clockFor(me) : null} own />}
            <Avatar
              id="you"
              name="You"
              avatar={yourAvatar}
              photoUrl={yourPhoto}
              size={YOU_RING - 14}
            />
            {myEmote && (
              <EmoteBubble key={myEmote.n} text={myEmote.text} name="You" placement="over" big />
            )}
            {myChat && !myEmote && (
              <EmoteBubble key={myChat.n} text={myChat.text} name="You" placement="center" />
            )}
            {myShout && <Shout key={myShout.n} text={myShout.text} />}
          </View>
          <View style={[styles.side, styles.sideRight]}>
            {must === 'pass' ? (
              <Animated.View entering={ZoomIn.springify().damping(14)}>
                <Pressable
                  onPress={() => act({ type: 'pass' })}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.pass, pressed && styles.pressed]}
                >
                  <Text style={styles.passText}>Pass</Text>
                </Pressable>
              </Animated.View>
            ) : forPoints ? (
              <View style={styles.score}>
                <Text style={styles.scoreValue} allowFontScaling={false}>
                  {me ? view.scores[me] : 0}
                </Text>
                <Text style={styles.note}>points</Text>
              </View>
            ) : (
              <View style={styles.ends} importantForAccessibility="no-hide-descendants">
                <Text style={styles.note}>Ends</Text>
                <Text style={styles.end} allowFontScaling={false}>
                  {ends.left}
                </Text>
                <Text style={styles.end} allowFontScaling={false}>
                  {ends.right}
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>

      <View style={styles.promptRow}>
        <Text
          style={[styles.prompt, yourTurn && styles.promptYours, g.error && styles.error]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          {g.error ?? prompt}
        </Text>
      </View>

      <DominoHand
        hand={view.hand}
        width={Math.min(width, 620)}
        playable={playable}
        yourTurn={yourTurn}
        picked={chosen}
        deal={g.deal}
        onTile={onTile}
      />

      {emojiOpen && online && (
        <Animated.View
          entering={FadeIn.duration(120)}
          exiting={FadeOut.duration(120)}
          style={[styles.emojis, { top: insets.top + 56 }]}
        >
          <EmojiBar
            onPick={(emote: Emote) => {
              useOnline.getState().session?.sendEmote(emote);
              setEmojiOpen(false);
            }}
          />
        </Animated.View>
      )}

      <DominoRoundSheet
        visible={resting && sheetFor === version}
        view={view}
        nameOf={nameOf}
        avatarOf={avatarOf}
        photoOf={photoOf}
        onRequestClose={goHome}
      >
        {view.status === 'roundOver' ? (
          <Button
            label={g.nextRoundAt ? `Next round (${nextRoundIn})` : 'Next round'}
            variant="volt"
            onPress={() => act({ type: 'nextRound' })}
          />
        ) : online ? (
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
            onPress={() => {
              sentVersion.current = -1;
              setClient(newOffline(level, seats, yourAvatar ?? 0, tableId));
            }}
          />
        )}
        <Button label="Home" variant="secondary" onPress={goHome} />
      </DominoRoundSheet>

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
  screen: { flex: 1, backgroundColor: dominoColor.edge },
  table: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' },
  seat: { position: 'absolute', zIndex: 2 },
  rim: {
    position: 'absolute',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,240,220,0.22)',
    backgroundColor: 'rgba(255,225,180,0.05)',
  },
  promptRow: { alignItems: 'center', paddingVertical: 4 },
  prompt: {
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 15,
    backgroundColor: 'rgba(14,15,20,0.62)',
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  promptYours: { color: '#F9D466' },
  error: { color: '#FF9B85' },
  youRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    minHeight: 66,
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
  },
  side: { flex: 1, alignItems: 'flex-start' },
  sideRight: { alignItems: 'flex-end' },
  you: { width: YOU_RING, height: YOU_RING, alignItems: 'center', justifyContent: 'center' },
  note: { color: '#E6DCCB', fontFamily: font.ui, fontSize: 13 },
  pile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 54,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'rgba(246,245,236,0.16)',
    backgroundColor: 'rgba(14,15,20,0.5)',
  },
  pileReady: { backgroundColor: color.volt, borderColor: '#FFE9A8' },
  pileArt: { width: 30, height: 34 },
  pileTile: {
    position: 'absolute',
    width: 15,
    height: 28,
    borderRadius: 4,
    borderBottomWidth: 3,
    borderBottomColor: '#BFB08A',
  },
  pileBack: { left: 2, top: 4, backgroundColor: '#EFE7D0', transform: [{ rotate: '-14deg' }] },
  pileFront: { left: 12, top: 3, backgroundColor: '#F7F1DE', transform: [{ rotate: '10deg' }] },
  pileText: { color: color.text, fontFamily: font.uiBold, fontSize: 14, lineHeight: 17 },
  pileTextReady: { color: color.ink },
  pass: {
    height: 50,
    paddingHorizontal: 24,
    borderRadius: 25,
    backgroundColor: color.volt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passText: { color: color.ink, fontFamily: font.uiBold, fontSize: 17 },
  ends: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  end: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#F7F1DE',
    color: color.ink,
    fontFamily: font.uiBold,
    fontSize: 17,
    lineHeight: 30,
    textAlign: 'center',
    overflow: 'hidden',
  },
  score: { alignItems: 'flex-end' },
  scoreValue: { color: color.volt, fontFamily: font.display, fontSize: 26, lineHeight: 30 },
  emojis: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(14,15,20,0.85)',
    borderRadius: 26,
    zIndex: 20,
    elevation: 10,
  },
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
});
