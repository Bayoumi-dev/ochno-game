import { pipsIn, type DominoView } from '@ochno/dominoes';
import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { color, font, space } from '@/design/tokens';

import { handFace } from './layout';
import { TileFace } from './TileFace';

type Props = {
  visible: boolean;
  view: DominoView;
  nameOf: (id: string) => string;
  avatarOf: (id: string) => number | null;
  photoOf: (id: string) => string | null;
  onRequestClose: () => void;
  /** The buttons under the scores. */
  children: ReactNode;
};

/** The end of a round or a match: everyone's tiles turned face up, and the points. */
export function DominoRoundSheet({
  visible,
  view,
  nameOf,
  avatarOf,
  photoOf,
  onRequestClose,
  children,
}: Props) {
  const round = view.lastRound;
  const over = view.status === 'over';
  const forPoints = view.rules.target > 0 || view.rules.mode === 'fives';
  const winner = over ? view.winner : (round?.winner ?? null);
  const who = (id: string | null) => (id === view.you ? 'You' : id ? nameOf(id) : 'Someone');
  const title =
    winner === view.you
      ? over
        ? 'You win!'
        : 'You win the round!'
      : `${who(winner)} ${over ? 'wins' : 'wins the round'}`;
  const sub = !round
    ? 'Everyone else left.'
    : round.reason === 'blocked'
      ? 'Nobody can play: the lightest hand wins'
      : `${who(round.winner)} played the last tile`;
  const held = (id: string) => round?.hands[id] ?? [];
  const order = view.players
    .filter((p) => !view.out.includes(p.id))
    .sort((a, b) => {
      if (a.id === winner) return -1;
      if (b.id === winner) return 1;
      return forPoints
        ? view.scores[b.id]! - view.scores[a.id]!
        : pipsIn(held(a.id)) - pipsIn(held(b.id));
    });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onRequestClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.sub}>{sub}</Text>
          {forPoints && round && round.points > 0 && (
            <Text style={styles.points}>{`+${round.points} points`}</Text>
          )}
          <ScrollView style={styles.list} contentContainerStyle={styles.rows}>
            {order.map((p) => {
              const tiles = held(p.id);
              const best = p.id === winner;
              return (
                <View key={p.id} style={[styles.row, best && styles.best]}>
                  <Avatar
                    id={p.id}
                    name={p.name}
                    avatar={avatarOf(p.id)}
                    photoUrl={photoOf(p.id)}
                    size={40}
                  />
                  <View style={styles.middle}>
                    <Text style={[styles.name, best && styles.gold]} numberOfLines={1}>
                      {who(p.id)}
                    </Text>
                    <View style={styles.tiles}>
                      {tiles.map((tile) => (
                        <TileFace key={tile} {...handFace(tile)} u={14} standing />
                      ))}
                      {tiles.length === 0 && <Text style={styles.out}>No tiles left</Text>}
                    </View>
                  </View>
                  <View style={styles.end}>
                    <Text style={[styles.value, best && styles.gold]}>
                      {forPoints ? view.scores[p.id] : tiles.length ? pipsIn(tiles) : '🏆'}
                    </Text>
                    <Text style={styles.unit}>
                      {forPoints ? 'points' : tiles.length ? 'dots' : 'out'}
                    </Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>
          {view.rules.target > 0 && !over && (
            <Text style={styles.sub}>{`First to ${view.rules.target} wins`}</Text>
          )}
          <View style={styles.buttons}>{children}</View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8,8,12,0.74)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.md,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '92%',
    backgroundColor: color.surface,
    borderRadius: 28,
    padding: space.lg,
    gap: 4,
  },
  title: { color: color.text, fontFamily: font.display, fontSize: 28, textAlign: 'center' },
  sub: { color: '#B3B4BE', fontFamily: font.ui, fontSize: 15, textAlign: 'center' },
  points: { color: color.volt, fontFamily: font.uiBold, fontSize: 20, textAlign: 'center' },
  list: { flexGrow: 0, flexShrink: 1, marginTop: space.sm },
  rows: { gap: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 16,
    backgroundColor: color.surfaceRaised,
  },
  best: { backgroundColor: 'rgba(245,185,21,0.14)' },
  middle: { flex: 1, gap: 3 },
  name: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  gold: { color: color.volt },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, minHeight: 20, alignItems: 'center' },
  out: { color: color.textMuted, fontFamily: font.ui, fontSize: 13 },
  end: { alignItems: 'center', minWidth: 46 },
  value: { color: color.text, fontFamily: font.display, fontSize: 20 },
  unit: { color: color.textMuted, fontFamily: font.ui, fontSize: 11 },
  buttons: { alignSelf: 'stretch', gap: space.sm, marginTop: space.md },
});
