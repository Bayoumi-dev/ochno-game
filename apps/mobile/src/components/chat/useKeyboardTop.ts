import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/** Where the top of the keyboard is on screen, or null while it's closed. */
export function useKeyboardTop(): number | null {
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setTop(e.endCoordinates.screenY));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTop(null));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return top;
}
