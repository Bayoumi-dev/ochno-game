import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { color, font, radius, space } from '@/design/tokens';

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'volt' | 'secondary';
  disabled?: boolean;
  busy?: boolean;
  style?: ViewStyle;
};

/** The app's standard buttons: cream (primary), Volt (main call to action) and dark. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  busy,
  style,
}: ButtonProps) {
  const dark = variant === 'secondary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        (disabled || busy) && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={dark ? color.text : color.ink} />
      ) : (
        <Text style={[styles.label, { color: dark ? color.text : color.ink }]}>{label}</Text>
      )}
    </Pressable>
  );
}

/** "‹ Back" at the top of a screen: a 48dp target sized to its text. */
export function BackLink({
  onPress,
  label = 'Back',
  style,
}: {
  onPress: () => void;
  label?: string;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.back, pressed && styles.backPressed, style]}
    >
      <Text style={styles.backText}>{`‹ ${label}`}</Text>
    </Pressable>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.section}>{children}</Text>;
}

/** A row with a label and an on/off pill. */
export function ToggleRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      style={styles.toggleRow}
    >
      <View style={styles.toggleText}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {hint && <Text style={styles.toggleHint}>{hint}</Text>}
      </View>
      <View style={[styles.track, value && styles.trackOn]}>
        <View style={[styles.knob, value && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 58,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  primary: { backgroundColor: color.cream },
  volt: { backgroundColor: color.volt, borderBottomWidth: 4, borderBottomColor: '#C08F0C' },
  secondary: { backgroundColor: color.surface },
  disabled: { opacity: 0.4 },
  pressed: { transform: [{ scale: 0.98 }] },
  label: { fontFamily: font.uiBold, fontSize: 18 },
  back: { alignSelf: 'flex-start', minHeight: 48, minWidth: 48, justifyContent: 'center' },
  backPressed: { opacity: 0.6 },
  backText: { color: color.textMuted, fontFamily: font.ui, fontSize: 16 },
  section: {
    color: color.textMuted,
    fontFamily: font.uiBold,
    fontSize: 12,
    letterSpacing: 2,
    marginBottom: space.sm,
  },
  toggleRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm + 2,
  },
  toggleText: { flex: 1 },
  toggleLabel: { color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  toggleHint: { color: color.textMuted, fontFamily: font.ui, fontSize: 13, marginTop: 2 },
  track: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: color.surfaceRaised,
    padding: 3,
  },
  trackOn: { backgroundColor: color.moss },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: color.textMuted },
  knobOn: { backgroundColor: color.white, transform: [{ translateX: 20 }] },
});
