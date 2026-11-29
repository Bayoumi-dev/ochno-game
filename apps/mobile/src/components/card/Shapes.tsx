import type { Suit } from '@ochno/engine';
import Svg, { Circle, G, Path, Polygon, Rect } from 'react-native-svg';

import { cardColor, suitColor } from '@/design/tokens';

/** One suit's own shape on a 100×100 grid: Ember ▲, Tide ●, Moss ■ (rounded), Volt ◆. */
function ShapeNode({ suit, fill }: { suit: Suit; fill: string }) {
  switch (suit) {
    case 'ember':
      return <Polygon points="50,6 96,90 4,90" fill={fill} />;
    case 'tide':
      return <Circle cx={50} cy={50} r={46} fill={fill} />;
    case 'moss':
      return <Rect x={6} y={6} width={88} height={88} rx={16} fill={fill} />;
    case 'volt':
      return <Polygon points="50,2 98,50 50,98 2,50" fill={fill} />;
  }
}

export function SuitShape({ suit, size, fill }: { suit: Suit; size: number; fill: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <ShapeNode suit={suit} fill={fill} />
    </Svg>
  );
}

/** The four suit shapes in a row, each in its own colour. */
export function SuitRow({ size, gap }: { size: number; gap: number }) {
  const suits: Suit[] = ['ember', 'tide', 'moss', 'volt'];
  const step = 100 + (gap / size) * 100;
  return (
    <Svg width={size * 4 + gap * 3} height={size} viewBox={`0 0 ${step * 3 + 100} 100`}>
      {suits.map((s, i) => (
        <G key={s} x={i * step}>
          <ShapeNode suit={s} fill={suitColor[s]} />
        </G>
      ))}
    </Svg>
  );
}

/** The wild mark: a ring split into the four suit colours, with a dark hole. */
export function Wheel({ size, hole }: { size: number; hole: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d="M50 50 L50 4 A46 46 0 0 1 96 50 Z" fill={suitColor.tide} />
      <Path d="M50 50 L96 50 A46 46 0 0 1 50 96 Z" fill={suitColor.moss} />
      <Path d="M50 50 L50 96 A46 46 0 0 1 4 50 Z" fill={suitColor.volt} />
      <Path d="M50 50 L4 50 A46 46 0 0 1 50 4 Z" fill={suitColor.ember} />
      <Circle cx={50} cy={50} r={hole} fill={cardColor.wildBody} />
    </Svg>
  );
}
