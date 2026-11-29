import { StyleSheet } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { tableColor } from './TableCenter';

/**
 * The green felt that fills the game screen: lit a little above the middle, darker toward
 * the edges, like a table under a lamp. Draws behind everything (pointer events off).
 */
export function Felt() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="felt" cx="50%" cy="45%" rx="85%" ry="60%" fx="50%" fy="45%">
          <Stop offset="0" stopColor={tableColor.feltLight} />
          <Stop offset="0.45" stopColor={tableColor.felt} />
          <Stop offset="1" stopColor={tableColor.feltEdge} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#felt)" />
    </Svg>
  );
}
