import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Wordmark } from '@/components/Wordmark';
import { color, font, radius, space } from '@/design/tokens';

export function TopBar({
  round,
  points,
  onMenu,
}: {
  round: number;
  points: number;
  onMenu: () => void;
}) {
  return (
    <View style={styles.bar}>
      <Wordmark size={30} />
      <View style={styles.right}>
        <Text style={styles.meta}>{`Round ${round} · ${points} pts`}</Text>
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
  right: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  meta: { color: color.textMuted, fontFamily: font.ui, fontSize: 15 },
  menu: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  pressed: { opacity: 0.7 },
  line: { width: 18, height: 2, borderRadius: 1, backgroundColor: color.text },
});
