import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** More than any gesture bar or button row: the keyboard. */
const KEYBOARD = 100;

/**
 * The safe area, as it is without the keyboard. Android counts the open keyboard as part of
 * the bottom edge, which would squash the game behind the chat.
 */
export function useSteadyInsets() {
  const insets = useSafeAreaInsets();
  const [bottom, setBottom] = useState(insets.bottom < KEYBOARD ? insets.bottom : 0);
  if (insets.bottom < KEYBOARD && insets.bottom !== bottom) setBottom(insets.bottom);
  return { ...insets, bottom };
}
