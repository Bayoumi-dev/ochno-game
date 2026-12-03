import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Logo } from '@/components/Logo';
import { Wordmark } from '@/components/Wordmark';
import { color } from '@/design/tokens';

/** How long the opening screen stays before the app shows (ms). */
const SHOW_MS = 1600;

/**
 * Shown once when the app opens: the logo (as on the splash screen) with the name under it.
 * It's the only place the name is written; the menus show just the logo. Counts down once
 * `started` (the native splash is gone).
 */
export function OpeningScreen({ started }: { started: boolean }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (!started) return;
    const t = setTimeout(() => setVisible(false), SHOW_MS);
    return () => clearTimeout(t);
  }, [started]);
  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => setVisible(false)}
    >
      <View style={styles.screen}>
        <Logo size={150} />
        <Animated.View entering={ZoomIn.delay(150).springify().damping(14)}>
          <Wordmark size={40} text="games club" />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: color.ink,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
});
