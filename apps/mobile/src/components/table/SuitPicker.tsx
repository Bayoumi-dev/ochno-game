import {
  isWild,
  SUIT_SHAPE,
  suitName,
  SUITS,
  type Card as CardModel,
  type Suit,
} from '@ochno/engine';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';

import { Card } from '@/components/card';
import { ShapePath } from '@/design/shapes';
import {
  CONTENT_MAX_WIDTH,
  color,
  font,
  radius,
  space,
  suitColor,
  suitPalette,
} from '@/design/tokens';

type Props = {
  card: CardModel | null;
  hand: CardModel[];
  /** e.g. "Omar has 1 card. Choose wisely." */
  subtitle: string;
  onChoose: (suit: Suit) => void;
  onCancel: () => void;
};

/** Bottom sheet shown after playing a wild: pick the suit everyone must match next. */
export function SuitPicker({ card, hand, subtitle, onChoose, onCancel }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={card !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      {card && (
        <SuitPickerBody
          key={card.id}
          card={card}
          hand={hand}
          subtitle={subtitle}
          bottomInset={insets.bottom}
          onChoose={onChoose}
          onCancel={onCancel}
        />
      )}
    </Modal>
  );
}

function SuitPickerBody({
  card,
  hand,
  subtitle,
  bottomInset,
  onChoose,
  onCancel,
}: Omit<Props, 'card'> & { card: CardModel; bottomInset: number }) {
  const counts = countSuits(hand.filter((c) => c.id !== card.id));
  const best = SUITS.reduce((a, b) => (counts[b] > counts[a] ? b : a));
  const [suit, setSuit] = useState<Suit>(best);

  return (
    <View style={styles.backdrop}>
      <Pressable
        style={styles.cardArea}
        onPress={onCancel}
        accessibilityLabel="Cancel"
        accessibilityRole="button"
      >
        <View style={styles.tilted}>
          <Card card={card} width={170} />
        </View>
      </Pressable>

      <View style={[styles.sheet, { paddingBottom: bottomInset + space.lg }]}>
        <View style={styles.handle} />
        <Text style={styles.title} accessibilityRole="header">
          Pick the next suit
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>

        <View style={styles.grid} accessibilityRole="radiogroup">
          {SUITS.map((s) => {
            const p = suitPalette[s];
            const selected = s === suit;
            // White reads poorly on Volt's yellow tile, so text and shape go dark there.
            const ink = s === 'volt' ? color.ink : p.glyph;
            return (
              <Pressable
                key={s}
                onPress={() => setSuit(s)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`${suitName(s)}, ${counts[s]} in your hand`}
                style={[styles.tileRing, selected && { borderColor: p.bandLabel }]}
              >
                <View style={[styles.tile, { backgroundColor: p.body }]}>
                  <Svg width={40} height={40}>
                    <ShapePath
                      shape={SUIT_SHAPE[s]}
                      cx={20}
                      cy={20}
                      size={SUIT_SHAPE[s] === 'diamond' ? 36 : 32}
                      fill={ink}
                    />
                  </Svg>
                  <View style={styles.tileText}>
                    <Text
                      style={[styles.tileName, { color: ink }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {suitName(s)}
                    </Text>
                    <Text
                      style={[styles.tileCount, { color: ink }]}
                    >{`${counts[s]} in your\nhand`}</Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => onChoose(suit)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.confirm, pressed && styles.pressed]}
        >
          <View style={[styles.dot, { backgroundColor: suitColor[suit] }]} />
          <Text style={styles.confirmText}>{`Play as ${suitName(suit)}`}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function countSuits(hand: CardModel[]): Record<Suit, number> {
  const counts: Record<Suit, number> = { ember: 0, tide: 0, moss: 0, volt: 0 };
  for (const c of hand) if (!isWild(c)) counts[c.suit]++;
  return counts;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(8, 8, 12, 0.82)' },
  cardArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tilted: { transform: [{ rotate: '-8deg' }] },
  sheet: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: color.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#3A3B44',
    marginBottom: space.lg,
  },
  title: { color: color.text, fontFamily: font.uiBold, fontSize: 30, letterSpacing: -0.5 },
  subtitle: { color: color.textMuted, fontFamily: font.ui, fontSize: 15, marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: space.lg },
  tileRing: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: 'transparent',
    padding: 3,
  },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    paddingHorizontal: space.md,
    paddingVertical: 18,
  },
  tileText: { flex: 1 },
  tileName: { fontFamily: font.uiBold, fontSize: 22 },
  tileCount: { fontFamily: font.ui, fontSize: 13, opacity: 0.85 },
  confirm: {
    marginTop: space.lg,
    height: 60,
    borderRadius: radius.lg,
    backgroundColor: color.cream,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  pressed: { opacity: 0.85 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  confirmText: { color: color.ink, fontFamily: font.uiBold, fontSize: 18 },
});
