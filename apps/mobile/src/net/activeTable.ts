import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'ochno.activeTable';
/** Older than this, the table has almost certainly ended; don't offer it. */
const MAX_AGE_MS = 2 * 60 * 60 * 1000;

/** The online table you're at, kept so an app restart can bring you back to your seat. */
export type ActiveTable = {
  code: string;
  /** Colyseus reconnection token: works for the first minute after a drop. */
  reconnectionToken: string;
  savedAt: number;
};

export async function saveActiveTable(table: Omit<ActiveTable, 'savedAt'>): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...table, savedAt: Date.now() }));
  } catch {
    // Rejoining is a convenience; never break the game over it.
  }
}

export async function loadActiveTable(): Promise<ActiveTable | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const table = JSON.parse(raw) as ActiveTable;
    if (typeof table.code !== 'string' || Date.now() - table.savedAt > MAX_AGE_MS) return null;
    return table;
  } catch {
    return null;
  }
}

export async function clearActiveTable(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
