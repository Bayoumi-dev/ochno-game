import type { GameEvent, PlayerId } from '@ochno/engine';

export type SoundId =
  | 'play'
  | 'draw'
  | 'deal'
  | 'turn'
  | 'ochno'
  | 'catch'
  | 'win'
  | 'roundEnd'
  | 'emote'
  | 'error'
  | 'tick'
  | 'domino1'
  | 'domino2'
  | 'domino3'
  | 'dominoDraw'
  | 'dominoPass'
  | 'dominoShuffle';

/** From weakest to strongest; one update plays only the strongest. */
export const HAPTICS = ['selection', 'light', 'medium', 'heavy', 'success', 'error'] as const;
export type HapticKind = (typeof HAPTICS)[number];

export type Feedback = { sounds: SoundId[]; haptic: HapticKind | null };

/** At most this many sounds per update, so a busy update doesn't turn into noise. */
const MAX_SOUNDS = 2;

/**
 * The sounds and vibration for what just happened, from your point of view.
 * Your own plays already got feedback when you tapped (`playedByYou`), so they
 * don't buzz twice.
 */
export function feedbackFor(
  events: readonly GameEvent[],
  you: PlayerId | null,
  playedByYou: ReadonlySet<string> = new Set(),
): Feedback {
  const sounds: SoundId[] = [];
  let haptic: HapticKind | null = null;
  const sound = (id: SoundId) => {
    if (!sounds.includes(id)) sounds.push(id);
  };
  const buzz = (kind: HapticKind) => {
    if (haptic === null || HAPTICS.indexOf(kind) > HAPTICS.indexOf(haptic)) haptic = kind;
  };

  for (const e of events) {
    switch (e.type) {
      case 'roundStarted':
        sound('deal');
        break;
      case 'cardPlayed':
        if (e.playerId === you && playedByYou.has(e.card.id)) break;
        sound('play');
        if (e.playerId === you) buzz('light');
        break;
      case 'cardsDrawn':
        sound('draw');
        if (e.playerId === you) buzz(e.reason === 'draw' ? 'selection' : 'medium');
        break;
      case 'turnStarted':
        if (e.playerId === you) {
          sound('turn');
          buzz('light');
        }
        break;
      case 'ochnoCalled':
        sound('ochno');
        if (e.playerId === you) buzz('heavy');
        break;
      case 'ochnoCaught':
        sound('catch');
        if (e.targetId === you) buzz('error');
        else if (e.playerId === you) buzz('success');
        break;
      case 'roundWon':
      case 'matchWon':
        if (e.playerId === you) {
          sound('win');
          buzz('success');
        } else {
          sound('roundEnd');
        }
        break;
      default:
        break;
    }
  }

  // The end of a round says it all.
  const finale = sounds.find((s) => s === 'win' || s === 'roundEnd');
  const picked = finale ? [finale] : sounds.slice(-MAX_SOUNDS);
  return { sounds: picked, haptic };
}
