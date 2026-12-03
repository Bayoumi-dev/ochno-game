import Svg, { Circle, Line, Rect } from 'react-native-svg';

/** Pip positions on a half, by cell of a 3 × 3 grid. */
const CELLS: Record<number, readonly number[]> = {
  0: [],
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const IVORY = '#FAF4E3';
const SHINE = '#FFFDF6';
const EDGE = '#BFB08A';
const LINE = '#B9AB86';
const PIN = '#C99A2E';
const INK = '#1B1C22';

/** How thick the tile's lower edge looks, as a share of its width. */
export const THICKNESS = 0.1;

/**
 * A domino, `u` wide and twice as long: an ivory tile with a brass pin and a thick edge.
 * `p` and `q` are the numbers on its two halves (left and right, or top and bottom).
 */
export function TileFace({
  p,
  q,
  u,
  standing,
}: {
  p: number;
  q: number;
  u: number;
  standing: boolean;
}) {
  const w = standing ? u : 2 * u;
  const h = standing ? 2 * u : u;
  const edge = u * THICKNESS;
  const r = u * 0.17;
  const margin = u * 0.17;
  const pip = u * 0.095;
  const dots = [p, q].flatMap((n, half) =>
    CELLS[n]!.map((cell) => {
      const col = cell % 3;
      const row = Math.floor(cell / 3);
      // Lying down, the faces turn with the tile.
      const gx = standing ? col : row;
      const gy = standing ? row : 2 - col;
      return {
        key: `${half}${cell}`,
        cx: (0.24 + gx * 0.26) * u + (standing ? 0 : half * u),
        cy: (0.24 + gy * 0.26) * u + (standing ? half * u : 0),
      };
    }),
  );
  return (
    <Svg width={w} height={h + edge} viewBox={`0 0 ${w} ${h + edge}`}>
      <Rect x={0} y={edge} width={w} height={h} rx={r} fill={EDGE} />
      <Rect x={0} y={0} width={w} height={h} rx={r} fill={IVORY} />
      <Rect
        x={u * 0.05}
        y={u * 0.05}
        width={w - u * 0.1}
        height={h * 0.45}
        rx={r * 0.8}
        fill={SHINE}
      />
      <Line
        x1={standing ? margin : w / 2}
        y1={standing ? h / 2 : margin}
        x2={standing ? w - margin : w / 2}
        y2={standing ? h / 2 : h - margin}
        stroke={LINE}
        strokeWidth={Math.max(1, u * 0.045)}
      />
      <Circle cx={w / 2} cy={h / 2} r={u * 0.075} fill={PIN} />
      {dots.map((d) => (
        <Circle key={d.key} cx={d.cx} cy={d.cy} r={pip} fill={INK} />
      ))}
    </Svg>
  );
}
