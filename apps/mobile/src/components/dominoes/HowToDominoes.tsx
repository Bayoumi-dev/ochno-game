import type { DominoMode } from '@ochno/dominoes';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { color, font, space } from '@/design/tokens';

import { TileFace } from './TileFace';

const ROWS: { p: number; q: number; title: string; text: string }[] = [
  {
    p: 3,
    q: 1,
    title: 'Match an end',
    text: 'Tap a raised tile. It joins the end of the chain with the same number.',
  },
  {
    p: 2,
    q: 5,
    title: 'Fits both ends?',
    text: 'Both places light up. Tap the one you want.',
  },
  {
    p: 0,
    q: 0,
    title: 'No match',
    text: 'Tap the pile to draw until you can play. When it is empty, you pass.',
  },
  {
    p: 6,
    q: 6,
    title: 'Who starts',
    text: 'The highest double goes down first, across the chain.',
  },
  {
    p: 1,
    q: 4,
    title: 'Win the round',
    text: 'Play your last tile. If nobody can move, the fewest dots wins.',
  },
];

const MODES: Record<DominoMode, string> = {
  draw: 'Draw: no match? Draw from the pile until you can play.',
  block: 'Block: no drawing. No match means you pass.',
  fives:
    'Fives: score when the two open ends add up to 5, 10, 15 or 20. A double at an end counts both halves.',
};

/** The rules of dominoes, in one card. */
export function HowToDominoes({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">
            How to play
          </Text>
          <ScrollView style={styles.list} contentContainerStyle={styles.rows}>
            {ROWS.map((r) => (
              <View key={r.title} style={styles.row}>
                <View style={styles.art}>
                  <TileFace p={r.p} q={r.q} u={24} standing={false} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name}>{r.title}</Text>
                  <Text style={styles.text}>{r.text}</Text>
                </View>
              </View>
            ))}
            <View style={styles.modes}>
              <Text style={styles.name}>Three ways to play</Text>
              {Object.values(MODES).map((text) => (
                <Text key={text} style={styles.text}>
                  {text}
                </Text>
              ))}
            </View>
          </ScrollView>
          <Button label="Got it" variant="volt" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(8,8,12,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.md,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '92%',
    backgroundColor: color.surface,
    borderRadius: 28,
    padding: space.lg,
    gap: space.md,
  },
  title: { color: color.text, fontFamily: font.display, fontSize: 26 },
  list: { flexGrow: 0, flexShrink: 1 },
  rows: { gap: space.md },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  art: { width: 52, alignItems: 'center' },
  flex: { flex: 1 },
  modes: { gap: space.xs },
  name: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  text: { color: '#C3C4CC', fontFamily: font.ui, fontSize: 14, lineHeight: 20 },
});
