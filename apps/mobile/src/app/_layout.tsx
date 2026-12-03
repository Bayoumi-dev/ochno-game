import { ArchivoBlack_400Regular } from '@expo-google-fonts/archivo-black';
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

import { InviteSheet } from '@/components/InviteSheet';
import { OpeningScreen } from '@/components/OpeningScreen';
import { color } from '@/design/tokens';
import { withMonitoring } from '@/monitoring';
import { loadSettings } from '@/feel/settings';
import { initSound } from '@/feel/sound';
import { useOnline } from '@/game/online';
import { usePresence } from '@/game/presence';

void SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const [loaded, error] = useFonts({
    ArchivoBlack_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
  });
  const ready = loaded || error !== null;
  // The opening screen counts down only once the native splash is gone.
  const [splashGone, setSplashGone] = useState(false);

  useEffect(() => {
    void loadSettings();
    void initSound();
    usePresence.getState().start();
  }, []);

  // At a table (or its lobby) you're "playing": others see you as busy and can't invite you.
  const pathname = usePathname();
  const atTable =
    pathname.startsWith('/game') ||
    pathname.startsWith('/dominoes') ||
    pathname.startsWith('/ludo') ||
    pathname.startsWith('/fight') ||
    pathname.startsWith('/catfight') ||
    pathname.startsWith('/lobby');
  const tableGame = useOnline((s) => s.snapshot?.lobby?.game);
  const game = pathname.startsWith('/fight')
    ? 'fight'
    : pathname.startsWith('/catfight')
      ? 'catfight'
      : pathname.startsWith('/dominoes')
        ? 'dominoes'
        : pathname.startsWith('/ludo')
          ? 'ludo'
          : pathname.startsWith('/game')
            ? 'ochno'
            : tableGame;
  useEffect(() => {
    usePresence.getState().setStatus(atTable ? 'playing' : 'menu', atTable ? { game } : undefined);
  }, [atTable, game]);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().finally(() => setSplashGone(true));
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ink } }} />
      <InviteSheet hidden={atTable} />
      <OpeningScreen started={splashGone} />
    </>
  );
}

export default withMonitoring(RootLayout);
