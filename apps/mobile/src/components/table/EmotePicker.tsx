import { EMOTES, type Emote } from '@ochno/protocol';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, radius, space } from '@/design/tokens';
import { EMOTE_TEXT } from '@/feel/emotes';

type Props = {
  visible: boolean;
  onPick: (emote: Emote) => void;
  onClose: () => void;
};

/** The preset reactions, dropped down under the top bar. */
export function EmotePicker({ visible, onPick, onClose }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close reactions">
        <View style={[styles.panel, { marginTop: insets.top + 64 }]}>
          {EMOTES.map((emote) => (
            <Pressable
              key={emote}
              onPress={() => onPick(emote)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
            >
              <Text style={styles.text}>{EMOTE_TEXT[emote]}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(8, 8, 12, 0.5)' },
  panel: {
    marginHorizontal: space.md,
    padding: space.sm,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    justifyContent: 'center',
  },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.pill,
    backgroundColor: color.surfaceRaised,
  },
  pressed: { opacity: 0.7 },
  text: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
});
