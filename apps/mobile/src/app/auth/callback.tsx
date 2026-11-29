import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { color } from '@/design/tokens';
import { useAccount } from '@/game/account';
import { finishEmailSignIn } from '@/net/identity';

/**
 * Sign-in links come back here. Google sign-in already finished in the browser session; an
 * email sign-in link carries a one-time code to exchange for a session on this phone.
 */
export default function AuthCallback() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const [done, setDone] = useState(!code);

  useEffect(() => {
    if (!code) return;
    void finishEmailSignIn(code)
      .catch(() => undefined)
      .then(() => useAccount.getState().refresh())
      .finally(() => setDone(true));
  }, [code]);

  if (done) return <Redirect href={code ? '/profile' : '/settings'} />;
  return (
    <View style={{ flex: 1, backgroundColor: color.ink, justifyContent: 'center' }}>
      <ActivityIndicator color={color.text} />
    </View>
  );
}
