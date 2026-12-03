import type { BotLevel } from '@ochno/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { TURN_SECONDS, type Emote } from '@ochno/protocol';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AVATARS } from '@/components/Avatar';
import { ChatSheet } from '@/components/ChatSheet';
import { PlayerSheet, type SheetPlayer } from '@/components/PlayerSheet';
import { EmotePicker } from '@/components/table/EmotePicker';
import { Felt } from '@/components/table/Felt';
import { FlyLayer } from '@/components/table/FlyLayer';
import { Hand } from '@/components/table/Hand';
import { MenuSheet } from '@/components/table/MenuSheet';
import { RoundOverSheet } from '@/components/table/RoundOverSheet';
import { SuitPicker } from '@/components/table/SuitPicker';
import { Table } from '@/components/table/Table';
import { tableColor } from '@/components/table/TableCenter';
import { TopBar } from '@/components/table/TopBar';
import { color, font, LARGE_SCREEN_DP, radius, space } from '@/design/tokens';
import { announce } from '@/feel/a11y';
import { EMOTE_TEXT } from '@/feel/emotes';
import { OfflineGame } from '@/game/offlineGame';
import { useOnline } from '@/game/online';
import { useGame } from '@/game/store';
import { matchHint, opponentsInOrder, turnPrompt } from '@/game/text';
import { loadAvatar, loadPhotoUrl } from '@/net/identity';

const noop = () => undefined;

/** Offline bots are the people in the profile pictures, never the one you chose. */
function newOfflineGame(level: BotLevel, seats: number, yourAvatar: number) {
  const others = AVATARS.map((a, avatar) => ({ name: a.name, avatar })).filter(
    (a) => a.avatar !== yourAvatar,
  );
  const start = Math.floor(Math.random() * others.length);
  const picked = [...others.slice(start), ...others.slice(0, start)].slice(0, seats - 1);
  return new OfflineGame({
    bots: picked.map(({ name }) => ({ id: name.toLowerCase(), name, level })),
    turnMs: TURN_SECONDS * 1000,
    // One round is the whole game: the first to empty their hand wins.
    rules: { singleRound: true },
  });
}

/** Offline bot ids are their lowercase names: find their picture by name. */
function botAvatar(id: string): number | null {
  const i = AVATARS.findIndex((a) => a.name.toLowerCase() === id);
  return i === -1 ? null : i;
}

/** The `players` route param: 2, 3 or 4 seats, you included. */
function seatCount(param: string | undefined): number {
  const n = Number(param);
  return Number.isInteger(n) && n >= 2 && n <= 4 ? n : 4;
}

/**
 * The table. Offline: you against 1–3 bots on this phone (`players=2|3|4`, default 4).
 * Online (`mode=online`): the table you joined in the lobby, played through the server.
 */
