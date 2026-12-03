import { CHAT_MAX_LENGTH, type ChatMessage, type SeatInfo } from '@ochno/protocol';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Avatar } from '@/components/Avatar';
import { CloseIcon, SendIcon } from '@/components/chat/icons';
import { useKeyboardTop } from '@/components/chat/useKeyboardTop';
import { useSteadyInsets } from '@/components/chat/useSteadyInsets';
import { color, font, space } from '@/design/tokens';
import { useOnline } from '@/game/online';

/** One tap to send. */
const QUICK = ['gg', 'nice!', 'good luck', 'hurry up', 'well played'];

/** Keeps a tap from closing the chat. */
const stay = () => true;

const NO_MESSAGES: ChatMessage[] = [];

type Props = {
  visible: boolean;
  onClose: () => void;
  /** The people at the table, for their pictures. */
  seats: readonly SeatInfo[];
};

/**
 * The whole chat, over the game: put it last in the screen. It's part of the screen rather
 * than a window of its own, so the box you type in always sits right above the keyboard.
 */
export function TableChat({ visible, ...rest }: Props) {
  return visible ? <OpenChat {...rest} /> : null;
}

function OpenChat({ onClose, seats }: Omit<Props, 'visible'>) {
  const insets = useSteadyInsets();
  const window = useWindowDimensions();
  // Held sideways (the fight) there's much less height.
  const short = window.height < 500;
  const session = useOnline((s) => s.session);
  const chat = useOnline((s) => s.snapshot?.chat) ?? NO_MESSAGES;
  const me = useOnline((s) => s.snapshot?.playerId ?? '');
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const keyboardTop = useKeyboardTop();
  const [height, setHeight] = useState(0);

  // Nothing is unread while the chat is open.
  useEffect(() => {
    session?.setChatOpen(true);
    return () => session?.setChatOpen(false);
  }, [session]);

  useEffect(() => {
    const t = setTimeout(() => input.current?.focus(), 80);
    return () => {
      clearTimeout(t);
      Keyboard.dismiss();
    };
  }, []);

  // Back closes the chat, not the game.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const send = (line: string) => {
    if (session?.sendChat(line)) setText('');
  };
  const seatOf = (id: string) => seats.find((s) => s.id === id);

  // How much of the chat the keyboard covers: the chat fills the screen from the very top.
  const covered = keyboardTop === null ? 0 : Math.max(0, height - keyboardTop);
  const typing = keyboardTop !== null;
  const sides = {
    paddingLeft: Math.max(insets.left, 14),
    paddingRight: Math.max(insets.right, 14),
  };

  return (
    <Animated.View
      entering={FadeIn.duration(140)}
      exiting={FadeOut.duration(120)}
      style={styles.screen}
      accessibilityViewIsModal
    >
      {/* A tap anywhere but the box and the buttons goes back to the game. */}
      <Pressable
        accessible={false}
        onPress={onClose}
        style={[
          styles.column,
          sides,
          { paddingTop: insets.top, paddingBottom: covered || insets.bottom },
        ]}
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      >
        <View style={[styles.header, short && styles.headerShort]}>
          {!short && (
            <Text style={styles.title} accessibilityRole="header">
              Table chat
            </Text>
          )}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close chat"
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          >
            <CloseIcon />
          </Pressable>
        </View>

        {chat.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.empty}>Say hi to the table. Be nice: people can block you.</Text>
          </View>
        ) : (
          // Newest first and upside down, so the last message stays in view.
          <FlatList
            inverted
            style={[styles.list, short && styles.narrow]}
            contentContainerStyle={styles.listContent}
            data={[...chat].reverse()}
            keyExtractor={(m) => m.id}
            keyboardShouldPersistTaps="always"
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => {
              const mine = item.playerId === me;
              const seat = seatOf(item.playerId);
              return (
                <View style={[styles.msg, mine && styles.msgMine]}>
                  {!mine && (
                    <Avatar
                      id={item.playerId}
                      name={item.name}
                      avatar={seat?.avatar}
                      photoUrl={seat?.photoUrl}
                      size={30}
                    />
                  )}
                  <View style={mine ? styles.mineCol : styles.theirCol}>
                    {!mine && <Text style={styles.who}>{item.name}</Text>}
                    <Text style={[styles.bubble, mine && styles.bubbleMine]}>{item.text}</Text>
                  </View>
                </View>
              );
            }}
          />
        )}

        {!typing && (
          <View style={short && styles.narrow} onStartShouldSetResponder={stay}>
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="always"
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quick}
            >
              {QUICK.map((q) => (
                <Pressable
                  key={q}
                  onPress={() => send(q)}
                  accessibilityRole="button"
                  accessibilityLabel={`Send ${q}`}
                  style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                >
                  <Text style={styles.chipText}>{q}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        <View style={[styles.inputRow, short && styles.narrow]} onStartShouldSetResponder={stay}>
          <TextInput
            ref={input}
            value={text}
            onChangeText={setText}
            placeholder="Say something…"
            placeholderTextColor="#6B6A66"
            maxLength={CHAT_MAX_LENGTH}
            multiline={!short}
            // Sideways, Android would cover the whole screen with its own box.
            disableFullscreenUI
            returnKeyType="send"
            onSubmitEditing={() => send(text)}
            submitBehavior="submit"
            cursorColor="#B27F00"
            selectionColor="rgba(245,185,21,0.5)"
            style={styles.input}
            accessibilityLabel="Message"
          />
          <Pressable
            onPress={() => send(text)}
            disabled={!text.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send"
            style={({ pressed }) => [styles.send, (!text.trim() || pressed) && styles.pressed]}
          >
            <SendIcon />
          </Pressable>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(14,15,20,0.78)',
    zIndex: 50,
  },
  column: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 4,
    paddingVertical: 10,
  },
  headerShort: { position: 'absolute', top: 4, right: 14, zIndex: 2 },
  title: { color: color.text, fontFamily: font.uiBold, fontSize: 19 },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(246,245,236,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { flex: 1 },
  listContent: { paddingVertical: 6 },
  // Sideways, a readable width in the middle.
  narrow: { width: '100%', maxWidth: 600, alignSelf: 'center' },
  emptyBox: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', padding: space.md },
  empty: { color: '#D6D3C8', fontFamily: font.ui, fontSize: 15, textAlign: 'center' },
  msg: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 11 },
  msgMine: { justifyContent: 'flex-end' },
  theirCol: { maxWidth: '74%', alignItems: 'flex-start' },
  mineCol: { maxWidth: '78%', alignItems: 'flex-end' },
  who: {
    color: '#D6D3C8',
    fontFamily: font.ui,
    fontSize: 12,
    marginBottom: 3,
    marginLeft: 4,
  },
  bubble: {
    color: '#14151B',
    fontFamily: font.ui,
    fontSize: 16,
    lineHeight: 21,
    backgroundColor: '#F6F5EC',
    borderRadius: 18,
    borderBottomLeftRadius: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  bubbleMine: {
    color: '#2A1C00',
    backgroundColor: color.volt,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 5,
  },
  quick: { gap: 7, paddingTop: 10 },
  chip: {
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 15,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(246,245,236,0.22)',
    backgroundColor: 'rgba(14,15,20,0.6)',
  },
  chipText: { color: color.text, fontFamily: font.uiBold, fontSize: 14 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingVertical: 10 },
  input: {
    flex: 1,
    minHeight: 48,
    // Three lines, then it scrolls.
    maxHeight: 84,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: '#F6F5EC',
    color: '#14151B',
    fontFamily: font.ui,
    fontSize: 16,
  },
  send: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: color.volt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
