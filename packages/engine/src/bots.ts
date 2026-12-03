import type { Action } from './state';
import { isWild, SUITS, type Card, type Suit } from './types';
import type { PlayerSummary, PlayerView } from './view';

export type BotLevel = 'easy' | 'normal' | 'hard';

type Tuning = {
  /** Chance of calling "Ochno!" before playing the second-to-last card. */
  callChance: number;
  /** Chance of catching an opponent who forgot to call. */
  catchChance: number;
};

const TUNING: Record<BotLevel, Tuning> = {
  easy: { callChance: 0.75, catchChance: 0.3 },
  normal: { callChance: 0.95, catchChance: 0.7 },
  hard: { callChance: 1, catchChance: 1 },
};

/**
 * Picks a bot's next action from its own PlayerView, so bots can't see hidden cards.
 * Returns null when the bot has nothing to do right now.
 * `random` must return floats in [0, 1); pass a seeded one for repeatable games.
 */
export function chooseBotAction(
  view: PlayerView,
  level: BotLevel,
  random: () => number,
): Action | null {
  const me = view.you;
  if (view.status !== 'playing' || !me) return null;
  const tuning = TUNING[level];

  // Catch anyone who forgot to call, even off-turn.
  const target = view.players.find((p) => p.catchable && p.id !== me);
  if (target && random() < tuning.catchChance) {
    return { type: 'catchOchno', playerId: me, targetId: target.id };
  }

  if (view.turnPlayerId !== me) return null;

  const self = view.players.find((p) => p.id === me)!;
  if (
    view.hand.length === 2 &&
    view.playableCardIds.length > 0 &&
    !self.calledOchno &&
    random() < tuning.callChance
  ) {
    return { type: 'callOchno', playerId: me };
  }

  const playable = view.hand.filter((c) => view.playableCardIds.includes(c.id));
  if (playable.length === 0) {
    return view.drawnCardId ? { type: 'pass', playerId: me } : { type: 'draw', playerId: me };
  }

  const card = level === 'easy' ? pick(playable, random) : bestCard(view, playable, level, random);
  return isWild(card)
    ? {
        type: 'play',
        playerId: me,
        cardId: card.id,
        chosenSuit: chooseSuit(view, card, level, random),
      }
    : { type: 'play', playerId: me, cardId: card.id };
}

function bestCard(view: PlayerView, playable: Card[], level: BotLevel, random: () => number): Card {
  const next = nextPlayer(view);
  const threatened = next.cardCount <= 2;
  const counts = suitCounts(view.hand);
  const handSize = view.hand.length;

  let best = playable[0]!;
  let bestScore = -Infinity;
  for (const card of playable) {
    let score = random() * 0.5; // tie-break

    if (card.kind === 'number') score += 10 + card.value * 0.3;
    else if (!isWild(card)) score += 13;

    if (!isWild(card)) score += counts[card.suit] * 2;

    if (card.kind === 'wild') score += handSize <= 2 ? 12 : level === 'hard' ? -6 : 0;
    if (card.kind === 'wildDrawFour') score += handSize <= 2 ? 12 : level === 'hard' ? -10 : -4;

    if (threatened) {
      if (card.kind === 'skip' || card.kind === 'drawTwo') score += 15;
      if (card.kind === 'wildDrawFour') score += level === 'hard' ? 30 : 18;
      if (card.kind === 'reverse' && view.players.filter((p) => !p.left).length > 2) score += 8;
    }

    if (score > bestScore) {
      bestScore = score;
      best = card;
    }
  }
  return best;
}

function chooseSuit(view: PlayerView, played: Card, level: BotLevel, random: () => number): Suit {
  if (level === 'easy') return pick(SUITS, random);
  const counts = suitCounts(view.hand.filter((c) => c.id !== played.id));
  let best: Suit = pick(SUITS, random);
  for (const suit of SUITS) if (counts[suit] > counts[best]) best = suit;
  return best;
}

/** The player after the one on turn, skipping players who left. */
function nextPlayer(view: PlayerView): PlayerSummary {
  const n = view.players.length;
  let seat = view.players.findIndex((p) => p.id === view.turnPlayerId);
  for (let i = 0; i < n; i++) {
    seat = (((seat + view.direction) % n) + n) % n;
    if (!view.players[seat]!.left) break;
  }
  return view.players[seat]!;
}

function suitCounts(hand: readonly Card[]): Record<Suit, number> {
  const counts: Record<Suit, number> = { ember: 0, tide: 0, moss: 0, volt: 0 };
  for (const c of hand) if (!isWild(c)) counts[c.suit]++;
  return counts;
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)]!;
}
