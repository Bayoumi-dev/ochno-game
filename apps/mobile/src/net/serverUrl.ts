import Constants from 'expo-constants';

const DEFAULT_PORT = 2567;

/**
 * Where the game server lives.
 * Set EXPO_PUBLIC_SERVER_URL for staging/production. In development we reuse the
 * address of the machine running Metro, so the same URL works on emulators and phones.
 */
export function getServerUrl(): string {
  const configured = process.env.EXPO_PUBLIC_SERVER_URL;
  if (configured) return configured.replace(/\/$/, '');

  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:${DEFAULT_PORT}`;
}
