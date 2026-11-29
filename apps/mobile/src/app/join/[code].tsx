import { isRoomCode, normalizeRoomCode } from '@ochno/protocol';
import { Redirect, useLocalSearchParams } from 'expo-router';

/** An invite link (ochno://join/ABC234, or the website's /join/ABC234): Play online with the code filled in. */
export default function JoinFromLink() {
  const { code = '' } = useLocalSearchParams<{ code?: string }>();
  const clean = normalizeRoomCode(code);
  if (!isRoomCode(clean)) return <Redirect href="/play" />;
  return <Redirect href={{ pathname: '/play', params: { code: clean, invited: '1' } }} />;
}
