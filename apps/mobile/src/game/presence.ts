import type { Room } from '@colyseus/sdk';
import {
  PRESENCE_ROOM_NAME,
  PROTOCOL_VERSION,
  PresenceServerMessage,
  type InviteMessage,
  type InviteUpdate,
  type OnlineList,
  type OnlinePlayer,
  type GameId,
  type PresenceStatus,
} from '@ochno/protocol';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { loadAvatar, loadDisplayName } from '@/net/identity';

import { connectSdk } from './onlineSession';

/** After a dropped connection, try again this often. */
const RETRY_MS = 5000;

export type SentStatus = InviteUpdate['status'] | 'sending';

type PresenceStore = {
  /** Connected to the online list. */
  connected: boolean;
  online: OnlinePlayer[];
  /** The invite on screen (the oldest one still open). */
  invite: (InviteMessage & { receivedAt: number }) | null;
  /** What happened to the invites you sent, by player id. */
  sent: Record<string, SentStatus>;
  /** Connects, and keeps reconnecting while the app is open. Safe to call more than once. */
  start: () => void;
  /** At a table (of `game`) or in the menus; also sends a new name or picture to the list. */
  setStatus: (
    status: PresenceStatus,
    extra?: { name?: string; avatar?: number; game?: GameId },
  ) => void;
  sendInvite: (to: string, code: string, players: number, game: GameId) => void;
  /** Answers the invite on screen. */
  reply: (accept: boolean) => void;
  clearSent: () => void;
};

let room: Room | null = null;
let started = false;
let connecting = false;
let retry: ReturnType<typeof setTimeout> | null = null;
let status: PresenceStatus = 'menu';
let playingGame: GameId | undefined;
/** Invites waiting behind the one on screen. */
let queue: (InviteMessage & { receivedAt: number })[] = [];

/** Who's online, and invites to play. */
export const usePresence = create<PresenceStore>((set, get) => {
  const showNext = () => {
    const now = Date.now();
    queue = queue.filter((i) => now - i.receivedAt < i.expiresInMs);
    set({ invite: queue[0] ?? null });
  };

  const connect = async () => {
    if (room || connecting) return;
    connecting = true;
    try {
      const sdk = await connectSdk();
      const joined = await sdk.joinOrCreate(PRESENCE_ROOM_NAME, {
        protocolVersion: PROTOCOL_VERSION,
        displayName: await loadDisplayName(),
        avatar: await loadAvatar(),
      });
      room = joined;
      set({ connected: true });
      joined.onMessage(PresenceServerMessage.online, (m: OnlineList) => set({ online: m.players }));
      joined.onMessage(PresenceServerMessage.invite, (m: InviteMessage) => {
        queue = [...queue.filter((i) => i.from.id !== m.from.id), { ...m, receivedAt: Date.now() }];
        showNext();
      });
      joined.onMessage(PresenceServerMessage.inviteGone, (m: { inviteId: string }) => {
        queue = queue.filter((i) => i.inviteId !== m.inviteId);
        showNext();
      });
      joined.onMessage(PresenceServerMessage.inviteUpdate, (m: InviteUpdate) =>
        set({ sent: { ...get().sent, [m.to]: m.status } }),
      );
      joined.onLeave(() => {
        room = null;
        queue = [];
        set({ connected: false, online: [], invite: null });
        scheduleRetry();
      });
      if (status !== 'menu') joined.send('status', { status, game: playingGame });
    } catch {
      scheduleRetry();
    } finally {
      connecting = false;
    }
  };

  const scheduleRetry = () => {
    if (retry || !started || AppState.currentState !== 'active') return;
    retry = setTimeout(() => {
      retry = null;
      void connect();
    }, RETRY_MS);
  };

  return {
    connected: false,
    online: [],
    invite: null,
    sent: {},

    start: () => {
      if (started) return;
      started = true;
      void connect();
      // In the background nobody can answer an invite: go offline, come back on return.
      AppState.addEventListener('change', (state) => {
        if (state === 'active') void connect();
        else {
          void room?.leave();
          room = null;
        }
      });
    },

    setStatus: (next, extra) => {
      const { game, ...profile } = extra ?? {};
      const nextGame = next === 'playing' ? (game ?? playingGame) : undefined;
      const profileChanged = profile.name !== undefined || profile.avatar !== undefined;
      if (next === status && nextGame === playingGame && !profileChanged) return;
      status = next;
      playingGame = nextGame;
      room?.send('status', { status: next, game: nextGame, ...profile });
    },

    sendInvite: (to, code, players, game) => {
      set({ sent: { ...get().sent, [to]: 'sending' } });
      if (!room) {
        set({ sent: { ...get().sent, [to]: 'unavailable' } });
        return;
      }
      room.send('invite', { to, code, players, game });
    },

    reply: (accept) => {
      const invite = get().invite;
      if (!invite) return;
      room?.send('reply', { inviteId: invite.inviteId, accept });
      queue = queue.filter((i) => i.inviteId !== invite.inviteId);
      showNext();
    },

    clearSent: () => set({ sent: {} }),
  };
});
