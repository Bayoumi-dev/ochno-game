import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { OpponentSeat, seatMetrics, YouSeat, type OpponentSeatProps } from './Seat';
import { TableCenter } from './TableCenter';

type Box = { x: number; y: number };

type Props = {
  /** The space the table gets (measured). */
  width: number;
  height: number;
  large: boolean;
  /** Everyone else, in the order they play after you. */
  opponents: (OpponentSeatProps & { id: string })[];
  you: Omit<ComponentProps<typeof YouSeat>, 'm'>;
  center: Omit<ComponentProps<typeof TableCenter>, 'width' | 'height'>;
};

/** Largest the middle circle gets (tablets). */
const MAX_CIRCLE = 440;
/** Space between the circle and the seats above and below it. */
const GAP = 6;

/**
 * Everyone around the middle circle, on the full-screen felt. You sit at the bottom; the
 * others sit, in turn order, clockwise from you: one across, two at the top corners, three
 * left, top, right. The middle sits exactly halfway between the top seats and you, and side
 * seats line up with its middle.
 */
export function Table({ width, height, large, opponents, you, center }: Props) {
  const m = seatMetrics(large);
  const n = opponents.length;
  const sides = n >= 3;

  const top = 0;
  // Centres of the top seats' avatars and of yours: the circle goes halfway between them.
  const topAvatar = top + m.ring / 2;
  const yourAvatar = height - m.youRing / 2 - 2;
  const middle = (topAvatar + yourAvatar) / 2;
  // As big as fits: clear of the top seats' names and card backs and of your avatar. Side
  // seats sit on its edge, so leave their avatars room to stay on screen.
  const sideRoom = sides ? width - 2 * (m.avatar * 0.9 + 4) : width - 24;
  const radius = Math.min(
    middle - (top + m.height) - GAP,
    yourAvatar - m.youRing / 2 - middle - GAP,
  );
  const diameter = Math.max(150, Math.min(2 * radius, sideRoom, width * 0.8, MAX_CIRCLE));
  // Short of height (the chat line under your cards), it's an oval: side seats stay off the cards.
  const wide = Math.max(diameter, Math.min(sideRoom, width * 0.8, MAX_CIRCLE));
  const circleTop = middle - diameter / 2;
  const mid = width / 2;

  // Where each opponent's seat box goes (its top-left corner).
  const across = (x: number): Box => ({ x: x - m.width / 2, y: top });
  const side = (x: number): Box => ({ x: x - m.width / 2, y: middle - m.ring / 2 });
  const corner = Math.min(mid - m.width / 2 - 4, Math.max(wide * 0.42, m.width / 2 + 8));
  const sideX = Math.max(m.width / 2 + 2, (width - wide) / 2 + 4);
  const spots: Box[] =
    n === 1
      ? [across(mid)]
      : n === 2
        ? [across(mid - corner), across(mid + corner)]
        : [side(sideX), across(mid), side(width - sideX)];

  return (
    <View style={{ width, height }}>
      <View style={[styles.abs, { left: (width - wide) / 2, top: circleTop }]}>
        <TableCenter width={wide} height={diameter} {...center} />
      </View>
      <View
        style={[styles.abs, styles.you, { top: yourAvatar - m.youRing / 2 }]}
        pointerEvents="box-none"
      >
        <YouSeat m={m} {...you} />
      </View>
      {opponents.map(({ id, ...seat }, i) => {
        const spot = spots[i];
        if (!spot) return null;
        return (
          <View key={id} style={[styles.abs, { left: spot.x, top: spot.y }]}>
            <OpponentSeat m={m} {...seat} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  you: { left: 0, right: 0 },
});
