import { SUIT_SHAPE, type Suit, type SuitShape } from '@ochno/engine';
import { Circle, G, Polygon, Rect } from 'react-native-svg';

type ShapeProps = {
  shape: SuitShape;
  /** Centre of the shape in the parent SVG's coordinates. */
  cx: number;
  cy: number;
  /** Width/height of the shape's bounding box. */
  size: number;
  fill: string;
  /** Degrees, around the shape's centre. */
  rotation?: number;
};

/** One suit shape drawn inside an existing <Svg>. Triangle ▲, circle ●, square ■, diamond ◆. */
export function ShapePath({ shape, cx, cy, size, fill, rotation = 0 }: ShapeProps) {
  const h = size / 2;
  let node;
  switch (shape) {
    case 'triangle':
      // Equilateral-ish, visually centred (the PDF's triangles sit slightly low).
      node = (
        <Polygon
          points={`${cx},${cy - h} ${cx + h * 1.1},${cy + h * 0.85} ${cx - h * 1.1},${cy + h * 0.85}`}
          fill={fill}
        />
      );
      break;
    case 'circle':
      node = <Circle cx={cx} cy={cy} r={h} fill={fill} />;
      break;
    case 'square':
      node = <Rect x={cx - h} y={cy - h} width={size} height={size} fill={fill} />;
      break;
    case 'diamond':
      node = (
        <Polygon
          points={`${cx},${cy - h} ${cx + h},${cy} ${cx},${cy + h} ${cx - h},${cy}`}
          fill={fill}
        />
      );
      break;
  }
  return rotation ? (
    <G rotation={rotation} origin={`${cx}, ${cy}`}>
      {node}
    </G>
  ) : (
    node
  );
}

export function suitShape(suit: Suit): SuitShape {
  return SUIT_SHAPE[suit];
}
