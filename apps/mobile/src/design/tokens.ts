import type { Suit } from '@ochno/engine';

/** Suit colours from the Ochno card system. */
export const suitColor: Record<Suit, string> = {
  ember: '#F0441F',
  tide: '#2457E6',
  moss: '#128A64',
  volt: '#FFC21A',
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
  bezel: color.cream,
  inkBand: '#16171D',
  inkBandMuted: '#8E8E99',
  darkGlyph: '#16171D',
  wildBody: '#1F1F2B',
  wildTile: 'rgba(78, 78, 94, 0.55)',
  backBody: '#14151A',
  backRing: '#3A3B44',
  glyphShadowOnDark: '#000000',
} as const;

export type SuitPalette = {
  /** Card body. */
  body: string;
  /** Numerals, index and icons. Dark on the bright suits, white on the deep ones. */
  glyph: string;
  /** Offset shadow behind the centre glyph. */
  glyphShadow: string;
  /** The large translucent suit shape behind the glyph. */
  overlay: string;
  /** Suit name in the ink band. */
  bandLabel: string;
};

export const suitPalette: Record<Suit, SuitPalette> = {
  ember: {
    body: suitColor.ember,
    glyph: cardColor.darkGlyph,
    glyphShadow: '#A82D0E',
    overlay: 'rgba(0, 0, 0, 0.11)',
    bandLabel: '#E8876A',
  },
  tide: {
    body: suitColor.tide,
    glyph: color.white,
    glyphShadow: '#16348F',
    overlay: 'rgba(255, 255, 255, 0.14)',
    bandLabel: '#8EA8F2',
  },
  moss: {
    body: suitColor.moss,
    glyph: color.white,
    glyphShadow: '#0A5139',
    overlay: 'rgba(255, 255, 255, 0.16)',
    bandLabel: '#5FC7A2',
  },
  volt: {
    body: suitColor.volt,
    glyph: cardColor.darkGlyph,
    glyphShadow: '#C08F0C',
    overlay: 'rgba(0, 0, 0, 0.13)',
    bandLabel: '#E8C25A',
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
