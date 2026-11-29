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
import { BackLink } from '@/components/ui';

const GUTTER = space.md;
const GAP = space.sm + 2;

/** The cards as laid out on the approved card sheet. */
const SHEET: (CardModel | undefined)[] = [
  { id: 's1', kind: 'number', suit: 'ember', value: 7 },
  { id: 's2', kind: 'number', suit: 'tide', value: 5 },
  { id: 's3', kind: 'skip', suit: 'moss' },
  { id: 's4', kind: 'reverse', suit: 'volt' },
  { id: 's5', kind: 'drawTwo', suit: 'tide' },
  { id: 's6', kind: 'wild' },
  { id: 's7', kind: 'wildDrawFour' },
  undefined, // card back
];

/** A hand as it fans out on the table: only the left part of each card shows. */
const HAND: CardModel[] = [
  { id: 'h1', kind: 'number', suit: 'ember', value: 4 },
  { id: 'h2', kind: 'number', suit: 'ember', value: 5 },
  { id: 'h3', kind: 'number', suit: 'moss', value: 3 },
  { id: 'h4', kind: 'number', suit: 'moss', value: 7 },
  { id: 'h5', kind: 'skip', suit: 'moss' },
  { id: 'h6', kind: 'number', suit: 'tide', value: 3 },
  { id: 'h7', kind: 'reverse', suit: 'tide' },
  { id: 'h8', kind: 'number', suit: 'tide', value: 6 },
  { id: 'h9', kind: 'drawTwo', suit: 'volt' },
  { id: 'h10', kind: 'number', suit: 'volt', value: 9 },
  { id: 'h11', kind: 'wildDrawFour' },
  { id: 'h12', kind: 'wild' },
];

/** Every number, cycling through the suits. */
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

type View_ = 'sheet' | 'all' | 'hand' | 'sizes';

/** Development screen: compare the card components with the approved card sheet. */
export default function CardGallery() {
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<View_>('sheet');
  const cols = width > 600 ? 5 : 3;
  const cardWidth = Math.floor((width - GUTTER * 2 - GAP * (cols - 1)) / cols);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <BackLink onPress={() => router.back()} />
        <Text style={styles.title}>Card gallery</Text>
      </View>
      <View style={styles.tabs}>
        {(['sheet', 'all', 'hand', 'sizes'] as const).map((t) => (
          <Pressable
            key={t}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {
                {
                  sheet: 'Sheet',
                  all: `All ${ALL_FACES.length}`,
                  hand: 'Hand',
                  sizes: 'Sizes',
                }[t]
              }
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'sheet' && (
          <>
            <Section title="THE CARDS" subtitle="as on the card sheet">
              <Grid cards={SHEET} width={cardWidth} />
            </Section>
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

        {tab === 'hand' && (
          <>
            <Section title="IN YOUR HAND" subtitle="30% of each card showing">
              <Fan cards={HAND} width={92} spacing={30} />
            </Section>
            <Section title="ROOMY HAND" subtitle="fewer cards">
              <Fan cards={HAND.slice(0, 5)} width={92} spacing={64} />
            </Section>
            <Section title="TABLET HAND" subtitle="124 dp cards">
              <Fan cards={HAND} width={124} spacing={40} />
            </Section>
          </>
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

function Fan({ cards, width, spacing }: { cards: CardModel[]; width: number; spacing: number }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={{ width: width + spacing * (cards.length - 1), height: width * 1.4 + space.sm }}>
        {cards.map((card, i) => (
          <View key={card.id} style={[styles.fanCard, { left: i * spacing }]}>
            <Card card={card} width={width} />
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fanCard: { position: 'absolute', top: 0 },
  screen: { flex: 1, backgroundColor: color.ink },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: GUTTER,
    paddingVertical: space.sm,
  },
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
