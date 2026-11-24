import {
  cardGlyph,
  cardLabel,
  cardName,
  suitName,
  type GameEvent,
  type PlayerView,
} from '@ochno/engine';

/** What the top card asks for, e.g. { lead: 'Match', emphasis: 'Tide or a 7' }. */
export function matchHint(view: PlayerView): { lead: string; emphasis: string } {
  if (view.pendingDraw > 0) {
    const stack = view.topCard.kind === 'drawTwo' ? '+2 or +4' : '+4';
    return { lead: `Stack a ${stack} or draw`, emphasis: String(view.pendingDraw) };
  }
  const suit = suitName(view.currentSuit);
  const top = view.topCard;
  if (top.kind === 'wild' || top.kind === 'wildDrawFour') return { lead: 'Match', emphasis: suit };
  const other = top.kind === 'number' ? `a ${cardGlyph(top)}` : cardName(top);
  return { lead: 'Match', emphasis: `${suit} or ${other}` };
}

export function playerName(view: PlayerView, id: string): string {
  if (id === view.you) return 'You';
  return view.players.find((p) => p.id === id)?.name ?? 'Someone';
}

/** The line under the table telling the player what to do. */
export function turnPrompt(view: PlayerView): { strong: string; rest: string } {
  if (view.status !== 'playing') return { strong: 'Round over', rest: '' };
  if (view.turnPlayerId !== view.you) {
    return { strong: `${playerName(view, view.turnPlayerId)}'s turn`, rest: '' };
  }
  if (view.drawnCardId) return { strong: 'Your turn', rest: ' · play the card you drew, or pass' };
  if (view.pendingDraw > 0 && view.playableCardIds.length === 0) {
    return { strong: 'Your turn', rest: ` · draw ${view.pendingDraw}` };
  }
  if (view.playableCardIds.length === 0)
    return { strong: 'Your turn', rest: ' · nothing to play, draw' };
  return { strong: 'Your turn', rest: ' · tap a card, then play' };
}

/**
 * A short sentence for an event, shown under the table and read by TalkBack.
 * Returns null for events that need no words (the table already shows them).
 */
export function describeEvent(event: GameEvent, view: PlayerView): string | null {
  const who = (id: string) => playerName(view, id);
  const you = (id: string) => id === view.you;
  switch (event.type) {
    case 'cardPlayed': {
      const suit = event.chosenSuit ? ` and picked ${suitName(event.chosenSuit)}` : '';
      return `${who(event.playerId)} played ${cardLabel(event.card)}${suit}.`;
    }
    case 'cardsDrawn':
      if (event.reason === 'draw' && !you(event.playerId))
        return `${who(event.playerId)} drew ${plural(event.count)}.`;
      if (event.reason === 'draw') return null;
      return you(event.playerId)
        ? `You draw ${plural(event.count)}.`
        : `${who(event.playerId)} draws ${plural(event.count)}.`;
    case 'turnSkipped':
      return you(event.playerId) ? 'You were skipped.' : `${who(event.playerId)} was skipped.`;
    case 'directionChanged':
      return event.direction === 1 ? 'Play goes clockwise.' : 'Play goes counter-clockwise.';
    case 'ochnoCalled':
      return `${who(event.playerId)} called Ochno!`;
    case 'ochnoCaught':
      return you(event.targetId)
        ? `${who(event.playerId)} caught you! Draw 2.`
        : `${who(event.playerId)} caught ${who(event.targetId)}!`;
    case 'deckReshuffled':
      return 'Discard pile shuffled into the deck.';
    case 'roundWon':
      return `${you(event.playerId) ? 'You win' : `${who(event.playerId)} wins`} the round, +${event.points} points.`;
    case 'matchWon':
      return `${you(event.playerId) ? 'You win' : `${who(event.playerId)} wins`} the match!`;
    default:
      return null;
  }
}

function plural(n: number) {
  return n === 1 ? '1 card' : `${n} cards`;
}

/** Seat order starting after `you`, i.e. the order opponents take their turns. */
export function opponentsInOrder(view: PlayerView) {
  const i = view.players.findIndex((p) => p.id === view.you);
  if (i < 0) return view.players;
  return [...view.players.slice(i + 1), ...view.players.slice(0, i)];
}
