import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROOM_NAME_MAX_LENGTH,
  type GameId,
  type Visibility,
} from '@ochno/protocol';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, radius, space } from '@/design/tokens';
import { gameName } from '@/game/games';

const SIZES = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i);

export type NewRoom = { name: string; visibility: Visibility; players: number };

type Props = {
  visible: boolean;
  game: GameId;
  /** Your name, for the default room name. */
  you: string;
  defaultPlayers: number;
  /** A game with a fixed number of seats (the fight is always 2): no choice shown. */
  fixedPlayers?: number;
  busy: boolean;
  error: string | null;
  onCreate: (room: NewRoom) => void;
  onClose: () => void;
};

/** Name the room, choose who can join (public or private) and how many seats. */
export function CreateRoomSheet(props: Props) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('public');
  const [players, setPlayers] = useState<number | null>(null);
  const seats = props.fixedPlayers ?? players ?? props.defaultPlayers;
  const fallback = `${props.you}'s table`.slice(0, ROOM_NAME_MAX_LENGTH);

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="slide"
      onRequestClose={props.onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={props.onClose} accessibilityLabel="Close" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <Text style={styles.title} accessibilityRole="header">
            {`Create a ${gameName(props.game)} room`}
          </Text>

          <Text style={styles.label}>ROOM NAME</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={fallback}
            placeholderTextColor={color.textMuted}
            maxLength={ROOM_NAME_MAX_LENGTH}
            style={styles.input}
            accessibilityLabel="Room name"
          />

          <Text style={styles.label}>WHO CAN JOIN</Text>
          <View style={styles.row} accessibilityRole="radiogroup">
            {(
              [
                ['public', '🌍 Public', 'Anyone can see and join'],
                ['private', '🔒 Private', 'Code or invite only'],
              ] as const
            ).map(([value, title, hint]) => {
              const on = visibility === value;
              return (
                <Pressable
                  key={value}
                  onPress={() => setVisibility(value)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityHint={hint}
                  style={[styles.option, on && styles.optionOn]}
                >
                  <Text style={[styles.optionTitle, on && styles.onText]}>{title}</Text>
                  <Text style={[styles.optionHint, on && styles.onText]}>{hint}</Text>
                </Pressable>
              );
            })}
          </View>

          {props.fixedPlayers === undefined && <Text style={styles.label}>PLAYERS</Text>}
          {props.fixedPlayers === undefined && (
            <View style={styles.row} accessibilityRole="radiogroup">
              {SIZES.map((n) => (
                <Pressable
                  key={n}
                  onPress={() => setPlayers(n)}
                  accessibilityRole="radio"
                  accessibilityLabel={`${n} players`}
                  accessibilityState={{ checked: seats === n }}
                  style={[styles.size, seats === n && styles.optionOn]}
                >
                  <Text style={[styles.sizeText, seats === n && styles.onText]}>{n}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {props.error && <Text style={styles.error}>{props.error}</Text>}

          <Pressable
            onPress={() =>
              props.onCreate({ name: name.trim() || fallback, visibility, players: seats })
            }
            disabled={props.busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.create, pressed && styles.pressed]}
          >
            {props.busy ? (
              <ActivityIndicator color={color.ink} />
            ) : (
              <Text style={styles.createText}>Create room</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: '#14151B',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: space.lg,
    gap: space.sm,
  },
  title: { color: color.text, fontFamily: font.uiBold, fontSize: 19, marginBottom: space.xs },
  label: {
    color: color.textMuted,
    fontFamily: font.uiBold,
    fontSize: 11,
    letterSpacing: 1.5,
    marginTop: space.sm,
  },
  input: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    color: color.text,
    paddingHorizontal: space.md,
    fontFamily: font.ui,
    fontSize: 15,
  },
  row: { flexDirection: 'row', gap: space.sm },
  option: {
    flex: 1,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    alignItems: 'center',
    gap: 3,
  },
  optionOn: { backgroundColor: color.volt },
  optionTitle: { color: color.text, fontFamily: font.uiBold, fontSize: 15 },
  optionHint: { color: color.textMuted, fontFamily: font.ui, fontSize: 11, textAlign: 'center' },
  onText: { color: '#412402' },
  size: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeText: { color: color.text, fontFamily: font.display, fontSize: 18 },
  error: { color: color.volt, fontFamily: font.ui, fontSize: 14, textAlign: 'center' },
  create: {
    height: 56,
    marginTop: space.md,
    borderRadius: 18,
    backgroundColor: color.volt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createText: { color: color.ink, fontFamily: font.uiBold, fontSize: 17 },
  pressed: { opacity: 0.7 },
});
