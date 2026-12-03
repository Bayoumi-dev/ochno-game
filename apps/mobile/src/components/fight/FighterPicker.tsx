import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, font, space } from '@/design/tokens';

import { FIGHTER_INFO, FRONT, type Cast, type FighterName } from './sprites';

/** Two big cards: Dudu or Bubu, or Cat or Caty. */
export function FighterPicker({
  cast,
  value,
  onChange,
}: {
  cast: Cast;
  value: FighterName;
  onChange: (fighter: FighterName) => void;
}) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {(['dudu', 'bubu'] as const).map((f) => {
        const on = value === f;
        const info = FIGHTER_INFO[cast][f];
        return (
          <Pressable
            key={f}
            onPress={() => onChange(f)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${info.name}, ${info.strength}`}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: info.card },
              on && styles.on,
              pressed && styles.pressed,
            ]}
          >
            <Image source={FRONT[cast][f]} style={styles.picture} contentFit="contain" />
            <Text style={[styles.name, info.dark && styles.dark]}>{info.name}</Text>
            <Text style={[styles.hint, info.dark && styles.dark]}>{info.strength}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  card: {
    flex: 1,
    alignItems: 'center',
    paddingTop: space.sm,
    paddingBottom: space.sm + 2,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: 'transparent',
  },
  on: { borderColor: color.volt },
  pressed: { opacity: 0.8 },
  picture: { width: 120, height: 130 },
  name: { color: color.text, fontFamily: font.display, fontSize: 20, marginTop: 2 },
  hint: { color: color.textMuted, fontFamily: font.ui, fontSize: 12 },
  dark: { color: '#4A2C22' },
});
