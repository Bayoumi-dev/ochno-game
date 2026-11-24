import type { Suit } from '@ochno/engine';

/** Suit colours from the Ochno card system. */
export const suitColor: Record<Suit, string> = {
  ember: '#F0441F',
  tide: '#2457E6',
  moss: '#128A64',
  volt: '#FFC21A',
};

/** Surface and text colours. Cream and ink are approximations until confirmed with the designer. */
export const color = {
  ink: '#111216',
  surface: '#1B1C22',
  surfaceRaised: '#25262E',
  cream: '#F4EFE4',
  text: '#F4EFE4',
  textMuted: '#9A9BA6',
  ...suitColor,
} as const;

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 } as const;

/** Cards are 5:7 with a corner radius of 1.05em (relative to the index numeral size). */
export const card = { aspectRatio: 5 / 7 } as const;
