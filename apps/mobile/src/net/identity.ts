import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEV_TOKEN_PREFIX } from '@ochno/protocol';

const DEV_TOKEN_KEY = 'ochno.devToken';
const NAME_KEY = 'ochno.displayName';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

let supabase: SupabaseClient | null = null;

/** Supabase is optional during development; without it the app uses a device-local dev identity. */
export function supabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function getSupabase(): SupabaseClient {
  supabase ??= createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: {
      storage: AsyncStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  return supabase;
}

/**
 * The bearer token the game server checks when you join a table.
 * With Supabase: an anonymous account is created on first use and kept on the device.
 * Without Supabase (development only): a random "dev:<id>" kept on the device.
 */
export async function getAuthToken(): Promise<string> {
  if (supabaseConfigured()) {
    const client = getSupabase();
    const { data } = await client.auth.getSession();
    if (data.session) return data.session.access_token;
    const { data: signedIn, error } = await client.auth.signInAnonymously();
    if (error || !signedIn.session) throw new Error(error?.message ?? 'Could not sign in');
    return signedIn.session.access_token;
  }

  const saved = await AsyncStorage.getItem(DEV_TOKEN_KEY);
  if (saved) return saved;
  const token = `${DEV_TOKEN_PREFIX}${randomId(24)}`;
  await AsyncStorage.setItem(DEV_TOKEN_KEY, token);
  return token;
}

export async function loadDisplayName(): Promise<string> {
  return (await AsyncStorage.getItem(NAME_KEY)) ?? '';
}

export async function saveDisplayName(name: string): Promise<void> {
  await AsyncStorage.setItem(NAME_KEY, name.trim());
}

function randomId(length: number): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < length; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}
