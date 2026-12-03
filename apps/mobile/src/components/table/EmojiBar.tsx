import { EMOTES, type Emote } from '@ochno/protocol';
import { Pressable, StyleSheet, View } from 'react-native';

import { EmoteFace } from '@/components/emotes/EmoteFace';
import { space } from '@/design/tokens';
import { EMOTE_NAME } from '@/feel/emotes';

/** A row of reactions: tap one and it shows over your picture for everyone. */
export function EmojiBar({ onPick }: { onPick: (emote: Emote) => void }) {
  return (
    <View style={styles.row}>
      {EMOTES.map((emote) => (
        <Pressable
          key={emote}
          onPress={() => onPick(emote)}
          accessibilityRole="button"
          accessibilityLabel={`React: ${EMOTE_NAME[emote]}`}
          hitSlop={4}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <EmoteFace emote={emote} size={32} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  button: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: 'rgba(245,185,21,0.45)' },
});
