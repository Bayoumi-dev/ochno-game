import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const KEY = 'ochno.settings';

export type FeelSettings = {
  sound: boolean;
  music: boolean;
  haptics: boolean;
  /** Show other players' emotes. */
  emotes: boolean;
};

const DEFAULTS: FeelSettings = { sound: true, music: true, haptics: true, emotes: true };

type SettingsStore = FeelSettings & {
  set: (patch: Partial<FeelSettings>) => void;
};

/** Sound, music, vibration and emote preferences, kept on the device. */
export const useSettings = create<SettingsStore>((set, get) => ({
  ...DEFAULTS,
  set: (patch) => {
    set(patch);
    const { sound, music, haptics, emotes } = get();
    void AsyncStorage.setItem(KEY, JSON.stringify({ sound, music, haptics, emotes })).catch(
      () => undefined,
    );
  },
}));

/** Loads saved preferences; call once at startup. */
export async function loadSettings(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<FeelSettings>;
    const valid = Object.fromEntries(
      Object.entries(saved).filter(([k, v]) => k in DEFAULTS && typeof v === 'boolean'),
    );
    useSettings.setState(valid);
  } catch {
    // Keep the defaults.
  }
}
