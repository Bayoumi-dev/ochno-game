import type { BotLevel } from '@ochno/engine';
import { router, useLocalSearchParams } from 'expo-router';
import type { Emote } from '@ochno/protocol';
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

import { ActionBar } from '@/components/table/ActionBar';
import { EmoteBubble } from '@/components/table/EmoteBubble';
import { EmotePicker } from '@/components/table/EmotePicker';
import { FlyLayer } from '@/components/table/FlyLayer';
import { Hand } from '@/components/table/Hand';
import { MenuSheet } from '@/components/table/MenuSheet';
import { OpponentChip } from '@/components/table/OpponentChip';
import { RoundOverSheet } from '@/components/table/RoundOverSheet';
import { SuitPicker } from '@/components/table/SuitPicker';
import { TableCenter } from '@/components/table/TableCenter';
import { TopBar } from '@/components/table/TopBar';
import { ClockBar } from '@/components/table/TurnClock';
import { color, font, radius, seatColor, space } from '@/design/tokens';
import { EMOTE_TEXT } from '@/feel/emotes';
import { OfflineGame } from '@/game/offlineGame';
import { useOnline } from '@/game/online';
import { useGame } from '@/game/store';
import { matchHint, opponentsInOrder, turnPrompt } from '@/game/text';

const BOT_NAMES = ['Maya', 'Omar', 'Lin'];
const noop = () => undefined;

function newOfflineGame(level: BotLevel) {
  return new OfflineGame({
    bots: BOT_NAMES.map((name) => ({ id: name.toLowerCase(), name, level })),
  });
}

/**
 * The table. Offline: you against three bots on this phone.
 * Online (`mode=online`): the table you joined in the lobby, played through the server.
 */
