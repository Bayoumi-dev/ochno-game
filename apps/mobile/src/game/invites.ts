import type { GameId } from '@ochno/protocol';
import { router } from 'expo-router';

import { loadDisplayName } from '@/net/identity';

import { useOnline } from './online';
import { OnlineSession } from './onlineSession';
import { usePresence } from './presence';

/** Resolves with the table code once the server has welcomed us. */
function codeOf(session: OnlineSession): Promise<string> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let stop: (() => void) | null = null;
    const finish = (run: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      run();
      // `watch` calls back right away, before it has returned `stop`.
      queueMicrotask(() => stop?.());
    };
    const timeout = setTimeout(
      () => finish(() => reject(new Error('The table did not open. Try again.'))),
      10_000,
    );
    stop = session.watch((snapshot) => {
      if (snapshot.code) finish(() => resolve(snapshot.code));
      else if (snapshot.closed) finish(() => reject(new Error('The table closed.')));
    });
    if (settled) stop();
  });
}

/**
 * Invites a player to your table. With no table yet, opens a private one of `players`
 * seats first and takes you to its lobby, where you see the answer.
 */
export async function invitePlayer(to: string, players: number, game: GameId): Promise<void> {
  let session = useOnline.getState().session;
  const lobby = session?.current.lobby;
  const reuse =
    session && lobby?.mode === 'private' && lobby.status === 'lobby' && lobby.game === game;
  if (!reuse) {
    session = await OnlineSession.create(game, await loadDisplayName(), players);
    useOnline.getState().set(session);
    router.push('/lobby');
  }
  const code = await codeOf(session!);
  const size = session!.current.lobby?.maxPlayers ?? players;
  usePresence.getState().sendInvite(to, code, size, game);
}

/** Accepts the invite on screen: joins that table and opens its lobby. */
export async function acceptInvite(): Promise<void> {
  const invite = usePresence.getState().invite;
  if (!invite) return;
  usePresence.getState().reply(true);
  const session = await OnlineSession.join(invite.code, await loadDisplayName());
  useOnline.getState().set(session);
  router.push('/lobby');
}
