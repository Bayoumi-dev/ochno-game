import type { Suit } from '@ochno/engine';

/** Suit colours from the Ochno card system (the approved "simple" card sheet). */
export const suitColor: Record<Suit, string> = {
  ember: '#E8452B',
  tide: '#2A62E0',
  moss: '#1E9A5F',
  volt: '#F5B915',
};

/** Surface and text colours, sampled from the design PDF. */
export const color = {
  ink: '#0E0F14',
  surface: '#1B1C22',
  surfaceRaised: '#25262E',
  cream: '#F6F5EC',
  text: '#F6F5EC',
  textMuted: '#9A9BA6',
  white: '#FFFFFF',
  ...suitColor,
} as const;

/** Colours used on card faces. */
export const cardColor = {
  /** The light rim around every card. */
  border: '#EEF0F2',
  /** Hard drop shadow under every card. */
  shadow: 'rgba(0, 0, 0, 0.35)',
  /** Numerals and icons on every face. */
  glyph: '#FFFFFF',
  wildBody: '#1C2026',
  backBody: '#1C2026',
  /** Outline for small card backs drawn outside the card components. */
  backRing: '#3A3F47',
  wordmark: '#F1EFE8',
} as const;

export type SuitPalette = {
  /** Card body. */
  body: string;
  /** Numerals, index and icons. */
  glyph: string;
  /** The translucent suit shape behind the centre numeral. */
  tint: string;
  /** A lighter accent of the suit, for selection rings and labels on dark surfaces. */
  bandLabel: string;
};

export const suitPalette: Record<Suit, SuitPalette> = {
  ember: {
    body: suitColor.ember,
    glyph: cardColor.glyph,
    tint: 'rgba(255, 255, 255, 0.22)',
    bandLabel: '#F08A76',
  },
  tide: {
    body: suitColor.tide,
    glyph: cardColor.glyph,
    tint: 'rgba(255, 255, 255, 0.22)',
    bandLabel: '#7FA1F0',
  },
  moss: {
    body: suitColor.moss,
    glyph: cardColor.glyph,
    tint: 'rgba(255, 255, 255, 0.22)',
    bandLabel: '#6CC79A',
  },
  volt: {
    body: suitColor.volt,
    glyph: cardColor.glyph,
    // Volt is light already, so its shape needs a stronger tint to show.
    tint: 'rgba(255, 255, 255, 0.35)',
    bandLabel: '#F9D466',
  },
};

/**
 * Font families, loaded in the root layout.
 * Placeholders chosen to match the PDF until the designer's real fonts arrive.
 */
export const font = {
  /** Heavy display face for card numerals and glyphs. */
  display: 'ArchivoBlack_400Regular',
  ui: 'SpaceGrotesk_500Medium',
  uiBold: 'SpaceGrotesk_700Bold',
} as const;

/** Avatar colour for each seat, so a player looks the same on every phone at the table. */
export const SEAT_COLORS = [
  suitColor.ember,
  suitColor.volt,
  suitColor.moss,
  suitColor.tide,
] as const;

export function seatColor(seat: number): string {
  return SEAT_COLORS[((seat % SEAT_COLORS.length) + SEAT_COLORS.length) % SEAT_COLORS.length]!;
}

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 } as const;

/** Cards are 5:7. */
export const CARD_ASPECT = 7 / 5;

/** Menus, forms and sheets stop growing here, so tablets get a readable column. */
export const CONTENT_MAX_WIDTH = 560;

/** The narrower screen side from which we lay out for tablets and unfolded foldables. */
export const LARGE_SCREEN_DP = 600;
