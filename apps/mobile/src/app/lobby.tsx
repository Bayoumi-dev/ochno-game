import type { SeatInfo, StartMessage } from '@ochno/protocol';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSecondsLeft } from '@/components/table/TurnClock';
import { Avatar } from '@/components/Avatar';
import { TableChat } from '@/components/chat/TableChat';
import { OnlineRow } from '@/components/OnlineRow';
import { PlayerSheet, type SheetPlayer } from '@/components/PlayerSheet';
import { BackLink, Button, SectionLabel, ToggleRow } from '@/components/ui';
import { CONTENT_MAX_WIDTH, color, font, radius, space } from '@/design/tokens';
import { useMusic } from '@/feel/music';
import { dominoLabel, gameName, gameScreen, isFight } from '@/game/games';
import { invitePlayer } from '@/game/invites';
import { useOnline } from '@/game/online';
import { usePresence } from '@/game/presence';
import { inviteMessage } from '@/net/invite';

const LEVELS = ['easy', 'normal', 'hard'] as const;

/** A chat button in the corner of the lobby, with the count of unread lines. */
function LobbyChat({ seats }: { seats: SeatInfo[] }) {
  const [open, setOpen] = useState(false);
  const unread = useOnline((s) => s.snapshot?.unread ?? 0);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={unread ? `Chat, ${unread} new` : 'Chat'}
        style={({ pressed }) => [styles.chatButton, pressed && styles.pressed]}
      >
        <Text style={styles.chatIcon}>💬</Text>
        <Text style={styles.chatText}>Chat</Text>
        {unread > 0 && (
          <View style={styles.chatBadge}>
            <Text style={styles.chatBadgeText}>{unread > 9 ? '9+' : unread}</Text>
          </View>
        )}
      </Pressable>
      <TableChat visible={open} onClose={() => setOpen(false)} seats={seats} />
    </>
  );
}

/** Waiting room: share the code, see who's in, and (host) start the game. */
export default function Lobby() {
  const session = useOnline((s) => s.session);
  const snapshot = useOnline((s) => s.snapshot);
  const [fillWithBots, setFillWithBots] = useState(true);
  const [botLevel, setBotLevel] = useState<StartMessage['botLevel']>('normal');
  const [stackDraws, setStackDraws] = useState(false);
  const [drawUntilPlayable, setDrawUntilPlayable] = useState(false);
  const [sheetPlayer, setSheetPlayer] = useState<SheetPlayer | null>(null);
  const online = usePresence((s) => s.online);
  const sent = usePresence((s) => s.sent);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const lobby = snapshot?.lobby;
  const isHost = Boolean(lobby && snapshot && lobby.hostId === snapshot.playerId);
  const humans = lobby?.seats.filter((s) => !s.isBot).length ?? 0;
  const canStart = isHost && (humans >= 2 || fillWithBots);

  // Everyone moves to the table when the host deals.
  const game = lobby?.game ?? 'ochno';
  useMusic(isFight(game) ? 'fightMenu' : null);
  useEffect(() => {
    if (lobby?.status === 'playing')
      router.replace({ pathname: gameScreen(game), params: { mode: 'online' } });
  }, [lobby?.status, game]);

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
  // People already at this table aren't offered again.
  const invitable = online.filter((p) => !seats.some((s) => s.id === p.id));
  const host = seats.find((s) => s.isHost);

  if (lobby.mode === 'quick') {
    return (
      <SafeAreaView style={styles.screen}>
        <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
          <BackLink onPress={leave} label="Cancel" style={styles.back} />
          <Text style={styles.title} accessibilityRole="header">
            {`Finding ${gameName(game)} players…`}
          </Text>
          <FillCountdown deadline={snapshot.fillDeadline} />
          <SectionLabel>{`PLAYERS ${seats.length}/${lobby.maxPlayers}`}</SectionLabel>
          <Seats
            seats={seats}
            size={lobby.maxPlayers}
            you={snapshot.playerId}
            emptyText="Bot joins if nobody comes"
          />
        </ScrollView>
        <LobbyChat seats={seats} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <BackLink onPress={leave} label="Leave table" style={styles.back} />

        <SectionLabel>{`${gameName(game).toUpperCase()}${lobby.goal ? ` · ${lobby.goal} GOALS` : ''}${lobby.domino ? ` · ${dominoLabel(lobby.domino).toUpperCase()}` : ''} · TABLE CODE`}</SectionLabel>
        <View style={styles.codeRow}>
          <Text
            style={styles.code}
            accessibilityLabel={`Table code ${code.split('').join(' ')}`}
            selectable
          >
            {code || '······'}
          </Text>
          <Pressable
            onPress={() => void Share.share({ message: inviteMessage(code) })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.share, pressed && styles.pressed]}
          >
            <Text style={styles.shareText}>Share</Text>
          </Pressable>
        </View>

        <SectionLabel>{`PLAYERS ${seats.length}/${lobby.maxPlayers}`}</SectionLabel>
        <Seats
          seats={seats}
          size={lobby.maxPlayers}
          you={snapshot.playerId}
          emptyText={isHost && fillWithBots ? 'Bot will join' : 'Waiting for a player…'}
          onPressSeat={(s) => setSheetPlayer({ id: s.id, name: s.name })}
        />
        <PlayerSheet player={sheetPlayer} tableCode={code} onClose={() => setSheetPlayer(null)} />

        {seats.length < lobby.maxPlayers && invitable.length > 0 && (
          <View style={styles.invites}>
            <SectionLabel>INVITE PLAYERS ONLINE</SectionLabel>
            {invitable.map((p) => (
              <OnlineRow
                key={p.id}
                player={p}
                sent={sent[p.id]}
                onInvite={() => {
                  setInviteError(null);
                  invitePlayer(p.id, lobby.maxPlayers, game).catch((e: unknown) =>
                    setInviteError(e instanceof Error ? e.message : 'Could not invite.'),
                  );
                }}
              />
            ))}
            {inviteError && <Text style={styles.error}>{inviteError}</Text>}
          </View>
        )}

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
            {game === 'ochno' && (
              <>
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
              </>
            )}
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
              game !== 'ochno'
                ? session.start({ fillWithBots, botLevel })
                : session.start({
                    fillWithBots,
                    botLevel,
                    rules: { stackDraws, drawUntilPlayable },
                  })
            }
          />
          {!canStart && <Text style={styles.footerHint}>Wait for a friend, or turn on bots.</Text>}
        </View>
      )}
      <LobbyChat seats={seats} />
    </SafeAreaView>
  );
}

