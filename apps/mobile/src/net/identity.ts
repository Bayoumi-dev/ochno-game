import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { API, AVATAR_COUNT, DEV_TOKEN_PREFIX, DevToken } from '@ochno/protocol';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { getServerUrl } from './serverUrl';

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
      // Google sign-in comes back to the app with a one-time code (PKCE).
      flowType: 'pkce',
    },
  });
  return supabase;
}

/**
 * The bearer token the game server checks when you join a table or load your profile.
 * With Supabase: an anonymous account is created on first use and kept on the device.
 * Without Supabase (development only): "dev:<uuid>" kept on the device.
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
  // Older builds saved ids that aren't UUIDs; those get a fresh identity.
  if (saved && DevToken.safeParse(saved).success) return saved;
  const token = `${DEV_TOKEN_PREFIX}${uuidV4()}`;
  await AsyncStorage.setItem(DEV_TOKEN_KEY, token);
  return token;
}

export type AccountInfo =
  /** Development identity on this device only. */
  | { kind: 'device' }
  /** Supabase anonymous account: lives on this device until linked. */
  | { kind: 'guest' }
  | { kind: 'google'; email: string | null }
  /** Saved with an email address (confirmed with a code). */
  | { kind: 'email'; email: string };

export async function accountInfo(): Promise<AccountInfo> {
  if (!supabaseConfigured()) return { kind: 'device' };
  const { data } = await getSupabase().auth.getUser();
  const user = data.user;
  const google = user?.identities?.find((i) => i.provider === 'google');
  if (google) return { kind: 'google', email: user?.email ?? null };
  if (user?.email && !user.is_anonymous) return { kind: 'email', email: user.email };
  return { kind: 'guest' };
}

/**
 * Saving a guest account with an email, step 1: Supabase emails a confirmation link (and a
 * 6-digit code, if the email template includes one). The link lands on the game server's
 * "email confirmed" page and works from any device. Fails if the address already belongs to
 * an Ochno account (sign in with it instead).
 */
export async function sendEmailLinkCode(email: string): Promise<void> {
  const { error } = await getSupabase().auth.updateUser(
    { email: email.trim() },
    { emailRedirectTo: `${getServerUrl()}${API.emailConfirmedPage}` },
  );
  if (error) throw new Error(friendlyAuthError(error.message));
}

/** After the link was opened (anywhere): true once the email is confirmed on the account. */
export async function emailLinkConfirmed(): Promise<boolean> {
  const client = getSupabase();
  // A fresh token carries the confirmed email; the stored one predates it.
  await client.auth.refreshSession().catch(() => undefined);
  const { data } = await client.auth.getUser();
  return Boolean(data.user?.email && !data.user.new_email);
}

/** Step 2 when the email shows a code: the guest account keeps its stats and becomes permanent. */
export async function confirmEmailLink(email: string, code: string): Promise<void> {
  const { error } = await getSupabase().auth.verifyOtp({
    email: email.trim(),
    token: code.trim(),
    type: 'email_change',
  });
  if (error) throw new Error(friendlyAuthError(error.message));
}

/** On a new phone: emails a code to sign in to the account saved with this address. */
export async function sendEmailSignInCode(email: string): Promise<void> {
  const { error } = await getSupabase().auth.signInWithOtp({
    email: email.trim(),
    // Tapping the link on this phone opens the app, which finishes signing in.
    options: { shouldCreateUser: false, emailRedirectTo: Linking.createURL('auth/callback') },
  });
  if (error) throw new Error(friendlyAuthError(error.message));
}

/** The sign-in link opened the app (auth/callback?code=...): finish signing in. */
export async function finishEmailSignIn(code: string): Promise<void> {
  const { error } = await getSupabase().auth.exchangeCodeForSession(code);
  if (error) throw new Error(friendlyAuthError(error.message));
}

/** Switches this phone to that account. Progress made here as a guest stays behind. */
export async function confirmEmailSignIn(email: string, code: string): Promise<void> {
  const { error } = await getSupabase().auth.verifyOtp({
    email: email.trim(),
    token: code.trim(),
    type: 'email',
  });
  if (error) throw new Error(friendlyAuthError(error.message));
}

function friendlyAuthError(message: string): string {
  if (/already been registered|already registered|email_exists/i.test(message)) {
    return 'That email already has an Ochno account. Sign in with it instead.';
  }
  if (/expired|invalid/i.test(message) && /otp|token|code/i.test(message)) {
    return "That code didn't work. Check it, or send a new one.";
  }
  if (/rate limit|too many/i.test(message)) return 'Too many tries. Wait a minute and try again.';
  if (/signups not allowed|user not found/i.test(message)) {
    return 'No Ochno account uses that email yet.';
  }
  return message;
}

