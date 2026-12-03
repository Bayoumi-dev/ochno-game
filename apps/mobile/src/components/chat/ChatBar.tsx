import type { Emote } from '@ochno/protocol';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { ChatIcon } from '@/components/chat/icons';
import { EmoteFace } from '@/components/emotes/EmoteFace';
import { EmojiBar } from '@/components/table/EmojiBar';
import { color, font, space } from '@/design/tokens';
import { useOnline } from '@/game/online';

/** How tall the chat line is, with the space around it. */
export const CHAT_BAR_HEIGHT = 56;

/**
 * The line at the bottom of an online game: it looks like a box to type in, shows the newest
 * message, and opens the whole chat. The face beside it opens the reactions.
 */
export function ChatBar({ onOpen }: { onOpen: () => void }) {
  const last = useOnline((s) => s.snapshot?.chat.at(-1));
  const me = useOnline((s) => s.snapshot?.playerId ?? '');
  const unread = useOnline((s) => s.snapshot?.unread ?? 0);
  const [reacting, setReacting] = useState(false);

  return (
    <View style={styles.bar}>
      {reacting && (
        <Animated.View
          entering={FadeIn.duration(120)}
          exiting={FadeOut.duration(120)}
          style={styles.reactions}
        >
          <EmojiBar
            onPick={(emote: Emote) => {
              useOnline.getState().session?.sendEmote(emote);
              setReacting(false);
            }}
          />
        </Animated.View>
      )}
      <Pressable
        onPress={() => {
          setReacting(false);
          onOpen();
        }}
        accessibilityRole="button"
        accessibilityLabel={unread ? `Chat, ${unread} new` : 'Chat'}
        style={({ pressed }) => [styles.box, styles.line, pressed && styles.pressed]}
      >
        <ChatIcon />
        <Text style={styles.text} numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {last ? (
            <>
              <Text style={styles.who}>{last.playerId === me ? 'You' : last.name}</Text>
              {`  ${last.text}`}
            </>
          ) : (
            'Say something…'
          )}
        </Text>
        {unread > 0 && (
          <Text style={styles.badge} allowFontScaling={false}>
            {unread > 9 ? '9+' : unread}
          </Text>
        )}
      </Pressable>
      <Pressable
        onPress={() => setReacting((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={reacting ? 'Hide reactions' : 'Reactions'}
        style={({ pressed }) => [styles.box, styles.face, pressed && styles.pressed]}
      >
        <EmoteFace emote="laugh" size={28} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: CHAT_BAR_HEIGHT,
    paddingHorizontal: 14,
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    zIndex: 20,
  },
  reactions: {
    position: 'absolute',
    right: 6,
    bottom: CHAT_BAR_HEIGHT,
    backgroundColor: 'rgba(14,15,20,0.9)',
    borderRadius: 26,
  },
  box: {
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(246,245,236,0.28)',
    backgroundColor: 'rgba(14,15,20,0.58)',
    alignItems: 'center',
  },
  line: { flex: 1, flexDirection: 'row', gap: 10, paddingLeft: 14, paddingRight: 8 },
  face: { width: 44, justifyContent: 'center' },
  text: { flex: 1, color: '#E9E6DB', fontFamily: font.ui, fontSize: 15 },
  who: { color: '#F9D466', fontFamily: font.uiBold },
  badge: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 4,
    overflow: 'hidden',
    backgroundColor: color.volt,
    color: '#2A1C00',
    fontFamily: font.uiBold,
    fontSize: 14,
    lineHeight: 26,
    textAlign: 'center',
  },
  pressed: { opacity: 0.75 },
});
