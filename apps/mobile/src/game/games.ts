import type { DominoRules } from '@ochno/dominoes';
import type { GameId } from '@ochno/protocol';

/** What the club shows for each game. */
export const GAME_INFO: Record<GameId, { name: string; wordmark: string; tagline: string }> = {
  ochno: { name: 'Ochno', wordmark: 'ochno', tagline: 'Cards · match colour or number' },
  dominoes: { name: 'Dominoes', wordmark: 'dominoes', tagline: 'Tiles · match the ends' },
  ludo: { name: 'Ludo', wordmark: 'ludo', tagline: 'Dice · race your 4 tokens home' },
  fight: {
    name: 'Dudu Bubu fight',
    wordmark: 'dudu bubu fight',
    tagline: 'Bear vs panda · 1 against 1',
  },
  catfight: {
    name: 'Cat & Caty fight',
    wordmark: 'cat & caty fight',
    tagline: 'Cat vs cat · 1 against 1',
  },
};

export function gameName(game: GameId | null | undefined): string {
  return GAME_INFO[game ?? 'ochno'].name;
}

/** The screen that plays `game`. */
const SCREENS = {
  ochno: '/game',
  dominoes: '/dominoes',
  ludo: '/ludo',
  fight: '/fight',
  catfight: '/catfight',
} as const satisfies Record<GameId, string>;

export function gameScreen(game: GameId | null | undefined) {
  return SCREENS[game ?? 'ochno'];
}

export function isGameId(value: unknown): value is GameId {
  return typeof value === 'string' && Object.hasOwn(GAME_INFO, value);
}

/** What each way to play dominoes is called. */
export const DOMINO_MODE_NAME = { draw: 'Draw', block: 'Block', fives: 'Fives' } as const;

/** "Draw · 1 round", "Fives · to 100". */
export function dominoLabel({ mode, target }: DominoRules): string {
  return `${DOMINO_MODE_NAME[mode]} · ${target ? `to ${target}` : '1 round'}`;
}

/** Where the chosen domino rules are saved (a DominoTableId). */
export const DOMINO_TABLE_KEY = 'dominoes.table';
/** Set once the player has seen how to play dominoes. */
export const DOMINO_HELP_KEY = 'dominoes.help';

/** The games that are a fight: the same game with other characters. */
export function isFight(game: GameId | null | undefined): game is 'fight' | 'catfight' {
  return game === 'fight' || game === 'catfight';
}

/** Where your character in a fight is saved. */
export function fighterKey(game: GameId): string {
  return `${game}.fighter`;
}
/** Set once the player has seen how to fight. */
export const FIGHT_HELP_KEY = 'ochno.fight.help';

/** Where the chosen Ludo goal (2 or 4 tokens home) is saved. */
export const LUDO_GOAL_KEY = 'ludo.goal';

/** Where each game's chosen table size is saved ("ochno.players" kept its old key). */
export function playersKey(game: GameId): string {
  return game === 'ochno' ? 'ochno.players' : `${game}.players`;
}
