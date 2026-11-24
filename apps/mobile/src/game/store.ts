import { isWild, type Card, type GameEvent, type PlayerView, type Suit } from '@ochno/engine';
import { AccessibilityInfo } from 'react-native';
import { create } from 'zustand';

import type { TurnClock } from '@ochno/protocol';

import type { Shake } from '@/components/table/Hand';
import { choreograph, FLIGHT_MS } from '@/feel/choreography';
import { feedbackFor } from '@/feel/feedback';
import { clearFlights, launch, launchFromHand, release } from '@/feel/flights';
import { giveFeedback } from '@/feel/sound';

import type { GameClient, Move } from './client';
import { describeEvent } from './text';

/** How many recently played cards to keep for the messy discard-pile look. */
const DISCARD_HISTORY = 4;

/**
 * A card you played. It's claimed at once (so a fast second tap can't start another play),
 * hidden from your hand once its flight is in the air, and sent with it.
 */
type PendingPlay = { card: Card; flightId: number | null; startedAt: number; sent: boolean };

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
  /** Your card in the air (hidden from your hand meanwhile). */
  pending: PendingPlay | null;
  /** A refused card shaking back in your hand. */
  shake: Shake | null;
  /** When newly arrived hand cards appear, as their flights land. */
  enterDelays: Record<string, number>;
  /** When the new top card of the pile appears. */
  landDelay: number;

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

  /** Optimistic play: the card leaves your hand at once; the server confirms or refuses. */
  const startPlay = async (card: Card, chosenSuit?: Suit) => {
    if (get().pending) return;
    const claim: PendingPlay = { card, flightId: null, startedAt: Date.now(), sent: false };
    set({ pending: claim, selectedCardId: null, pendingWildId: null, error: null });
    giveFeedback({ sounds: ['play'], haptic: 'light' });
    // Measure the card while it's still in your hand, then hide it there.
    const flightId = await launchFromHand(card);
    if (get().pending !== claim) {
      // The table was reset meanwhile.
      if (flightId !== null) release(flightId);
      return;
    }
    set({ pending: { ...claim, flightId, startedAt: Date.now(), sent: true } });
    send(
      chosenSuit
        ? { type: 'play', cardId: card.id, chosenSuit }
        : { type: 'play', cardId: card.id },
    );
  };

  /** The server refused your card: it comes back and shakes. */
  const refusePending = () => {
    const pending = get().pending;
    if (!pending?.sent) return;
    if (pending.flightId !== null) release(pending.flightId);
    const n = (get().shake?.n ?? 0) + 1;
    set({ pending: null, shake: { cardId: pending.card.id, n } });
    giveFeedback({ sounds: ['error'], haptic: 'error' });
  };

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

    // Your optimistic play, confirmed: it no longer flies again or buzzes twice.
    let pending = get().pending;
    const flown = new Map<string, number>();
    if (pending?.sent && !view.hand.some((c) => c.id === pending!.card.id)) {
      const remaining = Math.max(0, FLIGHT_MS - (Date.now() - pending.startedAt));
      flown.set(pending.card.id, remaining);
      if (pending.flightId !== null) release(pending.flightId, remaining + 80);
      pending = null;
    }

    const plan = choreograph(events, view, flown);
    void launch(plan.flights);
    giveFeedback(feedbackFor(events, view.you, new Set(flown.keys())));

    const selected = get().selectedCardId;
    set({
      view,
      discardHistory: history,
      announcement,
      lastRoundPoints,
      clock,
      pending,
      enterDelays: plan.handDelays,
      landDelay: plan.discardDelay,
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
    pending: null,
    shake: null,
    enterDelays: {},
    landDelay: 0,

    connect: (client) => {
      get().client?.dispose();
      clearFlights();
      set({
        pending: null,
        shake: null,
        enterDelays: {},
        landDelay: 0,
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
        onError: (e) => {
          refusePending();
          set({ error: e.message });
        },
      });
    },

    leave: () => {
      get().client?.dispose();
      clearFlights();
      set({
        client: null,
        view: null,
        selectedCardId: null,
        pendingWildId: null,
        clock: null,
        pending: null,
      });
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
      void startPlay(card);
    },

    chooseSuit: (suit) => {
      const { view, pendingWildId } = get();
      const card = view?.hand.find((c) => c.id === pendingWildId);
      if (!card) return;
      void startPlay(card, suit);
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
