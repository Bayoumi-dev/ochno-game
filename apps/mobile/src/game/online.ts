import { create } from 'zustand';

import { OnlineSession, type SessionSnapshot } from './onlineSession';

type OnlineStore = {
  session: OnlineSession | null;
  snapshot: SessionSnapshot | null;
  set: (session: OnlineSession) => void;
  leave: () => void;
};

/** The table you're connected to, shared by the lobby and game screens. */
export const useOnline = create<OnlineStore>((set, get) => {
  let unwatch: (() => void) | null = null;
  return {
    session: null,
    snapshot: null,
    set: (session) => {
      get().leave();
      unwatch = session.watch((snapshot) => set({ snapshot }));
      set({ session });
    },
    leave: () => {
      unwatch?.();
      unwatch = null;
      get().session?.leave();
      set({ session: null, snapshot: null });
    },
  };
});
