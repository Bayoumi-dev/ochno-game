import { COLOURS, type Colour } from '@ochno/ludo';
import { memo } from 'react';
import Svg, { Circle, G, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import {
  ARM,
  CORNER_START,
  GRID,
  HOME_COLUMN,
  LUDO_COLOR,
  LUDO_TINT,
  PATH,
  YARD,
  cornerOf,
  safeCells,
  slotCentre,
  type Corner,
} from './geometry';

const PAPER = '#F6F5EC';
const LINE = '#D6D3C8';
const UNUSED = '#C9C7BD';
const UNUSED_TINT = '#E6E4DC';
const STAR = '#B4B2A9';
const ARROW: Record<Corner, string> = { TL: '→', TR: '↓', BR: '←', BL: '↑' };

type Props = {
  size: number;
  /** Your colour, drawn bottom left. */
  you: Colour;
  /** Colours in play; the others are greyed out. */
  inPlay: readonly Colour[];
};

/** The board itself (no tokens): yards, track, home columns, stars and the middle. */
export const Board = memo(function Board({ size, you, inPlay }: Props) {
  const c = size / GRID;
  const fillOf = (colour: Colour) => (inPlay.includes(colour) ? LUDO_COLOR[colour] : UNUSED);
  const stars = safeCells(you).filter(
    (cell) => !Object.values(CORNER_START).some((i) => PATH[i] === cell),
  );
  const m = (ARM + 1.5) * c;
  const a = ARM * c;
  const b = (ARM + 3) * c;
  const triangle: Record<Corner, string> = {
    TL: `${a},${a} ${a},${b} ${m},${m}`,
    TR: `${a},${a} ${b},${a} ${m},${m}`,
    BR: `${b},${a} ${b},${b} ${m},${m}`,
    BL: `${a},${b} ${b},${b} ${m},${m}`,
  };
  // The white square inside each yard, holding the four token slots.
  const inner = ARM / 2 - 2;

  return (
    <Svg width={size} height={size} accessible={false}>
      <Rect width={size} height={size} rx={c * 0.9} fill={PAPER} />
      {PATH.map(([x, y], i) => (
        <Rect
          key={`p${i}`}
          x={x * c}
          y={y * c}
          width={c}
          height={c}
          fill="none"
          stroke={LINE}
          strokeWidth={1}
        />
      ))}
      {COLOURS.map((colour) => {
        const corner = cornerOf(colour, you);
        const used = inPlay.includes(colour);
        const fill = fillOf(colour);
        const [x0, y0] = YARD[corner];
        const [sx, sy] = PATH[CORNER_START[corner]]!;
        return (
          <G key={colour}>
            <Rect
              x={x0 * c + 2}
              y={y0 * c + 2}
              width={ARM * c - 4}
              height={ARM * c - 4}
              rx={c * 0.9}
              fill={fill}
            />
            <Rect
              x={(x0 + inner) * c}
              y={(y0 + inner) * c}
              width={4 * c}
              height={4 * c}
              rx={c * 0.8}
              fill="#FFFFFF"
              opacity={used ? 1 : 0.6}
            />
            {[0, 1, 2, 3].map((s) => {
              const [cx, cy] = slotCentre(s);
              return (
                <Circle
                  key={s}
                  cx={(x0 + cx) * c}
                  cy={(y0 + cy) * c}
                  r={c * 0.62}
                  fill={used ? LUDO_TINT[colour] : UNUSED_TINT}
                  stroke={fill}
                  strokeWidth={1.5}
                />
              );
            })}
            {HOME_COLUMN[corner].map(([x, y], i) => (
              <Rect
                key={`h${i}`}
                x={x * c}
                y={y * c}
                width={c}
                height={c}
                fill={fill}
                stroke="rgba(0,0,0,0.12)"
                strokeWidth={1}
              />
            ))}
            <Rect x={sx * c} y={sy * c} width={c} height={c} fill={fill} />
            <SvgText
              x={(sx + 0.5) * c}
              y={(sy + 0.5) * c + c * 0.2}
              fontSize={c * 0.6}
              fontWeight="900"
              textAnchor="middle"
              fill="#FFFFFF"
            >
              {ARROW[corner]}
            </SvgText>
            <Polygon points={triangle[corner]} fill={fill} />
          </G>
        );
      })}
      {stars.map(([x, y], i) => (
        <SvgText
          key={`s${i}`}
          x={(x + 0.5) * c}
          y={(y + 0.5) * c + c * 0.27}
          fontSize={c * 0.75}
          textAnchor="middle"
          fill={STAR}
        >
          ★
        </SvgText>
      ))}
      <Circle cx={m} cy={m} r={c * 0.55} fill="#FFFFFF" opacity={0.9} />
    </Svg>
  );
});
