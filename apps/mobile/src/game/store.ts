import { isWild, type Card, type GameEvent, type PlayerView, type Suit } from '@ochno/engine';
import { AccessibilityInfo } from 'react-native';
import { create } from 'zustand';

import type { TurnClock } from '@ochno/protocol';

import type { GameClient, Move } from './client';
import { describeEvent } from './text';

/** How many recently played cards to keep for the messy discard-pile look. */
const DISCARD_HISTORY = 4;

/** The turn clock on this phone's time: it runs out at `deadline` (Date.now() ms). */
export type LocalClock = { playerId: string; deadline: number; totalMs: number };

function toLocal(clock: TurnClock | null | undefined): LocalClock | null {
  if (!clock) return null;
  return { playerId: clock.playerId, deadline: Date.now() + clock.msLeft, totalMs: clock.totalMs };
}

type GameStore = {
  client: GameClient | null;
  view: PlayerView | null;
  /** Last few cards played, oldest first; the last one is the top card. */
  discardHistory: Card[];
  /** Latest thing that happened, shown under the table. */
  announcement: string | null;
  error: string | null;
  selectedCardId: string | null;
  /** A wild waiting for its suit (the suit picker is open). */
  pendingWildId: string | null;
  /** Points scored in the last finished round. */
  lastRoundPoints: number;
  /** Online only: whose turn clock is running and when it runs out. */
  clock: LocalClock | null;

  connect: (client: GameClient) => void;
  leave: () => void;
  select: (cardId: string) => void;
  playSelected: () => void;
  chooseSuit: (suit: Suit) => void;
  cancelSuit: () => void;
  draw: () => void;
  pass: () => void;
  ochno: () => void;
  nextRound: () => void;
};

export const useGame = create<GameStore>((set, get) => {
  const send = (move: Move) => get().client?.send(move);

  const onUpdate = (view: PlayerView, events: GameEvent[], clock: LocalClock | null) => {
    let history = get().discardHistory;
    let lastRoundPoints = get().lastRoundPoints;
    const said: string[] = [];
    for (const e of events) {
      if (e.type === 'roundWon') lastRoundPoints = e.points;
      if (e.type === 'roundStarted') history = [e.firstCard];
      if (e.type === 'cardPlayed') history = [...history, e.card].slice(-DISCARD_HISTORY);
      const line = describeEvent(e, view);
      if (line) said.push(line);
    }
    if (history.length === 0 || history.at(-1)!.id !== view.topCard.id) history = [view.topCard];

    // One update can hold a few events (a play, then a skip); keep the last two together.
    const announcement = said.length > 0 ? said.slice(-2).join(' ') : get().announcement;
    if (said.length > 0) AccessibilityInfo.announceForAccessibility(said.join(' '));

    const selected = get().selectedCardId;
    set({
      view,
      discardHistory: history,
      announcement,
      lastRoundPoints,
      clock,
      error: null,
      selectedCardId: selected && view.playableCardIds.includes(selected) ? selected : null,
      pendingWildId: view.turnPlayerId === view.you ? get().pendingWildId : null,
    });
  };

  return {
    client: null,
    view: null,
    discardHistory: [],
    announcement: null,
    error: null,
    selectedCardId: null,
    pendingWildId: null,
    lastRoundPoints: 0,
    clock: null,

    connect: (client) => {
      get().client?.dispose();
      set({
        client,
        view: null,
        discardHistory: [],
        announcement: null,
        error: null,
        selectedCardId: null,
        pendingWildId: null,
        lastRoundPoints: 0,
        clock: null,
      });
      client.start({
        onUpdate: ({ view, events, clock }) => onUpdate(view, events, toLocal(clock)),
        onError: (e) => set({ error: e.message }),
      });
    },

    leave: () => {
      get().client?.dispose();
      set({ client: null, view: null, selectedCardId: null, pendingWildId: null, clock: null });
    },

    select: (cardId) => {
      const { view, selectedCardId } = get();
      if (!view || view.turnPlayerId !== view.you) return;
      if (!view.playableCardIds.includes(cardId)) {
        set({ error: "That card doesn't match.", selectedCardId: null });
        return;
      }
      // Tapping the raised card again plays it.
      if (selectedCardId === cardId) get().playSelected();
      else set({ selectedCardId: cardId, error: null });
    },

    playSelected: () => {
      const { view, selectedCardId } = get();
      const card = view?.hand.find((c) => c.id === selectedCardId);
      if (!card) return;
      if (isWild(card)) {
        set({ pendingWildId: card.id });
        return;
      }
      set({ selectedCardId: null });
      send({ type: 'play', cardId: card.id });
    },

    chooseSuit: (suit) => {
      const id = get().pendingWildId;
      if (!id) return;
      set({ pendingWildId: null, selectedCardId: null });
      send({ type: 'play', cardId: id, chosenSuit: suit });
    },

    cancelSuit: () => set({ pendingWildId: null }),
    draw: () => send({ type: 'draw' }),
    pass: () => send({ type: 'pass' }),

    /** The big button: catches someone who forgot, otherwise calls it yourself. */
    ochno: () => {
      const view = get().view;
      if (!view) return;
      const target = view.players.find((p) => p.catchable && p.id !== view.you);
      send(target ? { type: 'catchOchno', targetId: target.id } : { type: 'callOchno' });
    },

    nextRound: () => send({ type: 'nextRound' }),
  };
});
