import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Wordmark } from '@/components/Wordmark';
import { color, font, radius, space } from '@/design/tokens';

export function TopBar({
  word = 'ochno',
  meta,
  onMenu,
}: {
  /** The game's wordmark. */
  word?: string;
  /** Small text left of the buttons, e.g. "Round 2 · 120 pts". */
  meta?: string;
  onMenu: () => void;
}) {
  return (
    <View style={styles.bar}>
      <Wordmark size={30} text={word} />
      <View style={styles.right}>
        {meta !== undefined && (
          <Text maxFontSizeMultiplier={1.3} style={styles.meta}>
            {meta}
          </Text>
        )}
        <Pressable
          onPress={onMenu}
          accessibilityRole="button"
          accessibilityLabel="Menu"
          style={({ pressed }) => [styles.menu, pressed && styles.pressed]}
        >
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.line} />
          ))}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  right: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meta: { color: color.textMuted, fontFamily: font.ui, fontSize: 15 },
  menu: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    // Soft dark buttons on the felt.
    backgroundColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  pressed: { opacity: 0.7 },
  line: { width: 18, height: 2, borderRadius: 1, backgroundColor: color.text },
});