/** Seats in table order, with dashed placeholders for the empty ones. */
function Seats({
  seats,
  size,
  you,
  emptyText,
  onPressSeat,
}: {
  seats: SeatInfo[];
  size: number;
  you: string;
  emptyText: string;
  /** Other people (not bots, not you): block or report. */
  onPressSeat?: (seat: SeatInfo) => void;
}) {
  return (
    <View style={styles.seats}>
      {Array.from({ length: size }, (_, i) => {
        const seat = seats[i];
        return (
          <Pressable
            key={seat?.id ?? `empty-${i}`}
            style={[styles.seat, !seat && styles.seatEmpty]}
            disabled={!seat || seat.isBot || seat.id === you || !onPressSeat}
            onPress={() => seat && onPressSeat?.(seat)}
            accessibilityHint={
              seat && !seat.isBot && seat.id !== you && onPressSeat
                ? 'Block or report this player'
                : undefined
            }
          >
            {seat ? (
              <>
                <Avatar
                  id={seat.id}
                  name={seat.name}
                  avatar={seat.avatar}
                  photoUrl={seat.photoUrl}
                  size={36}
                />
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
          </Pressable>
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
  chatButton: {
    position: 'absolute',
    right: space.lg,
    bottom: 120,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    height: 48,
    borderRadius: 24,
    backgroundColor: color.surfaceRaised,
    elevation: 6,
  },
  chatIcon: { fontSize: 18 },
  chatText: { color: color.text, fontFamily: font.uiBold, fontSize: 15 },
  chatBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: color.ember,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatBadgeText: { color: color.white, fontFamily: font.uiBold, fontSize: 11 },
  screen: { flex: 1, backgroundColor: color.ink },
  invites: { gap: space.sm },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.lg, gap: space.md },
  wide: { alignSelf: 'stretch' },
  content: {
    padding: space.lg,
    gap: space.sm,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  back: { marginBottom: space.sm },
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
    height: 48,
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
