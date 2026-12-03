import type { LudoEvent } from '@ochno/ludo';
import type { LudoView } from '@ochno/protocol';
import { useEffect, useState } from 'react';

import { giveFeedback } from '@/feel/sound';

import type { LudoClient, LudoMove } from './ludoClient';
import { stepsOf } from './ludoClient';

/** Time for each square a token hops (ms); matches the board's animation. */
const STEP_MS = 120;

/**
 * How a token gets to where it is now, in progress values: through `path` (the last one is
 * where it stays), after `delay` ms. `key` changes with every move.
 */
export type ProgressMotion = { key: number; path: number[]; delay: number };

/** A roll; `passed` when it gave no move and the turn went on. */
export type LastRoll = {
  playerId: string;
  value: number;
  n: number;
  at: number;
  passed: boolean;
};

export type LudoGame = {
  view: LudoView | null;
  motions: Record<string, ProgressMotion>;
  lastRoll: LastRoll | null;
  /** Each player's latest roll. */
  rolls: Record<string, LastRoll>;
  /** Your running clock: when it runs out (Date.now() ms) and its length. */
  clock: { playerId: string; deadline: number; totalMs: number } | null;
  /** Latest thing that happened, in words. */
  announcement: string | null;
  error: string | null;
  send: (move: LudoMove) => void;
};

export const tokenKey = (playerId: string, token: number) => `${playerId}:${token}`;

let motionCounter = 0;

function nextMotions(
  prev: LudoView | null,
  next: LudoView,
  events: LudoEvent[],
  old: Record<string, ProgressMotion>,
): Record<string, ProgressMotion> {
  const out: Record<string, ProgressMotion> = {};
  const moved = events.find((e) => e.type === 'moved');
  const moverSteps = moved?.type === 'moved' ? stepsOf(moved.from, moved.to) : 0;
  for (const p of next.players) {
    next.tokens[p.id]!.forEach((to, t) => {
      const key = tokenKey(p.id, t);
      const from = prev?.tokens[p.id]?.[t];
      const before = old[key];
      if (before && from === to) {
        out[key] = before;
        return;
      }
      if (from === undefined || !before) {
        out[key] = { key: ++motionCounter, path: [to], delay: 0 };
        return;
      }
      if (moved?.type === 'moved' && moved.playerId === p.id && moved.token === t) {
        const path =
          from < 0 ? [to] : Array.from({ length: Math.max(1, to - from) }, (_, i) => from + 1 + i);
        out[key] = { key: ++motionCounter, path, delay: 0 };
        return;
      }
      // Captured: back to the yard once the capturing token has landed.
      const delay = to < 0 ? moverSteps * STEP_MS + 80 : 0;
      out[key] = { key: ++motionCounter, path: [to], delay };
    });
  }
  return out;
}

/** Plays the sounds and buzzes for what just happened, and says it in words. */
function describe(events: LudoEvent[], me: string | null, nameOf: (id: string) => string) {
  let text: string | null = null;
  const who = (id: string) => (id === me ? 'You' : nameOf(id));
  for (const e of events) {
    switch (e.type) {
      case 'captured':
        text =
          e.targetId === me
            ? `${nameOf(e.playerId)} sent your token back`
            : e.playerId === me
              ? `You captured ${nameOf(e.targetId)}'s token`
              : `${nameOf(e.playerId)} captured ${nameOf(e.targetId)}'s token`;
        giveFeedback({
          sounds: ['catch'],
          haptic: e.targetId === me || e.playerId === me ? 'heavy' : null,
        });
        break;
      case 'tokenHome':
        text = `${who(e.playerId)} got a token home`;
        giveFeedback({ sounds: ['win'], haptic: e.playerId === me ? 'medium' : null });
        break;
      case 'turnPassed':
        if (e.reason === 'threeSixes')
          text =
            e.playerId === me
              ? 'Three 6s in a row · your turn is over'
              : `Three 6s · ${nameOf(e.playerId)} loses the turn`;
        else if (e.playerId === me) text = 'No moves this time';
        break;
      case 'extraRoll':
        if (e.playerId === me && e.reason === 'six') text = 'A 6 · roll again';
        break;
      case 'moved':
        giveFeedback({ sounds: ['play'], haptic: null });
        break;
      case 'rolled':
        giveFeedback({ sounds: ['draw'], haptic: e.playerId === me ? 'light' : null });
        break;
      case 'matchWon':
        text = e.playerId === me ? 'You win!' : `${nameOf(e.playerId)} wins`;
        break;
      default:
        break;
    }
  }
  return text;
}

/** Runs a Ludo match from a client (bots on the phone, or the server) for the screen. */
export function useLudo(client: LudoClient | null, me: string | null): LudoGame {
  const [state, setState] = useState<Omit<LudoGame, 'send'>>({
    view: null,
    motions: {},
    lastRoll: null,
    rolls: {},
    clock: null,
    announcement: null,
    error: null,
  });

  useEffect(() => {
    if (!client) return;
    let rolls = 0;
    client.start({
      onUpdate: ({ view, events, clock }) => {
        const roll = [...events].reverse().find((e) => e.type === 'rolled');
        const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? 'Someone';
        const text = describe(events, me, nameOf);
        const lastRoll =
          roll?.type === 'rolled'
            ? {
                playerId: roll.playerId,
                value: roll.value,
                n: ++rolls,
                at: Date.now(),
                passed: events.some((e) => e.type === 'turnPassed' && e.playerId === roll.playerId),
              }
            : null;
        setState((s) => {
          return {
            view,
            motions: nextMotions(s.view, view, events, s.motions),
            lastRoll: lastRoll ?? s.lastRoll,
            rolls: lastRoll ? { ...s.rolls, [lastRoll.playerId]: lastRoll } : s.rolls,
            clock: clock
              ? {
                  playerId: clock.playerId,
                  deadline: Date.now() + clock.msLeft,
                  totalMs: clock.totalMs,
                }
              : null,
            announcement: text ?? (events.length ? null : s.announcement),
            error: null,
          };
        });
      },
      onError: (error) => setState((s) => ({ ...s, error: error.message })),
    });
    return () => client.dispose();
  }, [client, me]);

  return { ...state, send: (move) => client?.send(move) };
}
