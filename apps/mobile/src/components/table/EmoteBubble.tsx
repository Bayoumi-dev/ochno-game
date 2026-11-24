import { StyleSheet, Text } from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';

import { color, font, radius, space } from '@/design/tokens';

type Props = {
  text: string;
  /** Who sent it, for screen readers. */
  name: string;
  /** Where it sits: under an opponent's chip, or floating above your hand. */
  placement?: 'below' | 'center';
};

/** A reaction bubble. The parent unmounts it when it should go away. */
export function EmoteBubble({ text, name, placement = 'below' }: Props) {
  return (
    <Animated.View
      entering={ZoomIn.springify().damping(14)}
      exiting={FadeOut.duration(200)}
      pointerEvents="none"
      style={[styles.bubble, placement === 'below' ? styles.below : styles.center]}
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${name}: ${text}`}
    >
      <Text style={styles.text} numberOfLines={1}>
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: color.cream,
    zIndex: 10,
    elevation: 6,
  },
  below: { top: '100%', marginTop: 6 },
  center: { top: -44 },
  text: { color: color.ink, fontFamily: font.uiBold, fontSize: 15 },
});