export type GoogleResult =
  | 'linked'
  | 'signedIn'
  | 'cancelled'
  /** That Google account already has an Ochno account; `signInWithGoogle` switches to it. */
  | 'alreadyUsed';

/**
 * Adds Google to this (anonymous) account, so progress survives a new phone.
 * Opens Google in the browser; Supabase sends the browser back to the app.
 */
export async function linkGoogle(): Promise<GoogleResult> {
  const client = getSupabase();
  const redirectTo = Linking.createURL('auth/callback');
  const { data, error } = await client.auth.linkIdentity({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) throw new Error(error?.message ?? 'Could not start Google sign-in');
  const result = await finishInBrowser(data.url, redirectTo);
  if (result === 'alreadyUsed' || result === 'cancelled') return result;
  return 'linked';
}

/** Switches this phone to the Ochno account that uses this Google account. */
export async function signInWithGoogle(): Promise<GoogleResult> {
  const client = getSupabase();
  const redirectTo = Linking.createURL('auth/callback');
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) throw new Error(error?.message ?? 'Could not start Google sign-in');
  const result = await finishInBrowser(data.url, redirectTo);
  return result === 'done' ? 'signedIn' : result;
}

async function finishInBrowser(
  url: string,
  redirectTo: string,
): Promise<'done' | 'cancelled' | 'alreadyUsed'> {
  const result = await WebBrowser.openAuthSessionAsync(url, redirectTo);
  if (result.type !== 'success') return 'cancelled';
  const params = new URL(result.url).searchParams;
  const error = params.get('error_code') ?? params.get('error');
  if (error === 'identity_already_exists') return 'alreadyUsed';
  if (error) throw new Error(params.get('error_description') ?? error);
  const code = params.get('code');
  if (!code) throw new Error('Google sign-in did not finish');
  const { error: exchangeError } = await getSupabase().auth.exchangeCodeForSession(code);
  if (exchangeError) throw new Error(exchangeError.message);
  return 'done';
}

/** Forgets who you are on this phone (after deleting the account). */
export async function resetIdentity(): Promise<void> {
  if (supabaseConfigured()) {
    await getSupabase()
      .auth.signOut({ scope: 'local' })
      .catch(() => undefined);
  }
  await AsyncStorage.multiRemove([DEV_TOKEN_KEY, NAME_KEY, AVATAR_KEY, PHOTO_KEY]);
}

/**
 * Your name at tables and in the online list. New players get "Guest" and a random number,
 * which they can change on their profile.
 */
export async function loadDisplayName(): Promise<string> {
  const saved = (await AsyncStorage.getItem(NAME_KEY))?.trim();
  if (saved) return saved;
  const guest = `Guest${1000 + Math.floor(Math.random() * 9000)}`;
  await AsyncStorage.setItem(NAME_KEY, guest);
  return guest;
}

const AVATAR_KEY = 'ochno.avatar';

/** Your profile picture (an index into the app's pictures). New players get one at random. */
export async function loadAvatar(): Promise<number> {
  const raw = await AsyncStorage.getItem(AVATAR_KEY);
  const saved = raw === null ? NaN : Number(raw);
  if (Number.isInteger(saved) && saved >= 0 && saved < AVATAR_COUNT) return saved;
  const picked = Math.floor(Math.random() * AVATAR_COUNT);
  await AsyncStorage.setItem(AVATAR_KEY, String(picked));
  return picked;
}

export async function saveAvatar(avatar: number): Promise<void> {
  await AsyncStorage.setItem(AVATAR_KEY, String(avatar));
}

const PHOTO_KEY = 'ochno.photoUrl';

/** Your own photo's URL (uploaded from the profile), or null when you use a picture. */
export async function loadPhotoUrl(): Promise<string | null> {
  return AsyncStorage.getItem(PHOTO_KEY);
}

export async function savePhotoUrl(url: string | null): Promise<void> {
  if (url) await AsyncStorage.setItem(PHOTO_KEY, url);
  else await AsyncStorage.removeItem(PHOTO_KEY);
}

/** True for the automatic "Guest1234" names. */
export function isGuestName(name: string): boolean {
  return /^Guest\d{4}$/.test(name);
}

export async function saveDisplayName(name: string): Promise<void> {
  await AsyncStorage.setItem(NAME_KEY, name.trim());
}

/** A random version 4 UUID (development identities only; not for anything secret). */
function uuidV4(): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((Math.floor(Math.random() * 4) + 8) as number).toString(16);
  const h = hex.join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
