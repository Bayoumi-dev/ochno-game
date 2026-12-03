import { StyleSheet } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

export const dominoColor = { light: '#8C5430', mid: '#5C3620', edge: '#24120A' } as const;

/** The walnut table behind the dominoes, lit a little above the middle. */
export function DominoBackground() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="walnut" cx="50%" cy="45%" rx="95%" ry="66%" fx="50%" fy="45%">
          <Stop offset="0" stopColor={dominoColor.light} />
          <Stop offset="0.52" stopColor={dominoColor.mid} />
          <Stop offset="1" stopColor={dominoColor.edge} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#walnut)" />
    </Svg>
  );
}
