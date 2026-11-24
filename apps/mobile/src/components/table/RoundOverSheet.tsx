import type { PlayerView } from '@ochno/engine';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { color, font, radius, space } from '@/design/tokens';

type Props = {
  view: PlayerView;
  lastPoints: number;
  onNextRound: () => void;
  /** Offline only; online tables go home after the match. */
  onPlayAgain?: () => void;
  onLeave: () => void;
};

/** Scores after a round, or the winner after the match. */
export function RoundOverSheet({ view, lastPoints, onNextRound, onPlayAgain, onLeave }: Props) {
  const visible = view.status === 'roundOver' || view.status === 'matchOver';
  const matchOver = view.status === 'matchOver';
  const winnerId = matchOver ? view.matchWinnerId : view.roundWinnerId;
  const winner = view.players.find((p) => p.id === winnerId);
  const youWon = winnerId === view.you;
  const title = youWon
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
          <Text style={styles.target}>{`First to ${target} wins`}</Text>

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
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 8, 12, 0.82)',
    justifyContent: 'center',
    padding: space.lg,
  },
  panel: { backgroundColor: color.surface, borderRadius: 28, padding: space.lg },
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
  secondaryText: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
});
