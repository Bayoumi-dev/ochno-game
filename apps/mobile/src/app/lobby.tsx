import { MAX_PLAYERS, type SeatInfo, type StartMessage } from '@ochno/protocol';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSecondsLeft } from '@/components/table/TurnClock';
import { Button, SectionLabel, ToggleRow } from '@/components/ui';
import { color, font, radius, seatColor, space } from '@/design/tokens';
import { useOnline } from '@/game/online';

const LEVELS = ['easy', 'normal', 'hard'] as const;

/** Waiting room: share the code, see who's in, and (host) start the game. */
export default function Lobby() {
  const session = useOnline((s) => s.session);
  const snapshot = useOnline((s) => s.snapshot);
  const [fillWithBots, setFillWithBots] = useState(true);
  const [botLevel, setBotLevel] = useState<StartMessage['botLevel']>('normal');
  const [stackDraws, setStackDraws] = useState(false);
  const [drawUntilPlayable, setDrawUntilPlayable] = useState(false);

  const lobby = snapshot?.lobby;
  const isHost = Boolean(lobby && snapshot && lobby.hostId === snapshot.playerId);
  const humans = lobby?.seats.filter((s) => !s.isBot).length ?? 0;
  const canStart = isHost && (humans >= 2 || fillWithBots);

  // Everyone moves to the table when the host deals.
  useEffect(() => {
    if (lobby?.status === 'playing')
      router.replace({ pathname: '/game', params: { mode: 'online' } });
  }, [lobby?.status]);

  useEffect(() => {
    if (!session) router.replace('/');
  }, [session]);

  const leave = () => {
    useOnline.getState().leave();
    router.replace('/');
    return true;
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', leave);
    return () => sub.remove();
  }, []);

  if (!session || !snapshot) return <View style={styles.screen} />;

  if (snapshot.closed) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <Text style={styles.title}>Disconnected</Text>
        <Text style={styles.help}>The connection to this table was lost.</Text>
        <Button label="Back home" onPress={leave} style={styles.wide} />
      </SafeAreaView>
    );
  }

  // Wait for the first seat list so a quick match doesn't flash the private layout.
  if (!lobby) return <View style={styles.screen} />;

  const code = snapshot.code;
  const seats = lobby.seats;
  const host = seats.find((s) => s.isHost);

  if (lobby.mode === 'quick') {
    return (
      <SafeAreaView style={styles.screen}>
        <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
          <Pressable onPress={leave} accessibilityRole="button" hitSlop={12}>
            <Text style={styles.back}>‹ Cancel</Text>
          </Pressable>
          <Text style={styles.title} accessibilityRole="header">
            Finding players…
          </Text>
          <FillCountdown deadline={snapshot.fillDeadline} />
          <SectionLabel>{`PLAYERS ${seats.length}/${MAX_PLAYERS}`}</SectionLabel>
          <Seats seats={seats} you={snapshot.playerId} emptyText="Bot joins if nobody comes" />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <Pressable onPress={leave} accessibilityRole="button" hitSlop={12}>
          <Text style={styles.back}>‹ Leave table</Text>
        </Pressable>

        <SectionLabel>TABLE CODE</SectionLabel>
        <View style={styles.codeRow}>
          <Text
            style={styles.code}
            accessibilityLabel={`Table code ${code.split('').join(' ')}`}
            selectable
          >
            {code || '······'}
          </Text>
          <Pressable
            onPress={() =>
              void Share.share({
                message: `Join my Ochno table! Open the app, tap Play online and enter ${code}`,
              })
            }
            accessibilityRole="button"
            style={({ pressed }) => [styles.share, pressed && styles.pressed]}
          >
            <Text style={styles.shareText}>Share</Text>
          </Pressable>
        </View>

        <SectionLabel>{`PLAYERS ${seats.length}/${MAX_PLAYERS}`}</SectionLabel>
        <Seats
          seats={seats}
          you={snapshot.playerId}
          emptyText={isHost && fillWithBots ? 'Bot will join' : 'Waiting for a player…'}
        />

        {isHost ? (
          <View style={styles.settings}>
            <SectionLabel>TABLE SETTINGS</SectionLabel>
            <ToggleRow
              label="Fill empty seats with bots"
              value={fillWithBots}
              onChange={setFillWithBots}
            />
            {fillWithBots && (
              <View style={styles.levels}>
                {LEVELS.map((l) => (
                  <Pressable
                    key={l}
                    onPress={() => setBotLevel(l)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: botLevel === l }}
                    style={[styles.level, botLevel === l && styles.levelActive]}
                  >
                    <Text style={[styles.levelText, botLevel === l && styles.levelTextActive]}>
                      {l[0]!.toUpperCase() + l.slice(1)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            <ToggleRow
              label="Stack +2 and +4"
              hint="Answer a draw card with another and pass it on"
              value={stackDraws}
              onChange={setStackDraws}
            />
            <ToggleRow
              label="Draw until you can play"
              value={drawUntilPlayable}
              onChange={setDrawUntilPlayable}
            />
          </View>
        ) : (
          <Text
            style={styles.help}
          >{`Waiting for ${host?.name ?? 'the host'} to start the game…`}</Text>
        )}

        {snapshot.error && <Text style={styles.error}>{snapshot.error}</Text>}
      </ScrollView>

      {isHost && (
        <View style={styles.footer}>
          <Button
            label="Start game"
            variant="volt"
            disabled={!canStart}
            onPress={() =>
              session.start({ fillWithBots, botLevel, rules: { stackDraws, drawUntilPlayable } })
            }
          />
          {!canStart && <Text style={styles.footerHint}>Wait for a friend, or turn on bots.</Text>}
        </View>
      )}
    </SafeAreaView>
  );
}

/** Seats in table order, with dashed placeholders for the empty ones. */
function Seats({ seats, you, emptyText }: { seats: SeatInfo[]; you: string; emptyText: string }) {
  return (
    <View style={styles.seats}>
      {Array.from({ length: MAX_PLAYERS }, (_, i) => {
        const seat = seats[i];
        return (
          <View key={seat?.id ?? `empty-${i}`} style={[styles.seat, !seat && styles.seatEmpty]}>
            {seat ? (
              <>
                <View style={[styles.avatar, { backgroundColor: seatColor(i) }]}>
                  <Text
                    style={[styles.initials, seatColor(i) === color.volt && { color: color.ink }]}
                  >
                    {seat.name.slice(0, 2).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.seatName}>
                  {seat.name}
                  {seat.id === you ? ' (you)' : ''}
                </Text>
                {seat.isHost && <Text style={styles.badge}>HOST</Text>}
                {!seat.connected && <Text style={styles.offline}>offline</Text>}
              </>
            ) : (
              <Text style={styles.waiting}>{emptyText}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** "Starting in 14 s": quick-match tables start on their own. */
function FillCountdown({ deadline }: { deadline: number | null }) {
  const seconds = useSecondsLeft(deadline);
  return (
    <Text style={styles.countdown} accessibilityLiveRegion="polite">
      {deadline === null || seconds <= 0
        ? 'Starting…'
        : `Starting in ${seconds} s. Bots fill the empty seats.`}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.lg, gap: space.md },
  wide: { alignSelf: 'stretch' },
  content: { padding: space.lg, gap: space.sm },
  back: { color: color.textMuted, fontFamily: font.ui, fontSize: 16, marginBottom: space.lg },
  title: { color: color.text, fontFamily: font.uiBold, fontSize: 28 },
  countdown: {
    color: color.textMuted,
    fontFamily: font.ui,
    fontSize: 16,
    marginTop: space.xs,
    marginBottom: space.lg,
  },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.lg },
  code: {
    flex: 1,
    color: color.volt,
    fontFamily: font.display,
    fontSize: 44,
    letterSpacing: 6,
  },
  share: {
    backgroundColor: color.surface,
    borderRadius: radius.pill,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  shareText: { color: color.text, fontFamily: font.uiBold, fontSize: 15 },
  pressed: { opacity: 0.75 },
  seats: { gap: space.sm, marginBottom: space.lg },
  seat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 60,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
  },
  seatEmpty: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#2E2F38',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: color.white, fontFamily: font.uiBold, fontSize: 13 },
  seatName: { flex: 1, color: color.text, fontFamily: font.uiBold, fontSize: 16 },
  badge: {
    color: color.ink,
    backgroundColor: color.cream,
    fontFamily: font.uiBold,
    fontSize: 11,
    letterSpacing: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  offline: { color: color.ember, fontFamily: font.ui, fontSize: 13 },
  waiting: { color: color.textMuted, fontFamily: font.ui, fontSize: 15 },
  settings: { marginTop: space.sm },
  levels: { flexDirection: 'row', gap: space.sm, marginBottom: space.sm },
  level: {
    flex: 1,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelActive: { backgroundColor: color.cream },
  levelText: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 14 },
  levelTextActive: { color: color.ink },
  help: { color: color.textMuted, fontFamily: font.ui, fontSize: 15, textAlign: 'center' },
  error: { color: color.ember, fontFamily: font.uiBold, fontSize: 15, marginTop: space.md },
  footer: { paddingHorizontal: space.lg, paddingBottom: space.md, paddingTop: space.sm },
  footerHint: {
    color: color.textMuted,
    fontFamily: font.ui,
    fontSize: 13,
    textAlign: 'center',
    marginTop: space.sm,
  },
});
