import { StyleSheet } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

export const ludoColor = { light: '#34479A', mid: '#24326F', edge: '#151D45' } as const;

/** The deep blue behind the Ludo board, lit a little above the middle. */
export function LudoBackground() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="ludo" cx="50%" cy="45%" rx="90%" ry="65%" fx="50%" fy="45%">
          <Stop offset="0" stopColor={ludoColor.light} />
          <Stop offset="0.5" stopColor={ludoColor.mid} />
          <Stop offset="1" stopColor={ludoColor.edge} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#ludo)" />
    </Svg>
  );
}
