import { FIGHT_RULES, type FightBotLevel } from '@ochno/fight';
import { type Emote } from '@ochno/protocol';
import { GLView } from 'expo-gl';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatSheet } from '@/components/ChatSheet';
import { FighterHud, RoundClock } from '@/components/fight/FightHud';
import { FightPad } from '@/components/fight/FightPad';
import { FACES, type FighterName } from '@/components/fight/sprites';
import { EmojiBar } from '@/components/table/EmojiBar';
import { Reaction } from '@/components/emotes/Reaction';
import { EmoteBubble } from '@/components/table/EmoteBubble';
import { MenuSheet } from '@/components/table/MenuSheet';
import { Button } from '@/components/ui';
import { color, font, space } from '@/design/tokens';
import { loadFightSounds } from '@/feel/fightSounds';
import { useMusic } from '@/feel/music';
import { OfflineFight, type FightClient } from '@/game/fightClient';
import { controlSpots, FightControls } from '@/game/fightControls';
import { FightLoop, type Callout, type FightHudState } from '@/game/fightLoop';
import { useOnline } from '@/game/online';

const INK = '#3A2019';
/** Height of the health bars at the top. */
const HUD_HEIGHT = 70;

/**
 * Dudu Bubu fight, played sideways. Offline: you against a bot (`fighter`, `level`).
 * Online (`mode=online`): the table from the lobby. You're always on the left.
 */
