import { EMOTES, type Emote } from '@ochno/protocol';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmoteFace } from '@/components/emotes/EmoteFace';
import { color, radius, space } from '@/design/tokens';
import { EMOTE_NAME } from '@/feel/emotes';

type Props = {
  visible: boolean;
  onPick: (emote: Emote) => void;
  onClose: () => void;
};

/** The emoji reactions, dropped down under the top bar. */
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
              accessibilityLabel={`React: ${EMOTE_NAME[emote]}`}
              style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
            >
              <EmoteFace emote={emote} size={52} />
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
    width: '22%',
    paddingVertical: space.sm + 2,
    alignItems: 'center',
    borderRadius: radius.lg,
    backgroundColor: color.surfaceRaised,
  },
  pressed: { backgroundColor: 'rgba(245,185,21,0.35)' },
});
