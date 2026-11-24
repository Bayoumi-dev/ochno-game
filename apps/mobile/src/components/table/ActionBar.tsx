import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, font, space } from '@/design/tokens';

type Props = {
  drawLabel: string;
  canDraw: boolean;
  onDraw: () => void;
  canPlay: boolean;
  onPlay: () => void;
  ochnoLabel: string;
  canOchno: boolean;
  onOchno: () => void;
};

/** Draw / Play card / Ochno! */
export function ActionBar(p: Props) {
  return (
    <View style={styles.row}>
      <Button
        label={p.drawLabel}
        enabled={p.canDraw}
        onPress={p.onDraw}
        style={styles.draw}
        textStyle={styles.drawText}
      />
      <Button
        label="Play card"
        enabled={p.canPlay}
        onPress={p.onPlay}
        style={styles.play}
        textStyle={styles.darkText}
        grow
      />
      <Button
        label={p.ochnoLabel}
        enabled={p.canOchno}
        onPress={p.onOchno}
        style={styles.ochno}
        textStyle={styles.darkText}
      />
    </View>
  );
}

function Button({
  label,
  enabled,
  onPress,
  style,
  textStyle,
  grow,
}: {
  label: string;
  enabled: boolean;
  onPress: () => void;
  style: object;
  textStyle: object;
  grow?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !enabled }}
      style={({ pressed }) => [
        styles.button,
        style,
        grow && styles.grow,
        !enabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.text, textStyle]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, paddingHorizontal: space.md },
  button: {
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
    minWidth: 96,
  },
  grow: { flex: 1 },
  draw: { backgroundColor: color.surface },
  play: { backgroundColor: color.cream },
  ochno: {
    backgroundColor: color.volt,
    borderBottomWidth: 4,
    borderBottomColor: '#C08F0C',
    minWidth: 118,
  },
  text: { fontFamily: font.uiBold, fontSize: 18 },
  drawText: { color: color.text },
  darkText: { color: color.ink },
  disabled: { opacity: 0.38 },
  pressed: { transform: [{ scale: 0.97 }] },
});