export default function FightScreen() {
  const {
    mode = 'offline',
    level = 'normal',
    fighter: fighterParam,
  } = useLocalSearchParams<{
    mode?: 'offline' | 'online';
    level?: FightBotLevel;
    fighter?: string;
  }>();
  const online = mode === 'online';
  const yourPick: FighterName = fighterParam === 'bubu' ? 'bubu' : 'dudu';
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const lobby = useOnline((s) => (online ? (s.snapshot?.lobby ?? null) : null));
  const emotes = useOnline((s) => (online ? s.snapshot?.emotes : undefined));
  const bubbles = useOnline((s) => (online ? s.snapshot?.bubbles : undefined));
  const unread = useOnline((s) => (online ? (s.snapshot?.unread ?? 0) : 0));
  const reconnecting = useOnline((s) => online && Boolean(s.snapshot?.reconnecting));
  const connectionLost = useOnline((s) => online && Boolean(s.snapshot?.closed));
  const me = useOnline((s) => (online ? (s.snapshot?.playerId ?? null) : 'you'));
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [hud, setHud] = useState<FightHudState | null>(null);
  const [callouts, setCallouts] = useState<Callout[]>([]);
  const [noGraphics, setNoGraphics] = useState(false);
  // The arena opens once the screen has turned and settled: a new size needs a new arena.
  const [arena, setArena] = useState('');
  const [controls] = useState(() => new FightControls());
  const [loop] = useState(
    () =>
      new FightLoop(controls, {
        onHud: setHud,
        onCallout: (c) => {
          setCallouts((list) => [...list, c].slice(-3));
          setTimeout(() => setCallouts((list) => list.filter((x) => x.key !== c.key)), 900);
        },
        onError: () => setNoGraphics(true),
      }),
  );

  const newGame = useCallback(() => {
    loop.setClient(new OfflineFight(yourPick, level));
  }, [loop, yourPick, level]);

  useEffect(() => void loadFightSounds(), []);

  useEffect(() => {
    let client: FightClient | null = null;
    if (!online) {
      newGame();
    } else {
      const session = useOnline.getState().session;
      if (!session) {
        router.replace('/');
        return;
      }
      client = session.fightClient();
      loop.setClient(client);
    }
    return () => {
      loop.setClient(null);
      if (client) useOnline.getState().leave();
    };
  }, [online, newGame, loop]);

  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(
      () => undefined,
    );
    return () => {
      loop.detach();
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(
        () => undefined,
      );
    };
  }, [loop]);

  const size = `${Math.round(width)}x${Math.round(height)}`;
  useEffect(() => {
    // A phone that can't turn plays as it is, after a moment.
    const t = setTimeout(() => setArena(size), width > height ? 300 : 1800);
    return () => clearTimeout(t);
  }, [size, width, height]);

  const spots = controlSpots(width, height, insets);
  useEffect(() => {
    controls.layout(controlSpots(width, height, insets), width, HUD_HEIGHT);
  }, [controls, width, height, insets]);

  // Offline, the fight waits while the menu is open.
  const covered = menuOpen || chatOpen;
  useMusic('fight', menuOpen);
  useEffect(() => {
    if (covered) controls.clear();
    loop.setPaused(menuOpen && !online);
  }, [covered, menuOpen, online, controls, loop]);

  const goHome = useCallback(() => router.replace('/'), []);
  const openMenu = useCallback(() => {
    setMenuOpen(true);
    return true;
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', openMenu);
    return () => sub.remove();
  }, [openMenu]);
  useEffect(() => {
    if (connectionLost) {
      Alert.alert('Connection lost', 'You were disconnected from the fight.', [
        { text: 'Back home', onPress: goHome },
      ]);
    }
  }, [connectionLost, goHome]);

  const mine = hud?.sides[0];
  const other = hud?.sides[1];
  const over = hud?.phase === 'over';
  const banner = hud && bannerOf(hud);
  const winner = over ? hud.sides.find((s) => s.id === hud.winner) : undefined;
  const loser = over ? hud.sides.find((s) => s.id !== hud.winner) : undefined;
  const votes = lobby?.rematchVotes ?? [];
  const voted = Boolean(me && votes.includes(me));
  const fighting = hud?.phase === 'fighting';
  const side = { paddingLeft: Math.max(insets.left, 12), paddingRight: Math.max(insets.right, 12) };

  return (
    <View style={styles.screen}>
      <StatusBar hidden />
      {arena !== '' && !noGraphics && (
        <GLView
          key={arena}
          style={StyleSheet.absoluteFill}
          msaaSamples={4}
          onContextCreate={(gl) => loop.attach(gl)}
        />
      )}
      {noGraphics && (
        <View style={styles.center}>
          <Text style={styles.sub}>This phone can’t show the 3D arena.</Text>
          <Button label="Home" variant="secondary" onPress={goHome} />
        </View>
      )}

      {hud && mine && other && (
        <FightPad
          controls={controls}
          spots={spots}
          width={width}
          height={height}
          canBoost={mine.meter >= FIGHT_RULES.boostCost / FIGHT_RULES.meterMax && !mine.boost}
          canFinish={mine.meter >= 1}
          fighter={mine.fighter}
          streak={mine.streak}
        />
      )}

      {hud && mine && other && (
        <View style={[styles.hud, side, { top: Math.max(insets.top, 6) }]} pointerEvents="box-none">
          <View style={styles.bars} pointerEvents="none">
            <FighterHud side={mine} name={online ? mine.name : 'You'} />
            <RoundClock seconds={hud.seconds} round={hud.round} />
            <FighterHud side={other} name={other.name} right />
          </View>
          <View style={styles.tools} pointerEvents="box-none">
            <Tool icon="≡" label="Menu" onPress={openMenu} />
            {online && (
              <View style={styles.toolGroup}>
                <Tool icon="😀" label="Emojis" onPress={() => setEmojiOpen((v) => !v)} />
                <Tool
                  icon="💬"
                  label={unread ? `Chat, ${unread} new` : 'Chat'}
                  badge={unread}
                  onPress={() => setChatOpen(true)}
                />
              </View>
            )}
          </View>
          {emojiOpen && (
            <EmojiBar
              onPick={(emote: Emote) => {
                useOnline.getState().session?.sendEmote(emote);
                setEmojiOpen(false);
              }}
            />
          )}
        </View>
      )}

      {hud &&
        hud.sides.map((s, i) => {
          const emote = emotes?.[s.id];
          const bubble = bubbles?.[s.id];
          return (
            <View
              key={s.id}
              pointerEvents="none"
              style={[styles.side, i === 0 ? styles.sideLeft : styles.sideRight]}
            >
              {s.combo > 1 && fighting && (
                <Animated.View key={s.combo} entering={ZoomIn.springify().damping(9)}>
                  <Text style={styles.combo} allowFontScaling={false}>
                    {s.combo}
                    <Text style={styles.comboWord}> HITS</Text>
                  </Text>
                </Animated.View>
              )}
              {callouts
                .filter((c) => c.side === i)
                .map((c) => (
                  <Animated.Text
                    key={c.key}
                    entering={ZoomIn.springify().damping(10)}
                    exiting={FadeOut.duration(180)}
                    allowFontScaling={false}
                    style={[styles.callout, styles[c.tone]]}
                  >
                    {c.text}
                  </Animated.Text>
                ))}
              {emote && (
                <Reaction
                  key={`e${emote.n}`}
                  emote={emote.emote}
                  name={s.name}
                  placement="inline"
                />
              )}
              {bubble && !emote && (
                <EmoteBubble key={`b${bubble.n}`} text={bubble.text} name={s.name} />
              )}
            </View>
          );
        })}

      {banner && (
        <View style={styles.bannerBox} pointerEvents="none">
          <Animated.Text
            key={banner}
            entering={ZoomIn.springify().damping(11)}
            exiting={FadeOut.duration(160)}
            allowFontScaling={false}
            style={styles.banner}
          >
            {banner}
          </Animated.Text>
        </View>
      )}
      {reconnecting && !over && (
        <View style={styles.bannerBox} pointerEvents="none">
          <Text style={styles.reconnecting}>Reconnecting…</Text>
        </View>
      )}

      <EndCard
        visible={Boolean(over)}
        title={winner?.id === me ? 'You win!' : `${winner?.name ?? 'Someone'} wins!`}
        sub={
          hud?.out
            ? hud.out === me
              ? 'You left the fight.'
              : 'The other player left the fight.'
            : `${winner?.wins ?? 0} rounds to ${loser?.wins ?? 0}`
        }
        winner={winner?.fighter}
        loser={loser?.fighter}
        onClose={goHome}
      >
        {online ? (
          <Button
            label={voted ? 'Waiting for the other player…' : 'Rematch'}
            variant="volt"
            disabled={voted || Boolean(hud?.out)}
            onPress={() => useOnline.getState().session?.rematch()}
          />
        ) : (
          <Button label="Play again" variant="volt" onPress={newGame} />
        )}
        <Button label="Home" variant="secondary" onPress={goHome} />
      </EndCard>

      <MenuSheet
        visible={menuOpen && !over}
        online={online}
        onResume={() => setMenuOpen(false)}
        onLeave={() => {
          setMenuOpen(false);
          goHome();
        }}
      />
      {online && (
        <ChatSheet
          visible={chatOpen}
          onClose={() => setChatOpen(false)}
          seats={lobby?.seats ?? []}
        />
      )}
    </View>
  );
}

