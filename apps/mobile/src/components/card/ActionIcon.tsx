import Svg, { Circle, Line, Path } from 'react-native-svg';

/** Skip (⊘) and Reverse (⇄) icons, drawn on a 100×100 grid. */
export function ActionIcon({
  kind,
  size,
  color,
}: {
  kind: 'skip' | 'reverse';
  size: number;
  color: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {kind === 'skip' ? (
        <>
          <Circle cx={50} cy={50} r={33} stroke={color} strokeWidth={13} fill="none" />
          <Line
            x1={27}
            y1={73}
            x2={73}
            y2={27}
            stroke={color}
            strokeWidth={13}
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <Path
            d="M20 40 H72 M58 25 L75 40 L58 55"
            stroke={color}
            strokeWidth={12}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Path
            d="M80 62 H28 M42 47 L25 62 L42 77"
            stroke={color}
            strokeWidth={12}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </>
      )}
    </Svg>
  );
}
