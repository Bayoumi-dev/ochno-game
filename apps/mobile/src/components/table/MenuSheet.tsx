import { Modal, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { Button, ToggleRow } from '@/components/ui';
import { CONTENT_MAX_WIDTH, color, font, space } from '@/design/tokens';
import { useSettings } from '@/feel/settings';

type Props = {
  visible: boolean;
  online: boolean;
  onResume: () => void;
  onLeave: () => void;
};

/** The table menu: sound, vibration, reactions, and leaving. */
export function MenuSheet({ visible, online, onResume, onLeave }: Props) {
  const settings = useSettings();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onResume}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onResume} accessibilityLabel="Close menu" />
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          Menu
        </Text>
        <ToggleRow
          label="Sound"
          value={settings.sound}
          onChange={(sound) => settings.set({ sound })}
        />
        <ToggleRow
          label="Music"
          value={settings.music}
          onChange={(music) => settings.set({ music })}
        />
        <ToggleRow
          label="Vibration"
          value={settings.haptics}
          onChange={(haptics) => settings.set({ haptics })}
        />
        {online && (
          <ToggleRow
            label="Show reactions"
            hint="Other players' emotes"
            value={settings.emotes}
            onChange={(emotes) => settings.set({ emotes })}
          />
        )}
        <Button label="Back to the game" onPress={onResume} style={styles.resume} />
        <Pressable onPress={onLeave} accessibilityRole="button" style={styles.leave}>
          <Text style={styles.leaveText}>{online ? 'Leave table' : 'Leave game'}</Text>
          <Text style={styles.leaveHint}>
            {online
              ? 'Leaving counts as a loss. The others play on without you.'
              : 'This game will end.'}
          </Text>
        </Pressable>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(8, 8, 12, 0.7)' },
  sheet: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    flexGrow: 0,
    // On a phone held sideways it's taller than the screen: it scrolls.
    maxHeight: '88%',
    backgroundColor: color.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  content: { padding: space.lg, paddingBottom: space.xl + space.md, gap: space.xs },
  title: { color: color.text, fontFamily: font.uiBold, fontSize: 24, marginBottom: space.sm },
  resume: { marginTop: space.md },
  leave: { alignItems: 'center', paddingVertical: space.md, marginTop: space.xs },
  leaveText: { color: color.ember, fontFamily: font.uiBold, fontSize: 16 },
  leaveHint: { color: color.textMuted, fontFamily: font.ui, fontSize: 13, marginTop: 2 },
});
