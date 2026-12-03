import Svg, { Circle, G, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import { cardColor, color, font } from '@/design/tokens';

const PIPS = [
  [110, 108],
  [146, 108],
  [128, 126],
  [110, 144],
  [146, 144],
] as const;

/**
 * The Games Club logo: an Ochno card with a dice in front. Same drawing as the app icon
 * (dist/logo-assets.html), centred in a square of `size`.
 */
export function Logo({ size = 44 }: { size?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      accessibilityRole="image"
      accessibilityLabel="Games Club"
    >
      <G transform="translate(100 100) scale(0.9) translate(-108 -103)">
        <G transform="rotate(-12 84 92)">
          <Rect
            x={40}
            y={30}
            width={86}
            height={120}
            rx={15}
            fill={color.ember}
            stroke={cardColor.border}
            strokeWidth={7}
          />
          <Polygon points="83,64 113,118 53,118" fill="rgba(255,255,255,0.25)" />
          <SvgText
            x={83}
            y={112}
            fontFamily={font.display}
            fontSize={44}
            fill="#FFFFFF"
            textAnchor="middle"
          >
            8
          </SvgText>
        </G>
        <G transform="rotate(12 128 128)">
          <Rect x={90} y={92} width={76} height={76} rx={17} fill="#C9C7BD" />
          <Rect x={90} y={88} width={76} height={76} rx={17} fill="#FFFFFF" />
          {PIPS.map(([cx, cy]) => (
            <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={7.5} fill={color.ink} />
          ))}
        </G>
      </G>
    </Svg>
  );
}
