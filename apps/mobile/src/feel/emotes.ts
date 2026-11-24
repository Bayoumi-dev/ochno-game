import type { Emote } from '@ochno/protocol';

/** How each preset reaction looks in a bubble. */
export const EMOTE_TEXT: Record<Emote, string> = {
  nice: '👍 Nice!',
  gg: '🤝 GG',
  oops: '😬 Oops',
  hurry: '⏳ Your go!',
  wow: '😮 Wow',
  haha: '😂 Haha',
};

/** How long a bubble stays up. */
export const EMOTE_SHOW_MS = 2500;
