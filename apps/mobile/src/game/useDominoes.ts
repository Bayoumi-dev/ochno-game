import type { DominoEvent, DominoView, Tile } from '@ochno/dominoes';
import { useEffect, useRef, useState } from 'react';

import type { SoundId } from '@/feel/feedback';
import { giveFeedback, playSound } from '@/feel/sound';

import type { DominoClient, DominoMove } from './dominoClient';

/** How long a word stays up over a player. */
const SHOUT_MS = 1500;
/** When a tile that flies in lands, after it's played. */
const LANDS_AFTER_MS = 250;
/** The round's first tile waits for the deal. */
export const OPENING_DELAY_MS = 900;

export type LastPlay = { tile: Tile; playerId: string; opening: boolean; n: number };

export type DominoGame = {
  view: DominoView | null;
  /** The latest tile played. */
  lastPlay: LastPlay | null;
  /** Goes up with every deal. */
  deal: number;
  clock: { playerId: string; deadline: number; totalMs: number } | null;
  /** Between rounds: when (Date.now() ms) the next one is dealt. */
  nextRoundAt: number | null;
  /** Words over players right now: "Pass", "+10". */
  shouts: Record<string, { text: string; n: number }>;
  error: string | null;
  /** Latest thing that happened, in words (for screen readers). */
  announcement: string | null;
  send: (move: DominoMove) => void;
};

const CLACKS: readonly SoundId[] = ['domino1', 'domino2', 'domino3'];

/** The sound and buzz of what happened; tiles clack as they land. */
function feedback(events: DominoEvent[], me: string | null) {
  for (const e of events) {
    switch (e.type) {
      case 'roundStarted':
        giveFeedback({ sounds: ['dominoShuffle'], haptic: 'light' });
        break;
      case 'played': {
        const wait = LANDS_AFTER_MS + (e.opening ? OPENING_DELAY_MS : 0);
        setTimeout(() => {
          playSound(CLACKS[Math.floor(Math.random() * CLACKS.length)]!);
          giveFeedback({
            sounds: e.points > 0 ? ['turn'] : [],
            haptic: e.playerId === me ? 'medium' : 'light',
          });
        }, wait);
        break;
      }
      case 'drew':
        giveFeedback({ sounds: ['dominoDraw'], haptic: e.playerId === me ? 'light' : null });
        break;
      case 'passed':
        giveFeedback({ sounds: ['dominoPass'], haptic: e.playerId === me ? 'medium' : null });
        break;
      case 'roundWon':
        setTimeout(() => {
          giveFeedback({
            sounds: [e.playerId === me ? 'win' : 'roundEnd'],
            haptic: e.playerId === me ? 'success' : null,
          });
        }, 900);
        break;
      default:
        break;
    }
  }
}

function inWords(events: DominoEvent[], me: string | null, nameOf: (id: string) => string) {
  let text: string | null = null;
  for (const e of events) {
    if (e.type === 'played') {
      const who = e.playerId === me ? 'You' : nameOf(e.playerId);
      text = `${who} played ${[...e.tile].join(' ')}`;
      if (e.points) text += ` for ${e.points} points`;
    } else if (e.type === 'passed') {
      text = `${e.playerId === me ? 'You pass' : `${nameOf(e.playerId)} passes`}`;
    } else if (e.type === 'drew' && e.playerId !== me) {
      text = `${nameOf(e.playerId)} drew a tile`;
    } else if (e.type === 'playerLeft') {
      text = `${nameOf(e.playerId)} left`;
    }
  }
  return text;
}

/** Runs a domino match from a client (bots on the phone, or the server) for the screen. */
export function useDominoes(client: DominoClient | null, me: string | null): DominoGame {
  const [state, setState] = useState<Omit<DominoGame, 'send'>>({
    view: null,
    lastPlay: null,
    deal: 0,
    clock: null,
    nextRoundAt: null,
    shouts: {},
    error: null,
    announcement: null,
  });
  const counter = useRef(0);

  useEffect(() => {
    if (!client) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const shout = (playerId: string, text: string) => {
      const n = ++counter.current;
      setState((s) => ({ ...s, shouts: { ...s.shouts, [playerId]: { text, n } } }));
      const timer = setTimeout(() => {
        timers.delete(timer);
        setState((s) => {
          if (s.shouts[playerId]?.n !== n) return s;
          const { [playerId]: _gone, ...rest } = s.shouts;
          return { ...s, shouts: rest };
        });
      }, SHOUT_MS);
      timers.add(timer);
    };
    client.start({
      onUpdate: ({ view, events, clock, nextRoundInMs }) => {
        const now = Date.now();
        feedback(events, me);
        const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? 'Someone';
        const played = events.findLast((e) => e.type === 'played');
        const dealt = events.some((e) => e.type === 'roundStarted');
        const n = ++counter.current;
        setState((s) => ({
          ...s,
          view,
          deal: dealt || s.deal === 0 ? s.deal + 1 : s.deal,
          lastPlay:
            played?.type === 'played'
              ? { tile: played.tile, playerId: played.playerId, opening: played.opening, n }
              : s.lastPlay,
          clock: clock
            ? { playerId: clock.playerId, deadline: now + clock.msLeft, totalMs: clock.totalMs }
            : null,
          nextRoundAt: nextRoundInMs === null ? null : now + nextRoundInMs,
          error: null,
          announcement: inWords(events, me, nameOf) ?? s.announcement,
        }));
        for (const e of events) {
          if (e.type === 'passed') shout(e.playerId, 'Pass');
          else if (e.type === 'played' && e.points) shout(e.playerId, `+${e.points}`);
        }
      },
      onError: (error) => setState((s) => ({ ...s, error: error.message })),
    });
    return () => {
      timers.forEach(clearTimeout);
      client.dispose();
    };
  }, [client, me]);

  return { ...state, send: (move) => client?.send(move) };
}