export default function GameScreen() {
  const {
    level = 'normal',
    mode = 'offline',
    players,
  } = useLocalSearchParams<{
    level?: BotLevel;
    mode?: 'offline' | 'online';
    players?: '2' | '3' | '4';
  }>();
  const online = mode === 'online';
  const seats = seatCount(players);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const g = useGame();
  const connectionLost = useOnline((s) => online && Boolean(s.snapshot?.closed));
  const reconnecting = useOnline((s) => online && Boolean(s.snapshot?.reconnecting));
  const lobby = useOnline((s) => (online ? (s.snapshot?.lobby ?? null) : null));
  const emotes = useOnline((s) => (online ? s.snapshot?.emotes : undefined));
  const bubbles = useOnline((s) => (online ? s.snapshot?.bubbles : undefined));
  const unread = useOnline((s) => (online ? (s.snapshot?.unread ?? 0) : 0));
  const [chatOpen, setChatOpen] = useState(false);
  const [yourPhoto, setYourPhoto] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sheetPlayer, setSheetPlayer] = useState<SheetPlayer | null>(null);
  const [middle, setMiddle] = useState<{ width: number; height: number } | null>(null);
  const [yourAvatar, setYourAvatar] = useState<number | null>(null);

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
    useGame.getState().connect(session.gameClient());
    return () => {
      useGame.getState().leave();
      useOnline.getState().leave();
    };
  }, [online]);

  useEffect(() => {
    // Offline, the bots are picked once your picture is known (a few ms after opening).
    if (online || yourAvatar === null) return;
    useGame.getState().connect(newOfflineGame(level, seats, yourAvatar));
    return () => useGame.getState().leave();
  }, [level, online, seats, yourAvatar]);

  const goHome = useCallback(() => router.replace('/'), []);

  // Back opens the menu (sound, vibration, leave) instead of quitting the table.
  const openMenu = useCallback(() => {
    setMenuOpen(true);
    return true;
  }, []);

  const pickEmote = (emote: Emote) => {
    useOnline.getState().session?.sendEmote(emote);
    setPickerOpen(false);
  };

  useEffect(() => {
    if (connectionLost) {
      Alert.alert('Connection lost', 'You were disconnected from the table.', [
        { text: 'Back home', onPress: goHome },
      ]);
    }
  }, [connectionLost, goHome]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', openMenu);
    return () => sub.remove();
  }, [openMenu]);

  // TalkBack reads out what just happened ("Omar played Draw Two. You draw 2.") and your turn.
  const spoken = g.error ?? g.announcement;
  useEffect(() => {
    if (spoken) announce(spoken);
  }, [spoken]);
  const myTurnNow = g.view?.status === 'playing' && g.view.turnPlayerId === g.view.you;
  useEffect(() => {
    if (myTurnNow) announce('Your turn');
  }, [myTurnNow]);

  const view = g.view;
  if (!view)
    return (
      <View style={styles.screen}>
        <Felt />
      </View>
    );

  const me = view.players.find((p) => p.id === view.you);
  // The card you just played is in the air, not in your hand.
  const inAir = g.pending?.sent ? g.pending.card.id : null;
  const hand = inAir ? view.hand.filter((c) => c.id !== inAir) : view.hand;
  const emoteOf = (id: string) => {
    const e = emotes?.[id];
    return e ? { text: EMOTE_TEXT[e.emote], n: e.n } : null;
  };
  const chatOf = (id: string) => bubbles?.[id] ?? null;
  const seatOf = (id: string) => lobby?.seats.find((s) => s.id === id);
  const mySeat = view.you ? seatOf(view.you) : undefined;
  // While a bot plays for you, your cards wait until you tap "I'm back".
  const away = Boolean(mySeat?.away);
  const playing = view.status === 'playing';
  const yourTurn = playing && view.turnPlayerId === view.you && !away;
  const opponents = opponentsInOrder(view);
  const catchTarget = view.players.find((p) => p.catchable && p.id !== view.you);
  const canCall = playing && view.hand.length > 0 && view.hand.length <= 2 && !me?.calledOchno;
  const threat = opponents.reduce((a, b) => (b.cardCount < a.cardCount ? b : a), opponents[0]!);
  const prompt =
    away && playing && view.turnPlayerId === view.you
      ? { text: 'A bot is playing your turn', yours: false }
      : turnPrompt(view);
  // Drawing is legal on your turn until it gives you a card you may play.
  const canDraw = yourTurn && !view.drawnCardId && !g.pending;
  const nothingToPlay = canDraw && view.playableCardIds.length === 0;

  // Online extras: who's away, the turn clocks and rematch votes.
  const clockFor = (id: string) =>
    playing && g.clock?.playerId === id && !seatOf(id)?.away ? g.clock : null;
  const people = (lobby?.seats ?? []).filter((s) => !s.isBot && s.connected && !s.away);
  const votes = lobby?.rematchVotes ?? [];
  const rematch = online
    ? {
        onPress: () => useOnline.getState().session?.rematch(),
        voted: Boolean(view.you && votes.includes(view.you)),
        wanting: people.filter((s) => s.id !== view.you && votes.includes(s.id)).map((s) => s.name),
        waitingFor: people
          .filter((s) => s.id !== view.you && !votes.includes(s.id))
          .map((s) => s.name),
      }
    : undefined;

  // A tap on a lit card plays it (a wild asks for its suit first); an unlit one says why not.
  const playCard = (cardId: string) => {
    const game = useGame.getState();
    if (!yourTurn || game.pending) return;
    if (game.selectedCardId !== cardId) game.select(cardId);
    if (view.playableCardIds.includes(cardId)) useGame.getState().playSelected();
  };

  // Sizes. Phones: as designed. Tablets and foldables get bigger cards and seats. The table
  // fits the space between the top bar and your hand, measured once laid out.
  const usableHeight = height - insets.top - insets.bottom;
  const large = Math.min(width, height) >= LARGE_SCREEN_DP;
  const handCardWidth = Math.min(large ? 124 : 96, width * 0.235, usableHeight * 0.14);
  const tableArea = middle ?? {
    width,
    height: Math.max(0, usableHeight - 64 - 48 - handCardWidth * 1.4 - 50),
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <Felt />
      <TopBar
        meta={view.rules.singleRound ? undefined : `Round ${view.round} · ${me?.score ?? 0} pts`}
        onMenu={openMenu}
        onEmote={online ? () => setPickerOpen(true) : undefined}
        onChat={online ? () => setChatOpen(true) : undefined}
        unread={unread}
      />
      {reconnecting && (
        <View style={styles.banner} accessibilityLiveRegion="polite">
          <Text maxFontSizeMultiplier={1.3} style={styles.bannerText}>
            Connection lost · reconnecting…
          </Text>
        </View>
      )}
      {!reconnecting && away && (
        <View style={[styles.banner, styles.awayBanner]} accessibilityLiveRegion="polite">
          <Text maxFontSizeMultiplier={1.3} style={[styles.bannerText, styles.awayText]}>
            You ran out of time. A bot is playing for you.
          </Text>
          <Pressable
            onPress={() => useOnline.getState().session?.resume()}
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <Text maxFontSizeMultiplier={1.3} style={styles.backText}>
              {"I'm back"}
            </Text>
          </Pressable>
        </View>
      )}

      <View
        style={styles.middle}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          setMiddle({ width: Math.round(w), height: Math.round(h) });
        }}
      >
        <Table
          width={tableArea.width}
          height={tableArea.height}
          large={large}
          opponents={opponents.map((p) => ({
            id: p.id,
            player: p,
            avatar: online ? (seatOf(p.id)?.avatar ?? null) : botAvatar(p.id),
            photoUrl: seatOf(p.id)?.photoUrl ?? null,
            left: seatOf(p.id)?.left ?? false,
            chat: chatOf(p.id),
            isTurn: playing && view.turnPlayerId === p.id,
            clock: clockFor(p.id),
            away: seatOf(p.id)?.away ?? null,
            connected: seatOf(p.id)?.connected ?? true,
            emote: emoteOf(p.id),
            onPress:
              online && seatOf(p.id) && !seatOf(p.id)!.isBot
                ? () => setSheetPlayer({ id: p.id, name: p.name })
                : undefined,
          }))}
          you={{
            avatar: yourAvatar,
            photoUrl: yourPhoto,
            chat: view.you ? chatOf(view.you) : null,
            isTurn: playing && view.turnPlayerId === view.you,
            clock: view.you ? clockFor(view.you) : null,
            emote: view.you ? emoteOf(view.you) : null,
            side:
              yourTurn && view.drawnCardId
                ? { label: 'Pass', a11y: 'Pass, keep the card you drew', onPress: g.pass }
                : null,
            shout: catchTarget
              ? {
                  label: 'Catch!',
                  a11y: `Catch ${catchTarget.name}, who didn't call Ochno`,
                  onPress: g.ochno,
                }
              : canCall
                ? { label: 'Ochno!', a11y: 'Call Ochno', onPress: g.ochno }
                : null,
          }}
          center={{
            direction: view.direction,
            drawPileCount: view.drawPileCount,
            discardHistory: g.discardHistory,
            currentSuit: view.currentSuit,
            hint: matchHint(view),
            canDraw,
            nudge: nothingToPlay
              ? view.pendingDraw > 0
                ? `Draw ${view.pendingDraw}`
                : 'Tap to draw'
              : null,
            onDraw: g.draw,
            landDelay: g.landDelay,
          }}
        />
      </View>

      <View style={styles.status}>
        <Text
          maxFontSizeMultiplier={1.3}
          style={[styles.prompt, prompt.yours && styles.promptYours]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {prompt.text}
        </Text>
        <Text
          maxFontSizeMultiplier={1.3}
          style={[styles.announcement, g.error && styles.error]}
          numberOfLines={1}
        >
          {g.error ?? g.announcement ?? ' '}
        </Text>
      </View>

      <Hand
        cards={hand}
        width={width}
        cardWidth={handCardWidth}
        playableIds={view.playableCardIds}
        selectedId={g.pendingWildId}
        dimUnplayable={yourTurn}
        enterDelays={g.enterDelays}
        shake={g.shake}
        onPress={away ? noop : playCard}
      />

      <SuitPicker
        card={view.hand.find((c) => c.id === g.pendingWildId) ?? null}
        hand={view.hand}
        subtitle={
          threat && threat.cardCount <= 2
            ? `${threat.name} has ${threat.cardCount === 1 ? '1 card' : '2 cards'}. Choose wisely.`
            : 'Pick the suit you hold the most of.'
        }
        onChoose={g.chooseSuit}
        onCancel={g.cancelSuit}
      />

      <RoundOverSheet
        view={view}
        lastPoints={g.lastRoundPoints}
        onNextRound={g.nextRound}
        onPlayAgain={
          online ? undefined : () => g.connect(newOfflineGame(level, seats, yourAvatar ?? 0))
        }
        rematch={rematch}
        onLeave={goHome}
      />

      <FlyLayer />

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
        <EmotePicker visible={pickerOpen} onPick={pickEmote} onClose={() => setPickerOpen(false)} />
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
  screen: { flex: 1, backgroundColor: tableColor.feltEdge, paddingBottom: space.sm },
  middle: { flex: 1 },
  status: { alignItems: 'center', marginTop: space.xs, paddingHorizontal: space.md },
  prompt: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 15 },
  promptYours: { color: color.volt },
  announcement: {
    color: color.textMuted,
    fontFamily: font.ui,
    fontSize: 12,
    marginTop: 2,
    textAlign: 'center',
  },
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
});
