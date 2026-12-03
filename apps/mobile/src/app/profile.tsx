import type { HistoryEntry } from '@ochno/protocol';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, AVATARS } from '@/components/Avatar';
import { BackLink, Button, SectionLabel } from '@/components/ui';
import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';
import { useAccount } from '@/game/account';
import { pickPhoto } from '@/game/photo';
import { usePresence } from '@/game/presence';
import { api, ApiError } from '@/net/api';
import {
  accountInfo,
  confirmEmailLink,
  confirmEmailSignIn,
  emailLinkConfirmed,
  linkGoogle,
  loadAvatar,
  loadDisplayName,
  loadPhotoUrl,
  saveAvatar,
  savePhotoUrl,
  saveDisplayName,
  sendEmailLinkCode,
  sendEmailSignInCode,
  supabaseConfigured,
  type AccountInfo,
} from '@/net/identity';

/** Your name, whether your account is saved, your stats and your last matches online. */
export default function Profile() {
  const { me, loading, error, refresh } = useAccount();
  const [name, setName] = useState('');
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [avatar, setAvatar] = useState<number | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const reload = useCallback(() => {
    void loadDisplayName().then(setName);
    void accountInfo().then(setAccount);
    void (async () => {
      const local = await loadAvatar();
      setAvatar(local);
      setPhoto(await loadPhotoUrl());
      await refresh();
      // The server is the source of truth once it knows a picture (e.g. after signing in on a
      // new phone); before that, it learns the one this phone picked.
      const me = useAccount.getState().me;
      if (!me) return;
      // Your photo lives on the server: follow it (it may have changed on another phone).
      if (me.photoUrl !== (await loadPhotoUrl())) {
        await savePhotoUrl(me.photoUrl);
        setPhoto(me.photoUrl);
      }
      if (me.avatar !== null && me.avatar !== local) {
        await saveAvatar(me.avatar);
        setAvatar(me.avatar);
      } else if (me.avatar === null) {
        void api.rename({ avatar: local }).catch(() => undefined);
      }
    })();
  }, [refresh]);

  useFocusEffect(reload);

  const choose = (next: number) => {
    setPicking(false);
    setAvatar(next);
    void saveAvatar(next);
    // A drawn picture replaces your photo.
    if (photo) {
      setPhoto(null);
      void savePhotoUrl(null);
      void api.deletePhoto().catch(() => undefined);
    }
    usePresence.getState().setStatus('menu', { avatar: next });
    void api
      .rename({ avatar: next })
      .then(() => refresh())
      .catch(() => undefined);
  };

  const takePhoto = async (source: 'camera' | 'gallery') => {
    setPhotoError(null);
    try {
      const image = await pickPhoto(source);
      if (!image) return;
      setUploading(true);
      const { photoUrl } = await api.uploadPhoto(image);
      await savePhotoUrl(photoUrl);
      setPhoto(photoUrl);
      setPicking(false);
      // Tells the online list to look your picture up again.
      if (avatar !== null) usePresence.getState().setStatus('menu', { avatar });
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Could not use that photo.');
    } finally {
      setUploading(false);
    }
  };

  const stats = me?.stats;
  const winRate =
    stats && stats.matchesPlayed > 0
      ? `${Math.round((stats.matchesWon / stats.matchesPlayed) * 100)}%`
      : '–';

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <BackLink onPress={() => router.back()} />

          <View style={styles.header}>
            <Pressable
              onPress={() => setPicking((p) => !p)}
              accessibilityRole="button"
              accessibilityLabel="Change your picture"
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Avatar
                id={me?.id ?? name}
                name={name || '?'}
                avatar={avatar}
                photoUrl={photo}
                size={88}
              />
              {uploading && (
                <View style={styles.uploading}>
                  <ActivityIndicator color={color.white} />
                </View>
              )}
              <View style={styles.editBadge}>
                <Text style={styles.editBadgeText}>✎</Text>
              </View>
            </Pressable>
            {picking && (
              <View style={styles.pickerBox}>
                <View style={styles.photoRow}>
                  <Pressable
                    onPress={() => void takePhoto('camera')}
                    disabled={uploading}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.photoButton,
                      styles.photoPrimary,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.photoText, styles.photoTextPrimary]}>📷 Take photo</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void takePhoto('gallery')}
                    disabled={uploading}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.photoButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.photoText}>🖼 From gallery</Text>
                  </Pressable>
                </View>
                {photoError && <Text style={styles.errorText}>{photoError}</Text>}
                <Text style={styles.pickLabel}>OR PICK ONE</Text>
                <AvatarPicker selected={photo ? null : avatar} onChoose={choose} />
                <Text style={styles.muted}>Everyone at your table sees your picture.</Text>
              </View>
            )}
            <NameEditor name={name} onSaved={setName} />
            <AccountBadge account={account} />
          </View>

          {loading && !me ? (
            <ActivityIndicator color={color.text} style={styles.loader} />
          ) : error && !me ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{`Can't load your stats. ${error}`}</Text>
              <Button label="Try again" variant="secondary" onPress={() => void refresh()} />
            </View>
          ) : (
            <View style={styles.grid}>
              <Stat label="Matches" value={stats?.matchesPlayed ?? 0} />
              <Stat label="Wins" value={stats?.matchesWon ?? 0} accent />
              <Stat label="Win rate" value={winRate} />
              <Stat label="Rounds won" value={stats?.roundsWon ?? 0} />
              <Stat label="Points" value={stats?.points ?? 0} />
              <Stat label="Catches" value={stats?.catches ?? 0} />
            </View>
          )}

          {account?.kind === 'guest' && <SaveAccount onDone={reload} />}

          <SectionLabel>LAST MATCHES</SectionLabel>
          {me && me.history.length === 0 ? (
            <Text style={styles.muted}>
              No matches yet. Finish one online and it shows up here. Games against bots
              {" don't count."}
            </Text>
          ) : (
            <View style={styles.history}>
              {me?.history.map((m) => (
                <MatchRow key={m.matchId} match={m} you={me.id} />
              ))}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** The eight pictures to choose from. */
function AvatarPicker({
  selected,
  onChoose,
}: {
  selected: number | null;
  onChoose: (avatar: number) => void;
}) {
  return (
    <View style={styles.picker} accessibilityRole="radiogroup">
      {AVATARS.map((a, i) => (
        <Pressable
          key={a.name}
          onPress={() => onChoose(i)}
          accessibilityRole="radio"
          accessibilityLabel={`Picture: ${a.name}`}
          accessibilityState={{ checked: selected === i }}
          style={[styles.pick, selected === i && styles.pickSelected]}
        >
          <Avatar id={a.name} name={a.name} avatar={i} size={60} />
        </Pressable>
      ))}
    </View>
  );
}

/** Your name, with Edit to change it here, at tables and in the online list. */
function NameEditor({ name, onSaved }: { name: string; onSaved: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const clean = draft.trim();

  async function save() {
    setSaving(true);
    setNote(null);
    try {
      await saveDisplayName(clean);
      onSaved(clean);
      usePresence.getState().setStatus('menu', { name: clean });
      await api.rename({ displayName: clean });
      setEditing(false);
    } catch (e) {
      // Kept on this phone and used at your next table anyway.
      setEditing(false);
      setNote(e instanceof ApiError ? e.message : 'Saved on this phone.');
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <View style={styles.nameRow}>
        <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {name}
        </Text>
        <Pressable
          onPress={() => {
            setDraft(name);
            setEditing(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Change your name"
          style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
        >
          <Text style={styles.editText}>✎ Edit</Text>
        </Pressable>
        {note && <Text style={styles.muted}>{note}</Text>}
      </View>
    );
  }
  return (
    <View style={styles.editRow}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        maxLength={20}
        autoFocus
        autoCapitalize="words"
        placeholder="Your name"
        placeholderTextColor={color.textMuted}
        style={[styles.input, styles.flex]}
        accessibilityLabel="Your name"
        onSubmitEditing={() => clean && void save()}
      />
      <Button
        label="Save"
        onPress={() => void save()}
        disabled={!clean}
        busy={saving}
        style={styles.save}
      />
    </View>
  );
}

function AccountBadge({ account }: { account: AccountInfo | null }) {
  if (!account) return null;
  const text =
    account.kind === 'guest'
      ? 'Guest · saved on this phone only'
      : account.kind === 'email'
        ? `Saved with ${account.email}`
        : account.kind === 'google'
          ? `Saved with Google${account.email ? ` (${account.email})` : ''}`
          : 'Development account on this phone';
  return (
    <Text style={[styles.badge, account.kind === 'guest' && { color: color.volt }]}>{text}</Text>
  );
}

type Step =
  | { kind: 'choose' }
  | { kind: 'email'; mode: 'link' | 'signIn' }
  | { kind: 'code'; mode: 'link' | 'signIn'; email: string };

/** For guests: link Google or an email so the account (and its stats) survives a new phone. */
function SaveAccount({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!supabaseConfigured()) return null;

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const google = () =>
    run(async () => {
      try {
        const result = await linkGoogle();
        if (result === 'alreadyUsed') {
          setMessage(
            'That Google account already has Games Club progress. Use Settings to switch to it.',
          );
        } else if (result !== 'cancelled') onDone();
      } catch (e) {
        const text = e instanceof Error ? e.message : '';
        throw new Error(
          /provider is not enabled|unsupported provider/i.test(text)
            ? "Google isn't available yet. Use your email instead."
            : text,
        );
      }
    });

  const sendCode = (mode: 'link' | 'signIn') =>
    run(async () => {
      const clean = email.trim();
      await (mode === 'link' ? sendEmailLinkCode(clean) : sendEmailSignInCode(clean));
      setCode('');
      setStep({ kind: 'code', mode, email: clean });
    });

  const confirm = (mode: 'link' | 'signIn', address: string) =>
    run(async () => {
      await (mode === 'link' ? confirmEmailLink(address, code) : confirmEmailSignIn(address, code));
      // Signing in switches accounts: the name and stats are that account's now.
      if (mode === 'signIn') await useAccount.getState().refresh();
      setStep({ kind: 'choose' });
      onDone();
    });

  // The link was opened (on any device): the account is saved.
  const finishLink = () => {
    setStep({ kind: 'choose' });
    onDone();
  };

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <View style={styles.saveCard}>
      <Text style={styles.saveTitle} accessibilityRole="header">
        {step.kind !== 'choose' && step.mode === 'signIn' ? 'Sign in' : 'Save your account'}
      </Text>

      {step.kind === 'choose' && (
        <>
          <Text style={styles.saveText}>
            Keep your name and stats if you change or lose your phone.
          </Text>
          <Button label="Continue with Google" onPress={() => void google()} busy={busy} />
          <Button
            label="Use my email"
            variant="secondary"
            onPress={() => setStep({ kind: 'email', mode: 'link' })}
          />
          <Pressable
            onPress={() => setStep({ kind: 'email', mode: 'signIn' })}
            accessibilityRole="button"
            style={styles.link}
          >
            <Text style={styles.linkText}>Already saved an account? Sign in</Text>
          </Pressable>
        </>
      )}

      {step.kind === 'email' && (
        <>
          <Text style={styles.saveText}>
            {step.mode === 'link'
              ? "We'll email you a link. Tap it to confirm it's yours, and your account is saved."
              : "We'll email a sign-in link to the address you saved your account with. Open it on this phone. Progress made on this phone as a guest stays behind."}
          </Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="name@example.com"
            placeholderTextColor={color.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            autoFocus
            style={styles.input}
            accessibilityLabel="Email address"
          />
          <Button
            label="Send email"
            variant="volt"
            onPress={() => void sendCode(step.mode)}
            disabled={!validEmail}
            busy={busy}
          />
          <Pressable
            onPress={() => setStep({ kind: 'choose' })}
            accessibilityRole="button"
            style={styles.link}
          >
            <Text style={styles.linkText}>Back</Text>
          </Pressable>
        </>
      )}

      {step.kind === 'code' && (
        <>
          {step.mode === 'link' && <WatchConfirmation onConfirmed={finishLink} />}
          <Text style={styles.saveText}>
            {step.mode === 'link'
              ? `We sent an email to ${step.email}. Tap the link in it (on any device), then come back: this saves by itself. If the email shows a code instead, enter it here.`
              : `We sent an email to ${step.email}. Open it on this phone and tap the link: Games Club opens and signs you in. If it shows a code instead, enter it here.`}
          </Text>
          <TextInput
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 8))}
            placeholder="123456"
            placeholderTextColor={color.textMuted}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            autoFocus
            style={[styles.input, styles.codeInput]}
            accessibilityLabel="Code from the email"
          />
          <Button
            label={step.mode === 'link' ? 'Save account' : 'Sign in'}
            variant="volt"
            onPress={() => void confirm(step.mode, step.email)}
            disabled={code.length < 6}
            busy={busy}
          />
          <Pressable
            onPress={() => void sendCode(step.mode)}
            accessibilityRole="button"
            style={styles.link}
          >
            <Text style={styles.linkText}>Send a new email</Text>
          </Pressable>
        </>
      )}

      {message && (
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}
    </View>
  );
}

/** While waiting for the link: checks every few seconds and when the app comes back. */
function WatchConfirmation({ onConfirmed }: { onConfirmed: () => void }) {
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (!stopped && (await emailLinkConfirmed())) {
        stopped = true;
        onConfirmed();
      }
    };
    const timer = setInterval(() => void check(), 4000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      sub.remove();
    };
  }, [onConfirmed]);
  return null;
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent?: boolean;
}) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.statValue, accent && { color: color.volt }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const ORDINAL = ['1st', '2nd', '3rd', '4th'];

