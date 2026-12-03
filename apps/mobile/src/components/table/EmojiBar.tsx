import { EMOTE_EMOJI, EMOTES, type Emote } from '@ochno/protocol';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { space } from '@/design/tokens';

/** A row of emoji reactions: tap one and it pops up over your picture for everyone. */
export function EmojiBar({ onPick }: { onPick: (emote: Emote) => void }) {
  return (
    <View style={styles.row}>
      {EMOTES.map((emote) => (
        <Pressable
          key={emote}
          onPress={() => onPick(emote)}
          accessibilityRole="button"
          accessibilityLabel={`React ${EMOTE_EMOJI[emote]}`}
          hitSlop={4}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.emoji} allowFontScaling={false}>
            {EMOTE_EMOJI[emote]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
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
  pressed: { transform: [{ scale: 1.25 }], backgroundColor: 'rgba(0,0,0,0.4)' },
  emoji: { fontSize: 20 },
});
