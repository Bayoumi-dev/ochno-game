import type { BotLevel } from '@ochno/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Alert, BackHandler, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionBar } from '@/components/table/ActionBar';
import { Hand } from '@/components/table/Hand';
import { OpponentChip } from '@/components/table/OpponentChip';
import { RoundOverSheet } from '@/components/table/RoundOverSheet';
import { SuitPicker } from '@/components/table/SuitPicker';
import { TableCenter } from '@/components/table/TableCenter';
import { TopBar } from '@/components/table/TopBar';
import { color, font, space } from '@/design/tokens';
import { OfflineGame } from '@/game/offlineGame';
import { useGame } from '@/game/store';
import { matchHint, opponentsInOrder, turnPrompt } from '@/game/text';

const AVATAR_COLORS = [color.ember, color.volt, color.moss];
const BOT_NAMES = ['Maya', 'Omar', 'Lin'];

function newOfflineGame(level: BotLevel) {
  return new OfflineGame({
    bots: BOT_NAMES.map((name) => ({ id: name.toLowerCase(), name, level })),
  });
}

/** The table: you against three bots (offline). Online play reuses this screen in M4. */
export default function GameScreen() {
  const { level = 'normal' } = useLocalSearchParams<{ level?: BotLevel }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const g = useGame();

  useEffect(() => {
    useGame.getState().connect(newOfflineGame(level));
    return () => useGame.getState().leave();
  }, [level]);

  const confirmLeave = useCallback(() => {
    Alert.alert('Leave game?', 'This game will end.', [
      { text: 'Keep playing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => router.back() },
    ]);
    return true;
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', confirmLeave);
    return () => sub.remove();
  }, [confirmLeave]);

  const view = g.view;
  if (!view) return <View style={styles.screen} />;

  const me = view.players.find((p) => p.id === view.you);
  const yourTurn = view.status === 'playing' && view.turnPlayerId === view.you;
  const opponents = opponentsInOrder(view);
  const catchTarget = view.players.find((p) => p.catchable && p.id !== view.you);
  const canCall =
    view.status === 'playing' && view.hand.length > 0 && view.hand.length <= 2 && !me?.calledOchno;
  const threat = opponents.reduce((a, b) => (b.cardCount < a.cardCount ? b : a), opponents[0]!);
  const prompt = turnPrompt(view);

  const usableHeight = height - insets.top - insets.bottom;
  const tableSize = Math.min(width - space.md * 2, usableHeight * 0.46);
  const handCardWidth = Math.min(96, width * 0.235);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <TopBar round={view.round} points={me?.score ?? 0} onMenu={confirmLeave} />

      <View style={styles.chips}>
        {opponents.map((p, i) => (
          <OpponentChip
            key={p.id}
            player={p}
            isTurn={view.status === 'playing' && view.turnPlayerId === p.id}
            avatarColor={AVATAR_COLORS[i % AVATAR_COLORS.length]!}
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
        />

        <View style={styles.status}>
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

      <Hand
        cards={view.hand}
        width={width}
        cardWidth={handCardWidth}
        playableIds={view.playableCardIds}
        selectedId={g.selectedCardId}
        dimUnplayable={yourTurn}
        onPress={g.select}
      />

      <ActionBar
        drawLabel={
          view.drawnCardId ? 'Pass' : view.pendingDraw > 0 ? `Draw ${view.pendingDraw}` : 'Draw'
        }
        canDraw={yourTurn}
        onDraw={view.drawnCardId ? g.pass : g.draw}
        canPlay={yourTurn && g.selectedCardId !== null}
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
        onPlayAgain={() => g.connect(newOfflineGame(level))}
        onLeave={() => router.back()}
      />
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
});
