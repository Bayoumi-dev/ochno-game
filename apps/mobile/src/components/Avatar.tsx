import { Image } from 'expo-image';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { font } from '@/design/tokens';

import { AVATARS } from './avatars.generated';

export { AVATARS };

/** Soft backgrounds with matching dark initials, picked by the player's id. */
const PALETTE: readonly (readonly [string, string])[] = [
  ['#CECBF6', '#3C3489'],
  ['#F5C4B3', '#712B13'],
  ['#B5D4F4', '#0C447C'],
  ['#C0DD97', '#27500A'],
  ['#FAC775', '#412402'],
  ['#F4C0D1', '#72243E'],
  ['#9FE1CB', '#085041'],
];

/** "Guest4821" → "G", "Sara Ali" → "SA", "Omar" → "OM". */
export function initials(name: string): string {
  const clean = name.trim();
  if (/^Guest\d+$/.test(clean)) return 'G';
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || '?';
}

function paletteFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length]!;
}

/**
 * The player's picture: their own photo when they uploaded one, else the drawn picture they
 * picked, else their initials (older apps).
 */
export function Avatar({
  id,
  name,
  avatar,
  photoUrl,
  size = 40,
  dot,
  style,
}: {
  id: string;
  name: string;
  /** Index into AVATARS. */
  avatar?: number | null;
  /** Their own photo; wins over `avatar`. */
  photoUrl?: string | null;
  size?: number;
  /** A status dot in the corner. */
  dot?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const picture = avatar == null ? undefined : AVATARS[avatar];
  const [bg, fg] = paletteFor(id);
  const statusDot = dot && (
    <View
      style={[
        styles.dot,
        {
          backgroundColor: dot,
          width: size * 0.3,
          height: size * 0.3,
          borderRadius: size * 0.15,
        },
      ]}
    />
  );
  if (photoUrl) {
    return (
      <View style={[{ width: size, height: size }, style]} accessible={false}>
        <Image
          source={{ uri: photoUrl }}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          contentFit="cover"
          transition={150}
          cachePolicy="memory-disk"
        />
        {statusDot}
      </View>
    );
  }
  if (picture) {
    return (
      <View style={[{ width: size, height: size }, style]} accessible={false}>
        <SvgXml xml={picture.xml} width={size} height={size} />
        {statusDot}
      </View>
    );
  }
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg },
        style,
      ]}
      accessible={false}
    >
      <Text style={[styles.text, { color: fg, fontSize: size * 0.36 }]} allowFontScaling={false}>
        {initials(name)}
      </Text>
      {statusDot}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: font.uiBold },
  dot: { position: 'absolute', right: -1, bottom: -1, borderWidth: 2, borderColor: '#0E0F14' },
});
