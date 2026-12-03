import type { Emote } from '@ochno/protocol';
import { StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { EMOTE_NAME } from '@/feel/emotes';

import { EmoteFace } from './EmoteFace';

const SIZE = 84;

/**
 * A reaction over a player: the face does the moving. The parent unmounts it when it should
 * go. `over` floats on the middle of the player's picture; `inline` takes its own place.
 */
export function Reaction({
  emote,
  name,
  placement = 'over',
}: {
  emote: Emote;
  /** Who sent it, for screen readers. */
  name: string;
  placement?: 'over' | 'inline';
}) {
  return (
    <Animated.View
      entering={FadeIn.duration(120)}
      exiting={FadeOut.duration(180)}
      pointerEvents="none"
      style={placement === 'over' ? styles.over : styles.inline}
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${name}: ${EMOTE_NAME[emote]}`}
    >
      <EmoteFace emote={emote} size={SIZE} acting />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  over: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: SIZE,
    height: SIZE,
    marginTop: -SIZE / 2 - 8,
    marginLeft: -SIZE / 2,
    zIndex: 10,
    elevation: 6,
  },
  inline: { width: SIZE, height: SIZE },
});
