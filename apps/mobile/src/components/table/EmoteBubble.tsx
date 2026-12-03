import { StyleSheet, Text } from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';

import { color, font, radius, space } from '@/design/tokens';

type Props = {
  text: string;
  /** Who sent it, for screen readers. */
  name: string;
  /** Where it sits: under an opponent's seat, above your avatar, or over the avatar. */
  placement?: 'below' | 'center' | 'over';
  /** An emoji reaction: drawn big, with no bubble around it. */
  big?: boolean;
};

/**
 * A reaction or chat line over a player. Emoji reactions are big and float over the
 * picture; chat lines sit in a cream bubble. The parent unmounts it when it should go.
 */
export function EmoteBubble({ text, name, placement = 'below', big = false }: Props) {
  return (
    // A box wider than the seat, so the bubble isn't squeezed by it.
    <Animated.View
      entering={ZoomIn.springify().damping(big ? 9 : 14)}
      exiting={FadeOut.duration(200)}
      pointerEvents="none"
      style={[styles.box, styles[placement]]}
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${name}: ${text}`}
    >
      <Text
        maxFontSizeMultiplier={1.3}
        style={big ? styles.emoji : [styles.bubble, styles.text]}
        numberOfLines={big ? 1 : 2}
      >
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: {
    position: 'absolute',
    left: -80,
    right: -80,
    alignItems: 'center',
    zIndex: 10,
    elevation: 6,
  },
  bubble: {
    maxWidth: 180,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.lg,
    backgroundColor: color.cream,
    overflow: 'hidden',
  },
  below: { top: '100%', marginTop: 6 },
  center: { top: -44 },
  over: { top: -18 },
  text: { color: color.ink, fontFamily: font.uiBold, fontSize: 14, textAlign: 'center' },
  emoji: {
    fontSize: 44,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 2 },
  },
});
