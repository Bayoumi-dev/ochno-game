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
          <Circle cx={50} cy={50} r={34} stroke={color} strokeWidth={11} fill="none" />
          <Line x1={27} y1={27} x2={73} y2={73} stroke={color} strokeWidth={11} />
        </>
      ) : (
        <>
          <Path
            d="M16 37 H78 M62 22 L80 37 L62 52"
            stroke={color}
            strokeWidth={11}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Path
            d="M84 65 H22 M38 50 L20 65 L38 80"
            stroke={color}
            strokeWidth={11}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </>
      )}
    </Svg>
  );
}