function bannerOf(hud: FightHudState): string | null {
  if (hud.phase === 'countdown') {
    if (hud.count === 3) return `Round ${hud.round}`;
    return hud.count === 2 ? 'Ready?' : 'Set…';
  }
  if (hud.phase === 'fighting' && hud.seconds !== null && hud.seconds >= 60) return 'FIGHT!';
  if (hud.phase === 'roundOver') return hud.ko ? 'K.O.!' : 'Time!';
  return null;
}

function Tool({
  icon,
  label,
  badge = 0,
  onPress,
}: {
  icon: string;
  label: string;
  badge?: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.tool, pressed && styles.pressed]}
    >
      <Text style={styles.toolIcon} allowFontScaling={false}>
        {icon}
      </Text>
      {badge > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** The result, after the last K.O. has played out. */
function EndCard({
  visible,
  title,
  sub,
  winner,
  loser,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  sub: string;
  winner?: FighterName;
  loser?: FighterName;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => setShown(true), 2400);
    return () => {
      clearTimeout(t);
      setShown(false);
    };
  }, [visible]);
  return (
    <Modal
      visible={shown}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      supportedOrientations={['landscape', 'portrait']}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {winner && loser && (
            <View style={styles.faces}>
              <Image source={FACES[winner].laughing} style={styles.bigFace} contentFit="contain" />
              <Image source={FACES[loser].sleepy} style={styles.smallFace} contentFit="contain" />
            </View>
          )}
          <View style={styles.result}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Text style={styles.sub}>{sub}</Text>
            <View style={styles.buttons}>{children}</View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const outline = {
  textShadowColor: INK,
  textShadowRadius: 1,
  textShadowOffset: { width: 2.5, height: 2.5 },
} as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFE7D6' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 16 },
  hud: { position: 'absolute', left: 0, right: 0 },
  bars: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  tools: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  toolGroup: { flexDirection: 'row', gap: 8 },
  tool: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(58,32,25,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolIcon: { fontSize: 18, color: '#FFFFFF' },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: color.ember,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: color.white, fontFamily: font.uiBold, fontSize: 10 },
  pressed: { opacity: 0.7 },
  side: { position: 'absolute', top: '30%', width: 230, alignItems: 'center' },
  sideLeft: { left: '9%' },
  sideRight: { right: '24%' },
  combo: { color: '#FFD45E', fontFamily: font.display, fontSize: 40, ...outline },
  comboWord: { fontSize: 20 },
  callout: { fontFamily: font.display, fontSize: 24, ...outline },
  gold: { color: '#FFD45E' },
  blue: { color: '#8FE6FF' },
  red: { color: '#FF8A70' },
  bannerBox: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: '8%',
  },
  banner: { color: '#FFD45E', fontFamily: font.display, fontSize: 64, ...outline },
  reconnecting: { color: '#FFFFFF', fontFamily: font.uiBold, fontSize: 20, ...outline },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(14,16,22,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.md,
  },
  card: {
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.lg,
    backgroundColor: color.surface,
    borderRadius: 28,
    padding: space.lg,
  },
  faces: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  bigFace: { width: 120, height: 98 },
  smallFace: { width: 78, height: 64, opacity: 0.85 },
  result: { width: 250, gap: 4 },
  title: { color: color.text, fontFamily: font.display, fontSize: 28 },
  sub: { color: color.textMuted, fontFamily: font.ui, fontSize: 15 },
  buttons: { alignSelf: 'stretch', gap: space.sm, marginTop: space.sm },
});