function MatchRow({ match, you }: { match: HistoryEntry; you: string }) {
  const when = new Date(match.endedAt).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
  const others = match.players
    .filter((p) => p.id !== you)
    .map((p) => `${p.name} ${p.score}`)
    .join(' · ');
  const result = match.won
    ? 'Won'
    : `${ORDINAL[match.placement - 1] ?? `${match.placement}th`} of ${match.players.length}`;
  return (
    <View style={styles.match} accessible>
      <View style={styles.matchTop}>
        <Text style={[styles.result, match.won && { color: color.volt }]}>{result}</Text>
        <Text style={styles.score}>{`${match.score} pts`}</Text>
        <Text style={styles.when}>{when}</Text>
      </View>
      <Text style={styles.others} numberOfLines={2}>
        {others}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  uploading: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerBox: { alignSelf: 'stretch', gap: space.sm, alignItems: 'center' },
  photoRow: { flexDirection: 'row', gap: space.sm, alignSelf: 'stretch' },
  photoButton: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoPrimary: { backgroundColor: color.volt },
  photoText: { color: color.text, fontFamily: font.uiBold, fontSize: 15 },
  photoTextPrimary: { color: color.ink },
  pickLabel: {
    alignSelf: 'flex-start',
    color: color.textMuted,
    fontFamily: font.uiBold,
    fontSize: 11,
    letterSpacing: 1.5,
    marginTop: space.xs,
  },
  screen: { flex: 1, backgroundColor: color.ink },
  flex: { flex: 1 },
  content: {
    padding: space.lg,
    gap: space.sm,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  header: { alignItems: 'center', gap: space.sm, marginBottom: space.md },
  editBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: color.cream,
    borderWidth: 3,
    borderColor: color.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBadgeText: { color: color.ink, fontSize: 14 },
  picker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.sm,
    padding: space.sm,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    alignSelf: 'stretch',
  },
  pick: { padding: 4, borderRadius: 40, borderWidth: 3, borderColor: 'transparent' },
  pickSelected: { borderColor: color.volt },
  nameRow: { alignItems: 'center', gap: space.xs },
  name: { color: color.text, fontFamily: font.uiBold, fontSize: 26, maxWidth: 280 },
  edit: {
    minHeight: 40,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    justifyContent: 'center',
  },
  editText: { color: color.text, fontFamily: font.uiBold, fontSize: 14 },
  editRow: { flexDirection: 'row', gap: space.sm, alignSelf: 'stretch', alignItems: 'center' },
  input: {
    height: 56,
    borderRadius: radius.md,
    backgroundColor: color.surfaceRaised,
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 18,
    paddingHorizontal: space.md,
  },
  codeInput: { letterSpacing: 8, fontSize: 24, textAlign: 'center' },
  save: { minWidth: 96 },
  badge: { color: color.textMuted, fontFamily: font.ui, fontSize: 13, textAlign: 'center' },
  muted: { color: color.textMuted, fontFamily: font.ui, fontSize: 14 },
  loader: { marginVertical: space.xl },
  errorBox: { gap: space.md, marginBottom: space.lg },
  errorText: { color: color.ember, fontFamily: font.ui, fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: {
    width: '31.5%',
    flexGrow: 1,
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    alignItems: 'center',
  },
  statValue: { color: color.text, fontFamily: font.display, fontSize: 22 },
  statLabel: { color: color.textMuted, fontFamily: font.ui, fontSize: 13, marginTop: 2 },
  saveCard: {
    gap: space.sm,
    marginVertical: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: color.volt,
    backgroundColor: color.surface,
  },
  saveTitle: { color: color.text, fontFamily: font.uiBold, fontSize: 18 },
  saveText: { color: color.textMuted, fontFamily: font.ui, fontSize: 14, marginBottom: space.xs },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkText: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 14 },
  message: { color: color.volt, fontFamily: font.ui, fontSize: 14, textAlign: 'center' },
  pressed: { opacity: 0.7 },
  history: { gap: space.sm },
  match: { padding: space.md, borderRadius: radius.md, backgroundColor: color.surface },
  matchTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  result: { color: color.text, fontFamily: font.uiBold, fontSize: 17 },
  score: { color: color.textMuted, fontFamily: font.ui, fontSize: 15, flex: 1 },
  when: { color: color.textMuted, fontFamily: font.ui, fontSize: 13 },
  others: { color: color.textMuted, fontFamily: font.ui, fontSize: 14, marginTop: 4 },
});
