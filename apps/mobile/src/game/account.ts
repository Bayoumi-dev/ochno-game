import type { MeResponse } from '@ochno/protocol';
import { create } from 'zustand';

import { api, ApiError } from '@/net/api';

type AccountStore = {
  me: MeResponse | null;
  loading: boolean;
  error: string | null;
  /** Players you blocked; their reactions are hidden and the server keeps you apart. */
  blockedIds: ReadonlySet<string>;
  refresh: () => Promise<void>;
  block: (id: string, name: string) => Promise<void>;
  unblock: (id: string) => Promise<void>;
  /** Forget everything (after deleting the account). */
  clear: () => void;
};

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong.');

/** Your profile, stats, history and blocks, from the game server. */
export const useAccount = create<AccountStore>((set, get) => ({
  me: null,
  loading: false,
  error: null,
  blockedIds: new Set(),

  refresh: async () => {
    set({ loading: true, error: null });
    try {
      const me = await api.me();
      set({ me, blockedIds: new Set(me.blocked.map((b) => b.id)), loading: false });
    } catch (e) {
      set({ loading: false, error: message(e) });
    }
  },

  block: async (id, name) => {
    await api.block({ playerId: id, name });
    set({ blockedIds: new Set([...get().blockedIds, id]) });
    void get().refresh();
  },

  unblock: async (id) => {
    await api.unblock(id);
    const next = new Set(get().blockedIds);
    next.delete(id);
    set({ blockedIds: next });
    void get().refresh();
  },

  clear: () => set({ me: null, error: null, blockedIds: new Set() }),
}));
