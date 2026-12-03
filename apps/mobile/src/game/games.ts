import type { GameId } from '@ochno/protocol';

/** What the club shows for each game. */
export const GAME_INFO: Record<GameId, { name: string; wordmark: string; tagline: string }> = {
  ochno: { name: 'Ochno', wordmark: 'ochno', tagline: 'Cards · match colour or number' },
  ludo: { name: 'Ludo', wordmark: 'ludo', tagline: 'Dice · race your 4 tokens home' },
  fight: {
    name: 'Dudu Bubu fight',
    wordmark: 'dudu bubu fight',
    tagline: 'Bear vs panda · 1 against 1',
  },
};

export function gameName(game: GameId | null | undefined): string {
  return GAME_INFO[game ?? 'ochno'].name;
}

/** The screen that plays `game`. */
export function gameScreen(game: GameId | null | undefined): '/game' | '/ludo' | '/fight' {
  return game === 'ludo' ? '/ludo' : game === 'fight' ? '/fight' : '/game';
}

export function isGameId(value: unknown): value is GameId {
  return value === 'ochno' || value === 'ludo' || value === 'fight';
}

/** Where your Dudu Bubu fight character is saved. */
export const FIGHTER_KEY = 'fight.fighter';
/** Set once the player has seen how to fight. */
export const FIGHT_HELP_KEY = 'ochno.fight.help';

/** Where the chosen Ludo goal (2 or 4 tokens home) is saved. */
export const LUDO_GOAL_KEY = 'ludo.goal';

/** Where each game's chosen table size is saved ("ochno.players" kept its old key). */
export function playersKey(game: GameId): string {
  return game === 'ochno' ? 'ochno.players' : `${game}.players`;
}
