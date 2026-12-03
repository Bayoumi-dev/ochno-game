import { Pressable, StyleSheet, Text, View } from 'react-native';

import { EmoteFace } from '@/components/emotes/EmoteFace';
import { Wordmark } from '@/components/Wordmark';
import { color, font, radius, space } from '@/design/tokens';

export function TopBar({
  word = 'ochno',
  meta,
  onMenu,
  onEmote,
  onChat,
  unread = 0,
}: {
  /** The game's wordmark. */
  word?: string;
  /** Small text left of the buttons, e.g. "Round 2 · 120 pts". */
  meta?: string;
  onMenu: () => void;
  /** Online: opens the reactions. */
  onEmote?: () => void;
  /** Online: opens the table chat. */
  onChat?: () => void;
  /** Chat lines you haven't seen yet. */
  unread?: number;
}) {
  return (
    <View style={styles.bar}>
      <Wordmark size={30} text={word} />
      <View style={styles.right}>
        {meta !== undefined && (
          <Text maxFontSizeMultiplier={1.3} style={styles.meta}>
            {meta}
          </Text>
        )}
        {onChat && (
          <Pressable
            onPress={onChat}
            accessibilityRole="button"
            accessibilityLabel={unread ? `Chat, ${unread} new` : 'Chat'}
            style={({ pressed }) => [styles.menu, pressed && styles.pressed]}
          >
            <Text maxFontSizeMultiplier={1.3} style={styles.emote}>
              💬
            </Text>
            {unread > 0 && (
              <View style={styles.badge}>
                <Text allowFontScaling={false} style={styles.badgeText}>
                  {unread > 9 ? '9+' : unread}
                </Text>
              </View>
            )}
          </Pressable>
        )}
        {onEmote && (
          <Pressable
            onPress={onEmote}
            accessibilityRole="button"
            accessibilityLabel="React"
            style={({ pressed }) => [styles.menu, pressed && styles.pressed]}
          >
            <EmoteFace emote="laugh" size={26} />
          </Pressable>
        )}
        <Pressable
          onPress={onMenu}
          accessibilityRole="button"
          accessibilityLabel="Menu"
          style={({ pressed }) => [styles.menu, pressed && styles.pressed]}
        >
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.line} />
          ))}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  right: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meta: { color: color.textMuted, fontFamily: font.ui, fontSize: 15 },
  menu: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    // Soft dark buttons on the felt.
    backgroundColor: 'rgba(0,0,0,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  pressed: { opacity: 0.7 },
  line: { width: 18, height: 2, borderRadius: 1, backgroundColor: color.text },
  emote: { fontSize: 20 },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: color.ember,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: color.white, fontFamily: font.uiBold, fontSize: 11 },
});
