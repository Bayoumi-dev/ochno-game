import {
  createDeck,
  SUITS,
  type Card as CardModel,
  type NumberValue,
  type Suit,
} from '@ochno/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { color, font, radius, space } from '@/design/tokens';

const GUTTER = space.md;
const GAP = space.sm + 2;

/** The cards exactly as laid out on page 1 of the design PDF. */
const NUMBERS: CardModel[] = ([0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as NumberValue[]).map((value) => ({
  id: `sheet-${value}`,
  kind: 'number',
  suit: SUITS[value % 4] as Suit,
  value,
}));

const ACTIONS: CardModel[] = [
  { id: 'a1', kind: 'skip', suit: 'ember' },
  { id: 'a2', kind: 'reverse', suit: 'tide' },
  { id: 'a3', kind: 'drawTwo', suit: 'moss' },
  { id: 'a4', kind: 'skip', suit: 'volt' },
  { id: 'a5', kind: 'reverse', suit: 'moss' },
  { id: 'a6', kind: 'drawTwo', suit: 'tide' },
];

const WILDS: (CardModel | undefined)[] = [
  { id: 'w1', kind: 'wild' },
  { id: 'w2', kind: 'wildDrawFour' },
  undefined, // card back
];

/** Every distinct face in the deck: 13 per suit plus the two wilds. */
const ALL_FACES: CardModel[] = (() => {
  const seen = new Set<string>();
  return createDeck().filter((c) => {
    const key = c.id.replace(/-\d+$/, '');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
})();

type View_ = 'sheet' | 'all' | 'sizes';

/** Development screen: compare the card components with the design PDF. */
export default function CardGallery() {
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<View_>('sheet');
  const cols = width > 600 ? 5 : 3;
  const cardWidth = Math.floor((width - GUTTER * 2 - GAP * (cols - 1)) / cols);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={12}>
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title}>Card gallery</Text>
      </View>
      <View style={styles.tabs}>
        {(['sheet', 'all', 'sizes'] as const).map((t) => (
          <Pressable
            key={t}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {{ sheet: 'Design sheet', all: `All ${ALL_FACES.length} faces`, sizes: 'Sizes' }[t]}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'sheet' && (
          <>
            <Section title="NUMBERS" subtitle="0–9 in every suit">
              <Grid cards={NUMBERS} width={cardWidth} />
            </Section>
            <Section title="ACTIONS" subtitle="Skip · Reverse · Draw two">
              <Grid cards={ACTIONS} width={cardWidth} />
            </Section>
            <Section title="WILDS" subtitle="and card back">
              <Grid cards={WILDS} width={cardWidth} />
            </Section>
          </>
        )}

        {tab === 'all' &&
          SUITS.map((suit) => (
            <Section key={suit} title={suit.toUpperCase()} subtitle="13 faces">
              <Grid
                cards={ALL_FACES.filter((c) => 'suit' in c && c.suit === suit)}
                width={cardWidth}
              />
            </Section>
          ))}
        {tab === 'all' && (
          <Section title="WILDS" subtitle="2 faces + back">
            <Grid cards={WILDS} width={cardWidth} />
          </Section>
        )}

        {tab === 'sizes' && (
          <Section title="SIZES" subtitle="Table, hand and opponent sizes">
            <View style={[styles.grid, { alignItems: 'flex-end' }]}>
              {[180, 120, 84, 56, 40].map((w) => (
                <Card key={w} card={NUMBERS[7]} width={w} />
              ))}
            </View>
            <View style={[styles.grid, { alignItems: 'flex-end', marginTop: GAP }]}>
              {[180, 120, 84, 56, 40].map((w) => (
                <Card key={w} card={ACTIONS[1]} width={w} />
              ))}
            </View>
          </Section>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        {title}
        <Text style={styles.sectionSubtitle}>{`   ${subtitle}`}</Text>
      </Text>
      {children}
    </View>
  );
}

function Grid({ cards, width }: { cards: (CardModel | undefined)[]; width: number }) {
  return (
    <View style={styles.grid}>
      {cards.map((card, i) => (
        <Card key={card?.id ?? `back-${i}`} card={card} width={width} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: GUTTER,
    paddingVertical: space.sm,
  },
  back: { color: color.textMuted, fontFamily: font.ui, fontSize: 16 },
  title: { color: color.text, fontFamily: font.uiBold, fontSize: 20 },
  tabs: { flexDirection: 'row', gap: space.sm, paddingHorizontal: GUTTER, paddingBottom: space.sm },
  tab: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: color.surface,
  },
  tabActive: { backgroundColor: color.cream },
  tabText: { color: color.textMuted, fontFamily: font.uiBold, fontSize: 13 },
  tabTextActive: { color: color.ink },
  content: { padding: GUTTER, paddingBottom: space.xl * 2 },
  section: { marginBottom: space.lg },
  sectionTitle: {
    color: color.text,
    fontFamily: font.uiBold,
    fontSize: 13,
    letterSpacing: 2,
    marginBottom: space.md,
  },
  sectionSubtitle: { color: color.textMuted, fontFamily: font.ui, letterSpacing: 0.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
});
