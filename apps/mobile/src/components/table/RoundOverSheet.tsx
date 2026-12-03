import type { PlayerView } from '@ochno/engine';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';

export type RematchState = {
  onPress: () => void;
  /** You already asked for one. */
  voted: boolean;
  /** Names of the other people who already asked. */
  wanting: string[];
  /** Names of the people who haven't asked yet. */
  waitingFor: string[];
};

type Props = {
  view: PlayerView;
  lastPoints: number;
  onNextRound: () => void;
  /** Offline: start a new game against the bots. */
  onPlayAgain?: () => void;
  /** Online: a new match with the same seats once everyone agrees. */
  rematch?: RematchState;
  onLeave: () => void;
};

/** Scores after a round, or the winner after the match. */
export function RoundOverSheet({
  view,
  lastPoints,
  onNextRound,
  onPlayAgain,
  rematch,
  onLeave,
}: Props) {
  const visible = view.status === 'roundOver' || view.status === 'matchOver';
  const matchOver = view.status === 'matchOver';
  const winnerId = matchOver ? view.matchWinnerId : view.roundWinnerId;
  const winner = view.players.find((p) => p.id === winnerId);
  const youWon = winnerId === view.you;
  // One-round games: no points, just who got rid of their cards first.
  const single = view.rules.singleRound;
  const title = single
    ? youWon
      ? 'You win!'
      : `${winner?.name ?? 'Someone'} wins`
    : youWon
      ? matchOver
        ? 'You win the match!'
        : 'You win the round!'
      : `${winner?.name ?? 'Someone'} wins the ${matchOver ? 'match' : 'round'}`;
  const ranked = [...view.players].sort((a, b) => b.score - a.score);
  const target = view.rules.targetScore;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.backdrop}>
        <View style={styles.panel}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {!matchOver && <Text style={styles.points}>{`+${lastPoints} points`}</Text>}

          {single ? (
            <View style={styles.scores}>
              {[...view.players]
                .sort((a, b) => a.cardCount - b.cardCount)
                .map((p) => (
                  <View key={p.id} style={styles.scoreRow}>
                    <Text style={[styles.name, p.id === winnerId && styles.winner]}>
                      {p.id === view.you ? 'You' : p.name}
                    </Text>
                    <Text style={[styles.cardsLeft, p.id === winnerId && styles.winner]}>
                      {p.left
                        ? 'Left'
                        : p.id === winnerId
                          ? 'No cards left 🏆'
                          : `${p.cardCount} ${p.cardCount === 1 ? 'card' : 'cards'} left`}
                    </Text>
                  </View>
                ))}
            </View>
          ) : (
            <View style={styles.scores}>
              {ranked.map((p) => (
                <View key={p.id} style={styles.scoreRow}>
                  <Text style={[styles.name, p.id === winnerId && styles.winner]}>
                    {p.id === view.you ? 'You' : p.name}
                  </Text>
                  <View style={styles.bar}>
                    <View
                      style={[
                        styles.fill,
                        { width: `${Math.min(100, (p.score / target) * 100)}%` },
                        p.id === winnerId && { backgroundColor: color.volt },
                      ]}
                    />
                  </View>
                  <Text style={styles.score}>{p.score}</Text>
                </View>
              ))}
            </View>
          )}
          {!single && <Text style={styles.target}>{`First to ${target} wins`}</Text>}

          {matchOver ? (
            <>
              {onPlayAgain && (
                <Pressable
                  onPress={onPlayAgain}
                  style={[styles.button, styles.primary]}
                  accessibilityRole="button"
                >
                  <Text style={styles.primaryText}>Play again</Text>
                </Pressable>
              )}
              {rematch && (
                <Pressable
                  onPress={rematch.onPress}
                  disabled={rematch.voted}
                  style={[styles.button, styles.primary, rematch.voted && styles.waiting]}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: rematch.voted }}
                >
                  <Text style={[styles.primaryText, rematch.voted && styles.waitingText]}>
                    {rematch.voted ? 'Waiting for the others…' : 'Rematch'}
                  </Text>
                </Pressable>
              )}
              {rematch && (
                <Text style={styles.target} accessibilityLiveRegion="polite">
                  {rematch.voted
                    ? `Waiting for ${rematch.waitingFor.join(', ') || 'the table'}`
                    : rematch.wanting.length > 0
                      ? `${rematch.wanting.join(', ')} ${rematch.wanting.length === 1 ? 'wants' : 'want'} a rematch`
                      : 'Starts when everyone taps Rematch'}
                </Text>
              )}
              <Pressable onPress={onLeave} style={styles.button} accessibilityRole="button">
                <Text style={styles.secondaryText}>Home</Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              onPress={onNextRound}
              style={[styles.button, styles.primary]}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>Next round</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  cardsLeft: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 14, marginLeft: 'auto' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 8, 12, 0.82)',
    justifyContent: 'center',
    padding: space.lg,
  },
  panel: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: color.surface,
    borderRadius: 28,
    padding: space.lg,
  },
  title: { color: color.text, fontFamily: font.uiBold, fontSize: 28, letterSpacing: -0.5 },
  points: { color: color.volt, fontFamily: font.uiBold, fontSize: 18, marginTop: 4 },
  scores: { marginTop: space.lg, gap: space.md },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { width: 72, color: color.textMuted, fontFamily: font.uiBold, fontSize: 15 },
  winner: { color: color.text },
  bar: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: color.surfaceRaised,
    overflow: 'hidden',
  },
  fill: { height: 8, backgroundColor: color.cream },
  score: {
    width: 44,
    textAlign: 'right',
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 15,
  },
  target: { color: color.textMuted, fontFamily: font.ui, fontSize: 13, marginTop: space.md },
  button: {
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.md,
  },
  primary: { backgroundColor: color.cream, marginTop: space.lg },
  primaryText: { color: color.ink, fontFamily: font.uiBold, fontSize: 18 },
  waiting: { backgroundColor: color.surfaceRaised },
  waitingText: { color: color.textMuted, fontSize: 16 },
  secondaryText: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
});
