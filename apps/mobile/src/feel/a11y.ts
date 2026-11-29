import { AccessibilityInfo } from 'react-native';

/** Spoken by TalkBack when it's on; does nothing otherwise. */
export function announce(text: string) {
  if (text.trim()) AccessibilityInfo.announceForAccessibility(text);
}

/** Seconds left in your turn at which TalkBack reads the time out. */
export const SPOKEN_CLOCK_SECONDS = [10, 5];
