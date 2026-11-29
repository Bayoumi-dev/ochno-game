import * as Linking from 'expo-linking';

/**
 * A link that opens the app at a table. With a website (`EXPO_PUBLIC_INVITE_URL`, e.g.
 * https://ochno.app/join) it's a normal web link that Android App Links hand to the app.
 * Until then it uses the app's own link scheme, which works where apps make it tappable.
 */
export function inviteLink(code: string): string {
  const base = process.env.EXPO_PUBLIC_INVITE_URL;
  return base ? `${base.replace(/\/$/, '')}/${code}` : Linking.createURL(`join/${code}`);
}

export function inviteMessage(code: string): string {
  return `Join my Ochno table: ${inviteLink(code)}\nOr open Ochno, tap Play online and enter ${code}.`;
}
