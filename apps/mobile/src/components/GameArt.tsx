import type { GameId } from '@ochno/protocol';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { TileFace } from '@/components/dominoes/TileFace';
import { Board } from '@/components/ludo/Board';
import { Dice } from '@/components/ludo/Dice';
import { isFight } from '@/game/games';

const FAN = [
  { card: { id: 'a', kind: 'number', suit: 'ember', value: 7 }, rotate: '-12deg', x: 0, y: 8 },
  { card: { id: 'b', kind: 'number', suit: 'tide', value: 3 }, rotate: '0deg', x: 1, y: 0 },
  { card: { id: 'c', kind: 'number', suit: 'moss', value: 8 }, rotate: '12deg', x: 2, y: 8 },
] as const;

/** Each fight's picture, its fighters playing, and its shape. */
const FIGHT_ART = {
  fight: { source: require('../../assets/fight/pose_play.png') as number, ratio: 270 / 448 },
  catfight: { source: require('../../assets/fight/cats_play.png') as number, ratio: 446 / 774 },
};

/** A small picture of each game: cards, domino tiles, a board and a dice, or the fighters. */
export function GameArt({ game, size }: { game: GameId; size: number }) {
  if (isFight(game)) {
    const art = FIGHT_ART[game];
    return (
      <Image
        source={art.source}
        style={{ width: size, height: size * art.ratio }}
        contentFit="contain"
        accessible={false}
      />
    );
  }
  if (game === 'ludo') {
    const board = size * 0.82;
    return (
      <View style={{ width: size, height: size * 0.82 }} pointerEvents="none">
        <View style={[styles.abs, { right: 0, top: 0, transform: [{ rotate: '8deg' }] }]}>
          <Board size={board} you="red" inPlay={['red', 'green', 'yellow', 'blue']} />
        </View>
        <View
          style={[styles.abs, { left: 0, top: size * 0.06, transform: [{ rotate: '-14deg' }] }]}
        >
          <Dice size={size * 0.26} value={5} rollKey={0} active={false} muted={false} />
        </View>
      </View>
    );
  }
  if (game === 'dominoes') {
    const u = size * 0.34;
    return (
      <View style={{ width: size, height: u * 2.5 }} pointerEvents="none">
        <View
          style={[
            styles.abs,
            { left: size * 0.1, top: u * 0.25, transform: [{ rotate: '-15deg' }] },
          ]}
        >
          <TileFace p={6} q={5} u={u} standing />
        </View>
        <View
          style={[
            styles.abs,
            { right: size * 0.12, top: u * 0.1, transform: [{ rotate: '11deg' }] },
          ]}
        >
          <TileFace p={3} q={2} u={u} standing />
        </View>
      </View>
    );
  }
  const w = size * 0.4;
  return (
    <View style={{ width: size, height: w * 1.55 }} pointerEvents="none">
      {FAN.map(({ card, rotate, x, y }) => (
        <View
          key={card.id}
          style={[styles.abs, { left: x * w * 0.75, top: y, transform: [{ rotate }] }]}
        >
          <Card card={card} width={w} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ abs: { position: 'absolute' } });
