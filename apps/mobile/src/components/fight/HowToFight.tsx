import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { color, font, space } from '@/design/tokens';

const ROWS: { icon: string; title: string; text: string }[] = [
  {
    icon: '🕹',
    title: 'Move',
    text: 'Drag on the left. Push all the way and hold to run. Circle around to find an angle.',
  },
  {
    icon: '👊',
    title: 'Punch',
    text: 'Quick jab. Stick sideways: hook, hits side-steppers. Stick away: uppercut, launches. Running: dash punch.',
  },
  {
    icon: '🦶',
    title: 'Kick',
    text: 'Longer reach. Stick sideways: roundhouse, knocks down. Stick away: low sweep, jump over it. Running: slide.',
  },
  {
    icon: '🔗',
    title: 'Combos',
    text: 'Press again as a hit lands. Try 👊👊👊, 👊👊🦶, 👊🦶, 🦶👊👊 and 🦶🦶. A miss can’t be chained: you’re wide open.',
  },
  {
    icon: '🛡',
    title: 'Guard',
    text: 'Hold to block from the front. Raise it just as a hit arrives to parry and stun them. Heavy kicks break it.',
  },
  {
    icon: '💨',
    title: 'Dodge',
    text: 'Slips through attacks in the direction of the stick. Sideways is best: then punish.',
  },
  {
    icon: '🔁',
    title: 'Mix it up',
    text: 'Repeating the same attack makes it slow, weak and easy to parry.',
  },
  {
    icon: '🔥',
    title: 'Blast',
    text: 'Land 3 hits in a row to unlock it. Missing, being blocked or getting hit starts the count over; once it’s ready it waits for you. It hits from any distance: dodge it, jump it, guard it, or guard at the last moment to send it back.',
  },
  {
    icon: '⚡',
    title: 'Meter',
    text: 'Hits and combos fill it. Half: speed boost for 5 seconds. Full: a finisher with a long wind-up that can be dodged.',
  },
];

/** The controls and the ideas of the fight, in one card. */
export function HowToFight({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">
            How to fight
          </Text>
          <ScrollView style={styles.list} contentContainerStyle={styles.rows}>
            {ROWS.map((r) => (
              <View key={r.title} style={styles.row}>
                <Text style={styles.icon}>{r.icon}</Text>
                <View style={styles.flex}>
                  <Text style={styles.name}>{r.title}</Text>
                  <Text style={styles.text}>{r.text}</Text>
                </View>
              </View>
            ))}
          </ScrollView>
          <Button label="Got it" variant="volt" onPress={onClose} />
          <Pressable onPress={onClose} accessibilityLabel="Close" style={styles.close}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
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
  row: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  icon: { fontSize: 24, width: 32, textAlign: 'center' },
  name: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  text: { color: color.textMuted, fontFamily: font.ui, fontSize: 14, lineHeight: 20 },
  close: { position: 'absolute', right: 14, top: 14, padding: 10 },
  closeText: { color: color.textMuted, fontSize: 18 },
});
