import { numbersOf, type Tile } from '@ochno/dominoes';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { color } from '@/design/tokens';

import { handFace } from './layout';
import { THICKNESS, TileFace } from './TileFace';

const GAP = 6;

type Props = {
  hand: readonly Tile[];
  /** Screen width to fit in. */
  width: number;
  /** Tiles that fit somewhere now. */
  playable: readonly Tile[];
  /** It's your turn: tiles that don't fit are dimmed. */
  yourTurn: boolean;
  picked: Tile | null;
  /** Changes with every deal, which lets the tiles come in one by one. */
  deal: number;
  onTile: (tile: Tile, at: { x: number; y: number }) => void;
};

/** How wide the tiles are, and how many fit in a row. */
export function handMetrics(count: number, width: number): { u: number; perRow: number } {
  const perRow = count <= 9 ? Math.max(1, count) : Math.ceil(count / 2);
  const fit = (width - 20 - (perRow - 1) * GAP) / perRow;
  return { u: Math.floor(Math.min(count <= 9 ? 44 : 32, fit)), perRow };
}

/** Your tiles, standing in a row. The ones you can play are raised with a yellow rim. */
export function DominoHand({ hand, width, playable, yourTurn, picked, deal, onTile }: Props) {
  const { u, perRow } = handMetrics(hand.length, width);
  return (
    <View style={[styles.hand, { width: perRow * (u + GAP) + GAP }]}>
      {hand.map((tile, i) => (
        <Animated.View key={`${deal}${tile}`} entering={FadeInDown.delay(i * 60).duration(220)}>
          <HandTile
            tile={tile}
            u={u}
            fits={playable.includes(tile)}
            dim={yourTurn && !playable.includes(tile)}
            picked={picked === tile}
            onPress={(at) => onTile(tile, at)}
          />
        </Animated.View>
      ))}
    </View>
  );
}

function HandTile({
  tile,
  u,
  fits,
  dim,
  picked,
  onPress,
}: {
  tile: Tile;
  u: number;
  fits: boolean;
  dim: boolean;
  picked: boolean;
  onPress: (at: { x: number; y: number }) => void;
}) {
  const lift = useSharedValue(0);
  useEffect(() => {
    lift.set(withSpring(picked ? -18 : fits ? -8 : 0, { damping: 14, stiffness: 220 }));
  }, [picked, fits, lift]);
  const raise = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }] }));
  const { p, q } = handFace(tile);
  const [a, b] = numbersOf(tile);
  return (
    <Animated.View style={raise}>
      <Pressable
        onPress={(e) => onPress({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY })}
        accessibilityRole="button"
        accessibilityLabel={`${a} ${b}${fits ? ', can be played' : ''}`}
        accessibilityState={{ selected: picked, disabled: dim }}
        style={dim && styles.dim}
      >
        {(fits || picked) && (
          <View
            style={[
              styles.rim,
              {
                width: u + (picked ? 8 : 5),
                height: 2 * u + u * THICKNESS + (picked ? 8 : 5),
                left: picked ? -4 : -2.5,
                top: picked ? -4 : -2.5,
                borderRadius: u * 0.17 + 4,
              },
            ]}
          />
        )}
        <TileFace p={p} q={q} u={u} standing />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hand: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignSelf: 'center',
    gap: GAP,
    paddingTop: 18,
    minHeight: 112,
  },
  rim: { position: 'absolute', backgroundColor: color.volt },
  dim: { opacity: 0.5 },
});
