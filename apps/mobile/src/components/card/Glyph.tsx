import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { font } from '@/design/tokens';

/**
 * Big centre text with a hard offset shadow, drawn as two stacked copies
 * (Android's textShadow needs a blur radius, which would soften the look).
 */
export function ShadowText({
  children,
  size,
  color,
  shadow,
  offset,
}: {
  children: string;
  size: number;
  color: string;
  shadow: string;
  offset: number;
}) {
  const style = {
    fontFamily: font.display,
    fontSize: size,
    lineHeight: size * 1.15,
    includeFontPadding: false,
    textAlign: 'center' as const,
  };
  return (
    <View>
      <Text style={[style, styles.shadow, { color: shadow, left: offset, top: offset }]}>
        {children}
      </Text>
      <Text style={[style, { color }]}>{children}</Text>
    </View>
  );
}

/** Same hard-shadow treatment for an SVG icon: render it twice, the first copy offset. */
export function ShadowIcon({
  render,
  offset,
  size,
}: {
  render: (role: 'shadow' | 'glyph') => ReactNode;
  offset: number;
  size: number;
}) {
  return (
    <View style={{ width: size, height: size }}>
      <View style={[styles.shadow, { left: offset, top: offset }]}>{render('shadow')}</View>
      {render('glyph')}
    </View>
  );
}

/** Small top-left index text, e.g. "7", "S", "+2", "W". */
export function IndexText({
  children,
  size,
  color,
}: {
  children: string;
  size: number;
  color: string;
}) {
  return (
    <Text
      style={{
        fontFamily: font.display,
        fontSize: size,
        lineHeight: size * 1.15,
        color,
        includeFontPadding: false,
      }}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  shadow: { position: 'absolute' },
});
