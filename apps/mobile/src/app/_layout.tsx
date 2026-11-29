import { ArchivoBlack_400Regular } from '@expo-google-fonts/archivo-black';
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { InviteSheet } from '@/components/InviteSheet';
import { color } from '@/design/tokens';
import { withMonitoring } from '@/monitoring';
import { loadSettings } from '@/feel/settings';
import { initSound } from '@/feel/sound';
import { usePresence } from '@/game/presence';

void SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const [loaded, error] = useFonts({
    ArchivoBlack_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
  });
  const ready = loaded || error !== null;

  useEffect(() => {
    void loadSettings();
    void initSound();
    usePresence.getState().start();
  }, []);

  // At a table (or its lobby) you're "playing": others see you as busy and can't invite you.
  const pathname = usePathname();
  const atTable = pathname.startsWith('/game') || pathname.startsWith('/lobby');
  useEffect(() => {
    usePresence.getState().setStatus(atTable ? 'playing' : 'menu');
  }, [atTable]);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.ink } }} />
      <InviteSheet hidden={atTable} />
    </>
  );
}

export default withMonitoring(RootLayout);
