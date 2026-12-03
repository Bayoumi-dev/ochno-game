import type { Emote } from '@ochno/protocol';

/** What each reaction is called, for screen readers. */
export const EMOTE_NAME: Record<Emote, string> = {
  laugh: 'Laugh',
  love: 'Love',
  wow: 'Wow',
  cry: 'Cry',
  angry: 'Angry',
  clap: 'Clap',
  fire: 'Fire',
  cool: 'Cool',
};

/** How long a reaction stays up: long enough for the face to act it out once. */
export const EMOTE_SHOW_MS = 2400;
