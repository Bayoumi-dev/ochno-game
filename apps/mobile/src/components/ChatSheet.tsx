import { CHAT_MAX_LENGTH, type ChatMessage, type SeatInfo } from '@ochno/protocol';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { color, font, radius, space } from '@/design/tokens';
import { useOnline } from '@/game/online';

/** One tap to send. */
const QUICK = ['gg', 'nice!', 'good luck', 'hurry up', '😂', '👏', '🔥', '😮'];
/** Emojis to add to what you're typing. */
const EMOJIS = [
  '😀',
  '😂',
  '🤣',
  '😊',
  '😍',
  '😎',
  '🤔',
  '😮',
  '😢',
  '😭',
  '😡',
  '🥳',
  '👍',
  '👎',
  '👏',
  '🙏',
  '💪',
  '🤝',
  '🔥',
  '⭐',
  '❤️',
  '💔',
  '🎲',
  '🃏',
];

const NO_MESSAGES: ChatMessage[] = [];

type Props = {
  visible: boolean;
  onClose: () => void;
  /** The people at the table, for their pictures. */
  seats: readonly SeatInfo[];
};

/** The table chat: recent messages, quick replies, emojis and a box to type in. */
export function ChatSheet({ visible, onClose, seats }: Props) {
  const insets = useSafeAreaInsets();
  // Held sideways (the fight) there's much less height.
  const short = useWindowDimensions().height < 500;
  const session = useOnline((s) => s.session);
  const chat = useOnline((s) => s.snapshot?.chat) ?? NO_MESSAGES;
  const me = useOnline((s) => s.snapshot?.playerId ?? '');
  const [text, setText] = useState('');
  const [emojis, setEmojis] = useState(false);
  const list = useRef<FlatList<ChatMessage>>(null);

  // Nothing is unread while the chat is open.
  useEffect(() => {
    session?.setChatOpen(visible);
    return () => session?.setChatOpen(false);
  }, [session, visible]);

  const send = (line: string) => {
    if (session?.sendChat(line)) setText('');
  };
  const seatOf = (id: string) => seats.find((s) => s.id === id);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close chat" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.sm }]}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              Table chat
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close chat"
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <FlatList
            ref={list}
            style={[styles.list, short && styles.listShort]}
            data={chat}
            keyExtractor={(m) => m.id}
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <Text style={styles.empty}>Say hi to the table. Be nice: people can block you.</Text>
            }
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
                      size={28}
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

          <View style={styles.quick}>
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
          </View>

          {emojis && (
            <View style={styles.emojiGrid}>
              {EMOJIS.map((e) => (
                <Pressable
                  key={e}
                  onPress={() => setText((t) => (t + e).slice(0, CHAT_MAX_LENGTH))}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${e}`}
                  style={({ pressed }) => [styles.emojiCell, pressed && styles.pressed]}
                >
                  <Text style={styles.emoji}>{e}</Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.inputRow}>
            <Pressable
              onPress={() => setEmojis((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={emojis ? 'Hide emojis' : 'Show emojis'}
              style={({ pressed }) => [styles.roundButton, pressed && styles.pressed]}
            >
              <Text style={styles.emoji}>{emojis ? '⌨️' : '😀'}</Text>
            </Pressable>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Say something…"
              placeholderTextColor={color.textMuted}
              maxLength={CHAT_MAX_LENGTH}
              returnKeyType="send"
              onSubmitEditing={() => send(text)}
              submitBehavior="submit"
              style={styles.input}
              accessibilityLabel="Message"
            />
            <Pressable
              onPress={() => send(text)}
              disabled={!text.trim()}
              accessibilityRole="button"
              accessibilityLabel="Send"
              style={({ pressed }) => [
                styles.roundButton,
                styles.sendButton,
                (!text.trim() || pressed) && styles.pressed,
              ]}
            >
              <Text style={styles.sendText}>➤</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    backgroundColor: '#14151B',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: space.md,
    paddingTop: space.md,
    maxHeight: 560,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: color.text, fontFamily: font.uiBold, fontSize: 17 },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: color.text, fontSize: 16 },
  list: { height: 280, marginTop: space.sm },
  listShort: { height: 84 },
  empty: { color: color.textMuted, fontFamily: font.ui, fontSize: 14, marginTop: space.md },
  msg: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginBottom: 10 },
  msgMine: { justifyContent: 'flex-end' },
  theirCol: { maxWidth: '78%' },
  mineCol: { maxWidth: '80%', alignItems: 'flex-end' },
  who: { color: color.textMuted, fontFamily: font.ui, fontSize: 11, marginBottom: 2 },
  bubble: {
    color: color.text,
    fontFamily: font.ui,
    fontSize: 15,
    backgroundColor: color.surfaceRaised,
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  bubbleMine: {
    color: '#2A1C00',
    backgroundColor: color.volt,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 4,
  },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: space.sm },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
  },
  chipText: { color: color.text, fontFamily: font.uiBold, fontSize: 14 },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  emojiCell: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 22 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButton: { backgroundColor: color.volt },
  sendText: { color: '#412402', fontSize: 18, fontWeight: '900' },
  input: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
    backgroundColor: color.surface,
    color: color.text,
    fontFamily: font.ui,
    fontSize: 15,
  },
  pressed: { opacity: 0.6 },
});
