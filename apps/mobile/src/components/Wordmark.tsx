import { StyleSheet, Text, View } from 'react-native';

import { color } from '@/design/tokens';

/** "ochno." with the Volt full stop. Placeholder type until the brand font is added. */
export function Wordmark({ size = 56 }: { size?: number }) {
  const dot = size * 0.2;
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="ochno">
      <Text style={[styles.word, { fontSize: size, lineHeight: size * 1.1 }]}>ochno</Text>
      <View
        style={[
          styles.dot,
          { width: dot, height: dot, borderRadius: dot * 0.3, marginBottom: size * 0.16 },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  word: { color: color.cream, fontWeight: '900', letterSpacing: -2 },
  dot: { backgroundColor: color.volt, marginLeft: 2 },
});