export default function GameScreen() {
  const { level = 'normal', mode = 'offline' } = useLocalSearchParams<{
    level?: BotLevel;
    mode?: 'offline' | 'online';
  }>();
  const online = mode === 'online';
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const g = useGame();
  const connectionLost = useOnline((s) => online && Boolean(s.snapshot?.closed));
  const reconnecting = useOnline((s) => online && Boolean(s.snapshot?.reconnecting));
  const lobby = useOnline((s) => (online ? (s.snapshot?.lobby ?? null) : null));
  const emotes = useOnline((s) => (online ? s.snapshot?.emotes : undefined));
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (online) {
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
    }
    useGame.getState().connect(newOfflineGame(level));
    return () => useGame.getState().leave();
  }, [level, online]);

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

  const view = g.view;
  if (!view) return <View style={styles.screen} />;

  const me = view.players.find((p) => p.id === view.you);
  // The card you just played is in the air, not in your hand.
  const inAir = g.pending?.sent ? g.pending.card.id : null;
  const hand = inAir ? view.hand.filter((c) => c.id !== inAir) : view.hand;
  const emoteOf = (id: string) => {
    const e = emotes?.[id];
    return e ? { text: EMOTE_TEXT[e.emote], n: e.n } : null;
  };
  const myEmote = view.you ? emoteOf(view.you) : null;
  const seatOf = (id: string) => lobby?.seats.find((s) => s.id === id);
  const mySeat = view.you ? seatOf(view.you) : undefined;
  // While a bot plays for you, your controls wait until you tap "I'm back".
  const away = Boolean(mySeat?.away);
  const yourTurn = view.status === 'playing' && view.turnPlayerId === view.you && !away;
  const opponents = opponentsInOrder(view);
  const catchTarget = view.players.find((p) => p.catchable && p.id !== view.you);
  const canCall =
    view.status === 'playing' && view.hand.length > 0 && view.hand.length <= 2 && !me?.calledOchno;
  const threat = opponents.reduce((a, b) => (b.cardCount < a.cardCount ? b : a), opponents[0]!);
  const prompt =
    away && view.status === 'playing' && view.turnPlayerId === view.you
      ? { strong: 'A bot', rest: ' is playing your turn' }
      : turnPrompt(view);

  // Online extras: who's away, the turn clock and rematch votes.
  const clockFor = (id: string) =>
    view.status === 'playing' && g.clock?.playerId === id && !seatOf(id)?.away ? g.clock : null;
  const myClock = view.you ? clockFor(view.you) : null;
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

  const usableHeight = height - insets.top - insets.bottom;
  const tableSize = Math.min(width - space.md * 2, usableHeight * 0.46);
  const handCardWidth = Math.min(96, width * 0.235);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <TopBar
        round={view.round}
        points={me?.score ?? 0}
        onMenu={openMenu}
        onEmote={online ? () => setPickerOpen(true) : undefined}
      />
      {reconnecting && (
        <View style={styles.banner} accessibilityLiveRegion="polite">
          <Text style={styles.bannerText}>Connection lost · reconnecting…</Text>
        </View>
      )}
      {!reconnecting && away && (
        <View style={[styles.banner, styles.awayBanner]} accessibilityLiveRegion="polite">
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

      <View style={styles.chips}>
        {opponents.map((p) => (
          <OpponentChip
            key={p.id}
            player={p}
            isTurn={view.status === 'playing' && view.turnPlayerId === p.id}
            avatarColor={seatColor(view.players.findIndex((x) => x.id === p.id))}
            clock={clockFor(p.id)}
            away={seatOf(p.id)?.away ?? null}
            connected={seatOf(p.id)?.connected ?? true}
            emote={emoteOf(p.id)}
          />
        ))}
      </View>

      <View style={styles.middle}>
        <TableCenter
          size={tableSize}
          direction={view.direction}
          drawPileCount={view.drawPileCount}
          discardHistory={g.discardHistory}
          currentSuit={view.currentSuit}
          hint={matchHint(view)}
          canDraw={yourTurn && !view.drawnCardId}
          onDraw={g.draw}
          landDelay={g.landDelay}
        />

        <View style={styles.status}>
          {myEmote && (
            <EmoteBubble key={myEmote.n} text={myEmote.text} name="You" placement="center" />
          )}
          <View style={styles.promptRow}>
            <View
              style={[
                styles.promptDot,
                { backgroundColor: yourTurn ? color.volt : color.textMuted },
              ]}
            />
            <Text style={styles.prompt}>
              <Text style={styles.promptStrong}>{prompt.strong}</Text>
              {prompt.rest}
            </Text>
          </View>
          <Text style={[styles.announcement, g.error && styles.error]} numberOfLines={2}>
            {g.error ?? g.announcement ?? ' '}
          </Text>
        </View>
      </View>

      {myClock && yourTurn && <ClockBar deadline={myClock.deadline} totalMs={myClock.totalMs} />}

      <Hand
        cards={hand}
        width={width}
        cardWidth={handCardWidth}
        playableIds={view.playableCardIds}
        selectedId={g.selectedCardId}
        dimUnplayable={yourTurn}
        enterDelays={g.enterDelays}
        shake={g.shake}
        onPress={away ? noop : g.select}
      />

      <ActionBar
        drawLabel={
          view.drawnCardId ? 'Pass' : view.pendingDraw > 0 ? `Draw ${view.pendingDraw}` : 'Draw'
        }
        canDraw={yourTurn}
        onDraw={view.drawnCardId ? g.pass : g.draw}
        canPlay={yourTurn && g.selectedCardId !== null && !g.pending}
        onPlay={g.playSelected}
        ochnoLabel={catchTarget ? 'Catch!' : 'Ochno!'}
        canOchno={Boolean(catchTarget) || canCall}
        onOchno={g.ochno}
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
        onPlayAgain={online ? undefined : () => g.connect(newOfflineGame(level))}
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
        <EmotePicker visible={pickerOpen} onPick={pickEmote} onClose={() => setPickerOpen(false)} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink, paddingBottom: space.sm },
  chips: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md, marginTop: space.xs },
  middle: { flex: 1, justifyContent: 'center' },
  status: { alignItems: 'center', marginTop: space.md, paddingHorizontal: space.md },
  promptRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  promptDot: { width: 10, height: 10, borderRadius: 5 },
  prompt: { color: color.textMuted, fontFamily: font.ui, fontSize: 16 },
  promptStrong: { color: color.text, fontFamily: font.uiBold },
  announcement: {
    color: color.textMuted,
    fontFamily: font.ui,
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
    minHeight: 34,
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
