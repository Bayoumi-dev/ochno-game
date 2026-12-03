import {
  ALL_TILES,
  DOMINO_MODES,
  DOMINO_TARGETS,
  type DominoAction,
  type DominoErrorCode,
  type DominoEvent,
  type DominoMode,
  type DominoRules,
  type DominoTarget,
  type DominoView,
} from '@ochno/dominoes';
import {
  SUITS,
  type Action,
  type BotLevel,
  type GameErrorCode,
  type GameEvent,
  type PlayerView,
} from '@ochno/engine';
import {
  BUTTONS,
  FIGHTERS,
  type Fighter,
  type FightEvent,
  type PackedFight,
  type PackedInput,
} from '@ochno/fight';
import type { LudoAction, LudoErrorCode, LudoEvent, LudoGoal, LudoState } from '@ochno/ludo';
import { z } from 'zod';

/**
 * Bump when a message shape changes incompatibly.
 * The server refuses clients on a different version and the app asks the player to update.
 */
export const PROTOCOL_VERSION = 14;

/** Name of the Colyseus room for private tables, joined by code. */
export const ROOM_NAME = 'ochno';
/** Name of the Colyseus room for quick match: public tables that fill with bots. */
export const QUICK_ROOM_NAME = 'ochno_quick';
/** The games in the club. Tables, invites and the online list say which one. */
export const GAMES = ['ochno', 'dominoes', 'ludo', 'fight', 'catfight'] as const;
export type GameId = (typeof GAMES)[number];
export const GameIdSchema = z.enum(GAMES);

/** Ludo rooms: private tables (joined by code) and quick match. */
export const LUDO_ROOM_NAME = 'ludo';
export const LUDO_QUICK_ROOM_NAME = 'ludo_quick';

/** Dudu Bubu fight rooms: private/public tables and quick match (always 2 seats). */
export const FIGHT_ROOM_NAME = 'fight';
export const FIGHT_QUICK_ROOM_NAME = 'fight_quick';

/** Cat & Caty fight: the same fight with other characters, at its own tables. */
export const CATFIGHT_ROOM_NAME = 'catfight';
export const CATFIGHT_QUICK_ROOM_NAME = 'catfight_quick';

/** Domino rooms: private/public tables and quick match. */
export const DOMINOES_ROOM_NAME = 'dominoes';
export const DOMINOES_QUICK_ROOM_NAME = 'dominoes_quick';

/** Colyseus room names for each game: [private, quick match]. */
export const GAME_ROOMS: Record<GameId, { private: string; quick: string }> = {
  ochno: { private: ROOM_NAME, quick: QUICK_ROOM_NAME },
  dominoes: { private: DOMINOES_ROOM_NAME, quick: DOMINOES_QUICK_ROOM_NAME },
  ludo: { private: LUDO_ROOM_NAME, quick: LUDO_QUICK_ROOM_NAME },
  fight: { private: FIGHT_ROOM_NAME, quick: FIGHT_QUICK_ROOM_NAME },
  catfight: { private: CATFIGHT_ROOM_NAME, quick: CATFIGHT_QUICK_ROOM_NAME },
};

/** Name of the Colyseus room every app in the menu joins: who's online, and invites. */
export const PRESENCE_ROOM_NAME = 'ochno_presence';

/** Seconds a player has for each turn. On timeout the server draws and passes for them. */
export const TURN_SECONDS = 20;
/** Timeouts in a row before a bot takes over the seat until the player taps "I'm back". */
export const TIMEOUTS_BEFORE_TAKEOVER = 2;
/** After a deal, bots wait this much longer so everyone sees the cards go round. */
export const DEAL_PAUSE_MS = 1800;
/** Ludo: seconds for each roll and each move. On timeout the server rolls or moves for you. */
export const LUDO_TURN_SECONDS = 12;
/** Dominoes: seconds for each move. On timeout the server plays, draws or passes for you. */
export const DOMINO_TURN_SECONDS = 20;
/** Dominoes: seconds the round's result stays before the next round is dealt. */
export const DOMINO_ROUND_SECONDS = 15;
/** Seconds a quick-match table waits for people before bots fill the empty seats. */
export const QUICK_FILL_SECONDS = 8;
/** Seconds an invite stays open before it expires. */
export const INVITE_SECONDS = 20;

/** Profile pictures to choose from (the app draws them); players store the index. */
export const AVATAR_COUNT = 8;
export const AvatarId = z
  .number()
  .int()
  .min(0)
  .max(AVATAR_COUNT - 1);

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

/** Response of the server's GET /health endpoint. */
export const HealthResponse = z.object({
  ok: z.literal(true),
  protocolVersion: z.number().int(),
  uptimeSeconds: z.number().nonnegative(),
  /** Load on this server process, for monitoring and load tests. */
  rooms: z.number().int().nonnegative().optional(),
  players: z.number().int().nonnegative().optional(),
  memoryMb: z.number().nonnegative().optional(),
  /** How late timers ran over the last minute (p99, ms): high means the server is overloaded. */
  eventLoopLagMs: z.number().nonnegative().optional(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

// ---------------------------------------------------------------------------
// Account API (HTTP, `Authorization: Bearer <token>`, same token as joining a table)
// ---------------------------------------------------------------------------

export const API = {
  /** GET: your profile, stats, history and blocks. PUT: change your name. DELETE: delete your account. */
  me: '/me',
  /** POST: block a player. */
  blocks: '/me/blocks',
  /** DELETE: unblock a player. */
  block: (playerId: string) => `/me/blocks/${encodeURIComponent(playerId)}`,
  /** POST: report a player. */
  reports: '/reports',
  /** Web page: how to delete your account (Google Play asks for one). */
  deleteAccountPage: '/account/delete',
  /** Where the email-confirmation link lands after saving an account with email. */
  emailConfirmedPage: '/account/confirmed',
  /** PUT: upload your profile photo (UploadPhotoRequest → PhotoResponse). DELETE: remove it. */
  photo: '/me/photo',
  /** GET `?game=ochno|ludo|fight`, no sign-in: the public tables (RoomListResponse). */
  rooms: '/rooms',
} as const;

/** How many finished matches the history keeps. */
export const HISTORY_LENGTH = 20;

export const PlayerStats = z.object({
  matchesPlayed: z.number().int(),
  matchesWon: z.number().int(),
  roundsPlayed: z.number().int(),
  roundsWon: z.number().int(),
  points: z.number().int(),
  catches: z.number().int(),
});
export type PlayerStats = z.infer<typeof PlayerStats>;

export const HistoryEntry = z.object({
  matchId: z.string(),
  endedAt: z.string(),
  tableCode: z.string(),
  won: z.boolean(),
  placement: z.number().int(),
  score: z.number().int(),
  /** Everyone at the table, best first. `id` is null for bots. */
  players: z.array(
    z.object({ id: z.string().nullable(), name: z.string(), score: z.number().int() }),
  ),
});
export type HistoryEntry = z.infer<typeof HistoryEntry>;

export const BlockedPlayer = z.object({ id: z.string(), name: z.string(), blockedAt: z.string() });
export type BlockedPlayer = z.infer<typeof BlockedPlayer>;

/** A profile photo's public URL; null when the player has none (the app draws `avatar`). */
export const PhotoUrl = z.string().nullable();

export const MeResponse = z.object({
  id: z.string(),
  displayName: z.string().nullable(),
  /** Profile picture index; null until the player picked or was given one. */
  avatar: AvatarId.nullable(),
  /** Your own photo, shown instead of `avatar` when set. */
  photoUrl: PhotoUrl,
  stats: PlayerStats,
  history: z.array(HistoryEntry),
  blocked: z.array(BlockedPlayer),
});
export type MeResponse = z.infer<typeof MeResponse>;

export const UpdateMeRequest = z
  .object({
    displayName: z.string().trim().min(1).max(20).optional(),
    avatar: AvatarId.optional(),
  })
  .refine((v) => v.displayName !== undefined || v.avatar !== undefined, 'Nothing to update');
export type UpdateMeRequest = z.infer<typeof UpdateMeRequest>;

/** Largest profile photo the server takes, in bytes (after base64 decoding). */
export const PHOTO_MAX_BYTES = 400 * 1024;

/**
 * PUT /me/photo. `image` is a JPEG, base64-encoded, either raw or as a data URL
 * ("data:image/jpeg;base64,..."). The server checks the size (PHOTO_MAX_BYTES) and that the
 * bytes really are a JPEG: 400 for bad base64, 413 when too big, 415 when not a JPEG.
 */
export const UploadPhotoRequest = z.object({ image: z.string().min(1).max(1_000_000) });
export type UploadPhotoRequest = z.infer<typeof UploadPhotoRequest>;

/** Answer to PUT and DELETE /me/photo: the photo now on your profile. */
export const PhotoResponse = z.object({ photoUrl: PhotoUrl });
export type PhotoResponse = z.infer<typeof PhotoResponse>;

/** Player ids are account ids (UUIDs); bots can't be blocked or reported. */
const AccountId = z.uuid();

export const BlockRequest = z.object({
  playerId: AccountId,
  name: z.string().trim().min(1).max(20),
});
export type BlockRequest = z.infer<typeof BlockRequest>;

export const REPORT_REASONS = ['cheating', 'offensiveName', 'abusiveReactions', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const ReportRequest = z.object({
  playerId: AccountId,
  name: z.string().trim().min(1).max(20),
  tableCode: z.string().min(1).max(12),
  reason: z.enum(REPORT_REASONS),
});
export type ReportRequest = z.infer<typeof ReportRequest>;

// ---------------------------------------------------------------------------
// Joining
// ---------------------------------------------------------------------------

/** Options a client sends when creating or joining a room. Identity comes from the auth token. */
/** How many seats a table has. */
export const TableSize = z.number().int().min(MIN_PLAYERS).max(MAX_PLAYERS);

/** Public tables are in the room list (GET /rooms); private ones are joined by code or invite. */
export const VISIBILITIES = ['public', 'private'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** One line of text, trimmed, without control characters (so no newlines). */
const oneLine = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u);

/** Longest table name, in characters. */
export const ROOM_NAME_MAX_LENGTH = 24;
/** A table's name in the room list. */
export const RoomName = oneLine(ROOM_NAME_MAX_LENGTH);

/** The fight's characters: Dudu the brown bear, Bubu the panda (Cat and Caty in the cat fight). */
export const FighterSchema = z.enum(FIGHTERS) satisfies z.ZodType<Fighter>;
export type FighterChoice = z.infer<typeof FighterSchema>;

/** Ludo goals: tokens a player must get home to win. */
export const LudoGoalSchema = z.union([z.literal(2), z.literal(4)]) satisfies z.ZodType<LudoGoal>;

export const DominoModeSchema = z.enum(DOMINO_MODES) satisfies z.ZodType<DominoMode>;
export const DominoTargetSchema = z.union([
  z.literal(DOMINO_TARGETS[0]),
  z.literal(DOMINO_TARGETS[1]),
  z.literal(DOMINO_TARGETS[2]),
]) satisfies z.ZodType<DominoTarget>;
export const DominoRulesSchema = z.object({
  mode: DominoModeSchema,
  target: DominoTargetSchema,
}) satisfies z.ZodType<DominoRules>;

/** A table's rules in one word, e.g. "draw-0" or "fives-100" (quick match compares it). */
export const DominoTableId = z.enum(
  DOMINO_MODES.flatMap((mode) => DOMINO_TARGETS.map((target) => `${mode}-${target}` as const)),
);
export type DominoTableId = z.infer<typeof DominoTableId>;

export function dominoTableId({ mode, target }: DominoRules): DominoTableId {
  return `${mode}-${target}`;
}

export function dominoRulesOf(id: DominoTableId): DominoRules {
  const [mode, target] = id.split('-');
  return { mode: mode as DominoMode, target: Number(target) as DominoTarget };
}

export const JoinOptions = z.object({
  protocolVersion: z.number().int(),
  displayName: z.string().trim().min(1).max(20),
  /** Seats at the table, when creating one (and the size to match in quick match). */
  players: TableSize.optional(),
  avatar: AvatarId.optional(),
  /** When creating a (non-quick) table: list it publicly or not. Defaults to 'private'. */
  visibility: z.enum(VISIBILITIES).optional(),
  /** When creating a table: its name in the room list. Defaults to "<host name>'s table". */
  roomName: RoomName.optional(),
  /** Ludo: tokens home needed to win (2 is a quick game). Quick match only pairs equal goals. */
  goal: LudoGoalSchema.optional(),
  /** Dudu Bubu fight: the character you'd like to play (you get the other if it's taken). */
  fighter: FighterSchema.optional(),
  /** Dominoes: the rules and the points to play to. Quick match only pairs equal ones. */
  dominoTable: DominoTableId.optional(),
});
export type JoinOptions = z.infer<typeof JoinOptions>;

/** Room codes avoid look-alike characters (no 0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

/** Uppercases and strips spaces/dashes so "ab3-k9x" works as "AB3K9X". */
export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isRoomCode(code: string): boolean {
  return (
    code.length === ROOM_CODE_LENGTH && [...code].every((ch) => ROOM_CODE_ALPHABET.includes(ch))
  );
}

/**
 * Development-only identity used when Supabase isn't configured: "dev:<random id>".
 * The server refuses these in production.
 */
export const DEV_TOKEN_PREFIX = 'dev:';
/** "dev:" followed by a UUID, which becomes the player's id. */
export const DevToken = z
  .string()
  .regex(/^dev:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

/** Colyseus error code when a block stands between you and a table. */
export const JOIN_BLOCKED = 4403;

// ---------------------------------------------------------------------------
// Emotes
// ---------------------------------------------------------------------------

/** Reactions, by id. The app draws its own face for each. */
export const EMOTES = ['laugh', 'love', 'wow', 'cry', 'angry', 'clap', 'fire', 'cool'] as const;
export type Emote = (typeof EMOTES)[number];

/** The server drops emotes sent faster than this, per player. */
export const EMOTE_COOLDOWN_MS = 1500;

/** Sent to everyone at the table when someone reacts. */
export type EmoteMessage = { playerId: string; emote: Emote };

/** Longest chat message, in characters (after trimming). */
export const CHAT_MAX_LENGTH = 120;
/** A chat message: trimmed, 1–120 characters, one line. */
export const ChatText = oneLine(CHAT_MAX_LENGTH);
/** Chat messages a table keeps, and sends to players as they join or reconnect. */
export const CHAT_HISTORY_LENGTH = 30;
/** Chat rate limit, per player: at most one message every CHAT_MIN_INTERVAL_MS... */
export const CHAT_MIN_INTERVAL_MS = 1500;
/** ...and at most CHAT_BURST_COUNT messages in any CHAT_BURST_WINDOW_MS. */
export const CHAT_BURST_COUNT = 8;
export const CHAT_BURST_WINDOW_MS = 30_000;

/**
 * One chat line (message type `chat`). `at` is the server's clock, in ms since the epoch.
 * Players who blocked each other (either way) never get each other's messages.
 */
export type ChatMessage = { id: string; playerId: string; name: string; text: string; at: number };

/** The table's recent chat, oldest first (message type `chatHistory`), sent on (re)joining. */
export type ChatHistoryMessage = { messages: ChatMessage[] };

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------

export const BOT_LEVELS = ['easy', 'normal', 'hard'] as const satisfies readonly BotLevel[];

/** Lobby messages a client may send. Only the host may `start`. */
export const LobbyMessages = {
  start: z.object({
    fillWithBots: z.boolean(),
    botLevel: z.enum(BOT_LEVELS),
    rules: z.object({ stackDraws: z.boolean(), drawUntilPlayable: z.boolean() }),
  }),
  /** Deal the next round once the scores are shown. Any seated player may send it. */
  nextRound: z.object({}),
  /** After the match: vote for a new one with the same seats. Starts once everyone voted. */
  rematch: z.object({}),
  /** Take your seat back from the bot that played for you after you timed out. */
  resume: z.object({}),
  /** An emoji reaction, shown to everyone at the table. */
  emote: z.object({ emote: z.enum(EMOTES) }),
  /** A chat message to the table; works in the lobby and during the game. */
  chat: z.object({ text: ChatText }),
} as const;
export type StartMessage = z.infer<typeof LobbyMessages.start>;

/**
 * Why a bot is playing for a person: they let the clock run out too often ('idle'), or their
 * turn came while they were disconnected ('offline'). Nobody plays for a player who left:
 * see `SeatInfo.left`.
 */
export type AwayReason = 'idle' | 'offline';

export type SeatInfo = {
  /** Player id (the account id), stable across reconnects. */
  id: string;
  name: string;
  /** Profile picture index (bots have one too); null for older apps. */
  avatar: number | null;
  /** The person's photo, looked up from their profile (never sent by the app); null for bots. */
  photoUrl: string | null;
  isHost: boolean;
  /** A real bot (not a person). */
  isBot: boolean;
  /** A person whose seat a bot is playing for, and why; null while they play themselves. */
  away: AwayReason | null;
  connected: boolean;
  /**
   * The person left the match, or never came back after a disconnect: they forfeited, are out
   * of the game, and nobody plays their seat. They can't rejoin this match. The seat stays in
   * `seats` (so seat order still matches the game's players) until a rematch starts.
   */
  left: boolean;
};

export type TableMode = 'private' | 'quick';

export type LobbyState = {
  /** Which game this table plays. */
  game: GameId;
  /** Ludo: tokens home needed to win (2 or 4); null for Ochno and Dudu Bubu fight. */
  goal: LudoGoal | null;
  /** Dominoes: the table's rules; null for the other games. */
  domino: DominoRules | null;
  code: string;
  mode: TableMode;
  /** 'public' tables are in the room list (GET /rooms); quick-match tables never are. */
  visibility: Visibility;
  /** The host's `roomName`, or "<host name>'s table"; "Quick match" for quick-match tables. */
  name: string;
  status: 'lobby' | 'playing';
  /** Empty for quick-match tables, which have no host. */
  hostId: string;
  maxPlayers: number;
  seats: SeatInfo[];
  /** Quick match: ms until bots fill the empty seats and the game starts. */
  fillInMs: number | null;
  /** After the match: players who want a rematch. */
  rematchVotes: string[];
};

/** Sent to a client right after it joins. */
export type WelcomeMessage = { playerId: string; code: string };

// ---------------------------------------------------------------------------
// Client → server (game moves)
// ---------------------------------------------------------------------------

const Id = z.string().min(1).max(64);
const SuitSchema = z.enum(SUITS);
/** The `version` of the PlayerView the move was made from; stale moves are rejected. */
const StateVersion = z.number().int().nonnegative();

/** Every message a client may send, keyed by message type, with its validated payload. */
export const ClientMessages = {
  play: z.object({ stateVersion: StateVersion, cardId: Id, chosenSuit: SuitSchema.optional() }),
  draw: z.object({ stateVersion: StateVersion }),
  pass: z.object({ stateVersion: StateVersion }),
  callOchno: z.object({}),
  catchOchno: z.object({ targetId: Id }),
} as const;

export type ClientMessageType = keyof typeof ClientMessages;
export type ClientMessage<T extends ClientMessageType = ClientMessageType> = z.infer<
  (typeof ClientMessages)[T]
>;

/** Messages that must match the current state version (turn moves). */
const VERSIONED: ReadonlySet<ClientMessageType> = new Set(['play', 'draw', 'pass']);

export type ParsedClientMessage =
  | { ok: true; action: Action; stateVersion: number | null }
  | { ok: false; error: 'unknownMessage' | 'invalidMessage' };

/**
 * Validates a raw client message and turns it into an engine action for `playerId`.
 * Call ochno and catches aren't versioned: they're races by design.
 */
export function parseClientMessage(
  type: string,
  payload: unknown,
  playerId: string,
): ParsedClientMessage {
  if (!Object.hasOwn(ClientMessages, type)) return { ok: false, error: 'unknownMessage' };
  const t = type as ClientMessageType;
  const parsed = ClientMessages[t].safeParse(payload ?? {});
  if (!parsed.success) return { ok: false, error: 'invalidMessage' };
  const data = parsed.data as Record<string, unknown>;
  const stateVersion = VERSIONED.has(t) ? (data.stateVersion as number) : null;

  let action: Action;
  switch (t) {
    case 'play': {
      const m = data as ClientMessage<'play'>;
      action = m.chosenSuit
        ? { type: 'play', playerId, cardId: m.cardId, chosenSuit: m.chosenSuit }
        : { type: 'play', playerId, cardId: m.cardId };
      break;
    }
    case 'draw':
      action = { type: 'draw', playerId };
      break;
    case 'pass':
      action = { type: 'pass', playerId };
      break;
    case 'callOchno':
      action = { type: 'callOchno', playerId };
      break;
    case 'catchOchno':
      action = {
        type: 'catchOchno',
        playerId,
        targetId: (data as ClientMessage<'catchOchno'>).targetId,
      };
      break;
  }
  return { ok: true, action, stateVersion };
}

// ---------------------------------------------------------------------------
// Server → client
// ---------------------------------------------------------------------------

export const ServerMessageType = {
  /** WelcomeMessage: who you are in this room. */
  welcome: 'welcome',
  /** LobbyState: seats, host and status; sent whenever they change. */
  lobby: 'lobby',
  /** A fresh PlayerView plus the events (redacted for this player) that led to it. */
  state: 'state',
  /** A move was rejected. */
  error: 'error',
  /** EmoteMessage: someone reacted. */
  emote: 'emote',
  /** ChatMessage: someone wrote to the table. */
  chat: 'chat',
  /** ChatHistoryMessage: the table's recent chat, sent when you join or reconnect. */
  chatHistory: 'chatHistory',
} as const;

/** The running turn clock. Relative, so the phone's clock doesn't matter. */
export type TurnClock = { playerId: string; msLeft: number; totalMs: number };

export type StateMessage = {
  view: PlayerView;
  events: GameEvent[];
  /** Null between rounds and while a bot is playing the turn. */
  clock: TurnClock | null;
};

export type ErrorCode =
  | GameErrorCode
  | LudoErrorCode
  | DominoErrorCode
  | 'unknownMessage'
  | 'invalidMessage'
  | 'staleState'
  | 'gameNotStarted'
  | 'notHost'
  | 'notEnoughPlayers'
  | 'alreadyStarted'
  | 'notQuickMatch'
  | 'chatTooFast';

export type ErrorMessage = { code: ErrorCode; message: string };

const ERROR_TEXT: Record<ErrorCode, string> = {
  notPlaying: 'The round is over.',
  unknownPlayer: "You're not seated in this game.",
  notYourTurn: "It's not your turn.",
  cardNotInHand: "That card isn't in your hand.",
  illegalCard: "That card can't be played now.",
  suitRequired: 'Pick a suit for your wild.',
  suitNotAllowed: 'Only wilds choose a suit.',
  mustPlayDrawnCardOrPass: 'Play the card you drew, or pass.',
  nothingToPass: 'Draw a card before passing.',
  cannotCallOchno: 'You can call Ochno! when you have two cards or fewer.',
  cannotCatch: 'Too late, nobody to catch.',
  roundNotOver: 'The round is still going.',
  mustRoll: 'Roll the dice first.',
  mustMove: 'Move a token first.',
  illegalMove: "That token can't move.",
  tileNotInHand: "That tile isn't in your hand.",
  illegalTile: "That tile doesn't fit there.",
  mustPlay: 'You have a tile that fits.',
  mustDraw: 'Draw a tile first.',
  nothingToDraw: 'There is nothing to draw.',
  unknownMessage: 'Unknown message.',
  invalidMessage: 'Invalid message.',
  staleState: 'The table changed. Try again.',
  gameNotStarted: "The game hasn't started yet.",
  notHost: 'Only the host can do that.',
  notEnoughPlayers: 'You need at least two players, or turn on bots.',
  alreadyStarted: 'The game has already started.',
  notQuickMatch: 'Quick-match tables start on their own.',
  chatTooFast: "You're sending messages too fast.",
};

export function errorMessage(code: ErrorCode): ErrorMessage {
  return { code, message: ERROR_TEXT[code] };
}

// ---------------------------------------------------------------------------
// Ludo
// ---------------------------------------------------------------------------

/** Ludo lobby messages; `rematch`, `resume`, `emote` and `chat` are the same as Ochno's. */
export const LudoLobbyMessages = {
  start: z.object({ fillWithBots: z.boolean(), botLevel: z.enum(BOT_LEVELS) }),
  rematch: LobbyMessages.rematch,
  resume: LobbyMessages.resume,
  emote: LobbyMessages.emote,
  chat: LobbyMessages.chat,
} as const;
export type LudoStartMessage = z.infer<typeof LudoLobbyMessages.start>;

/** Ludo moves a client may send. */
export const LudoClientMessages = {
  roll: z.object({ stateVersion: StateVersion }),
  move: z.object({ stateVersion: StateVersion, token: z.number().int().min(0).max(3) }),
} as const;

export type ParsedLudoMessage =
  | { ok: true; action: LudoAction; stateVersion: number }
  | { ok: false; error: 'unknownMessage' | 'invalidMessage' };

/** Validates a raw Ludo move and turns it into a rules action for `playerId`. */
export function parseLudoMessage(
  type: string,
  payload: unknown,
  playerId: string,
): ParsedLudoMessage {
  if (type === 'roll') {
    const m = LudoClientMessages.roll.safeParse(payload ?? {});
    if (!m.success) return { ok: false, error: 'invalidMessage' };
    return { ok: true, action: { type: 'roll', playerId }, stateVersion: m.data.stateVersion };
  }
  if (type === 'move') {
    const m = LudoClientMessages.move.safeParse(payload ?? {});
    if (!m.success) return { ok: false, error: 'invalidMessage' };
    const token = m.data.token as 0 | 1 | 2 | 3;
    return {
      ok: true,
      action: { type: 'move', playerId, token },
      stateVersion: m.data.stateVersion,
    };
  }
  return { ok: false, error: 'unknownMessage' };
}

/** What players see of a Ludo match: everything but the dice's random seed. */
export type LudoView = Omit<LudoState, 'rng'>;

export function ludoView(state: LudoState): LudoView {
  const view: Partial<LudoState> = { ...state };
  delete view.rng;
  return view as LudoView;
}

/** Sent on every Ludo change (message type `state`). */
export type LudoStateMessage = {
  view: LudoView;
  events: LudoEvent[];
  /** Null while a bot plays the turn and after the match. */
  clock: TurnClock | null;
};

// ---------------------------------------------------------------------------
// Dominoes
// ---------------------------------------------------------------------------

/** Domino lobby messages: the same as Ludo's. */
export const DominoLobbyMessages = LudoLobbyMessages;
export type DominoStartMessage = z.infer<typeof DominoLobbyMessages.start>;

/** Domino moves a client may send. */
export const DominoClientMessages = {
  play: z.object({
    stateVersion: StateVersion,
    tile: z.enum(ALL_TILES as [string, ...string[]]),
    end: z.enum(['left', 'right']),
  }),
  draw: z.object({ stateVersion: StateVersion }),
  pass: z.object({ stateVersion: StateVersion }),
  /** Deal the next round now. Any seated player may send it. */
  nextRound: z.object({ stateVersion: StateVersion }),
} as const;

export type ParsedDominoMessage =
  | { ok: true; action: DominoAction; stateVersion: number }
  | { ok: false; error: 'unknownMessage' | 'invalidMessage' };

/** Validates a raw domino move and turns it into a rules action for `playerId`. */
export function parseDominoMessage(
  type: string,
  payload: unknown,
  playerId: string,
): ParsedDominoMessage {
  switch (type) {
    case 'play': {
      const m = DominoClientMessages.play.safeParse(payload ?? {});
      if (!m.success) return { ok: false, error: 'invalidMessage' };
      const { stateVersion, tile, end } = m.data;
      return { ok: true, action: { type, playerId, tile, end }, stateVersion };
    }
    case 'draw':
    case 'pass': {
      const m = DominoClientMessages[type].safeParse(payload ?? {});
      if (!m.success) return { ok: false, error: 'invalidMessage' };
      return { ok: true, action: { type, playerId }, stateVersion: m.data.stateVersion };
    }
    case 'nextRound': {
      const m = DominoClientMessages.nextRound.safeParse(payload ?? {});
      if (!m.success) return { ok: false, error: 'invalidMessage' };
      return { ok: true, action: { type }, stateVersion: m.data.stateVersion };
    }
    default:
      return { ok: false, error: 'unknownMessage' };
  }
}

/** Sent on every domino change (message type `state`); each player gets their own view. */
export type DominoStateMessage = {
  view: DominoView;
  events: DominoEvent[];
  /** Null while a bot plays the turn, between rounds and after the match. */
  clock: TurnClock | null;
  /** Between rounds: ms until the next one is dealt. */
  nextRoundInMs: number | null;
};

// ---------------------------------------------------------------------------
// Dudu Bubu fight (real time: no turns, no state versions)
// ---------------------------------------------------------------------------

/** Fight lobby messages: the same as Ludo's (a fight table always has 2 seats). */
export const FightLobbyMessages = LudoLobbyMessages;
export type FightStartMessage = z.infer<typeof FightLobbyMessages.start>;

/** Most frames of input one message may carry (a phone catching up after a hiccup). */
export const FIGHT_MAX_INPUT_FRAMES = 12;

const PackedInputSchema = z.tuple([
  z.number().int().min(-100).max(100),
  z.number().int().min(-100).max(100),
  z.number().int().min(0).max(1),
  z
    .number()
    .int()
    .min(-1)
    .max(BUTTONS.length - 1),
]) satisfies z.ZodType<PackedInput>;

/**
 * What a client sends while a match is on (message type `input`): what its player did in
 * the latest frames, 60 a second. Malformed messages are silently dropped.
 */
export const FightInputMessage = z.object({
  /** Number of the first frame in `frames`. It only ever goes up, over rematches too. */
  n: z.number().int().min(1),
  frames: z.array(PackedInputSchema).min(1).max(FIGHT_MAX_INPUT_FRAMES),
});
export type FightInputMessage = z.infer<typeof FightInputMessage>;

/**
 * Sent about 30 times a second while a fight runs (message type `state`), and on
 * (re)joining. The phone shows its own player's newest inputs on top of it: `ack` is, for
 * each fighter, the number of the last input frame the fight already includes.
 */
export type FightStateMessage = {
  fight: PackedFight;
  ack: [number, number];
  events: FightEvent[];
};

/** The server steps and sends the fight this often, in ms. */
export const FIGHT_TICK_MS = 33;

// ---------------------------------------------------------------------------
// Presence: who's online, and invites
// ---------------------------------------------------------------------------

/** What an online player is doing: in the menus (invitable) or at a table. */
export type PresenceStatus = 'menu' | 'playing';

export type OnlinePlayer = {
  id: string;
  name: string;
  avatar: number | null;
  /** Their profile photo (looked up by the server); null when they have none. */
  photoUrl: string | null;
  status: PresenceStatus;
  /** The game they're playing (while `status` is 'playing'). */
  game: GameId | null;
};

/** Presence messages a client may send. */
export const PresenceMessages = {
  /** You opened or left a table, or changed your name. */
  status: z.object({
    status: z.enum(['menu', 'playing']),
    /** The game you're playing, with status 'playing'. */
    game: GameIdSchema.optional(),
    name: z.string().trim().min(1).max(20).optional(),
    avatar: AvatarId.optional(),
  }),
  /** Invite someone to the private table you just created. */
  invite: z.object({
    to: z.string().min(1).max(64),
    code: z.string().min(1).max(12),
    players: TableSize,
    game: GameIdSchema.default('ochno'),
  }),
  /** Answer an invite you got; accepting means joining the table by its code. */
  reply: z.object({ inviteId: z.string().min(1).max(64), accept: z.boolean() }),
} as const;

export const PresenceServerMessage = {
  /** OnlineList: everyone else online (minus anyone you blocked or who blocked you). */
  online: 'online',
  /** InviteMessage: someone invites you. */
  invite: 'invite',
  /** InviteUpdate: what happened to an invite you sent. */
  inviteUpdate: 'inviteUpdate',
  /** The invite you got was withdrawn or expired: { inviteId }. */
  inviteGone: 'inviteGone',
} as const;

export type OnlineList = { players: OnlinePlayer[] };

export type InviteMessage = {
  inviteId: string;
  from: { id: string; name: string; avatar: number | null; photoUrl: string | null };
  code: string;
  players: number;
  game: GameId;
  /** Milliseconds until it expires. */
  expiresInMs: number;
};

export type InviteUpdate = {
  to: string;
  status: 'sent' | 'accepted' | 'declined' | 'expired' | 'unavailable';
};

// ---------------------------------------------------------------------------
// Room list: public tables (GET /rooms?game=ochno|ludo, no sign-in)
// ---------------------------------------------------------------------------

export const RoomListQuery = z.object({ game: GameIdSchema });
export type RoomListQuery = z.infer<typeof RoomListQuery>;

export const RoomSummary = z.object({
  /** The table code: join with `joinById(code)` while the table is in the lobby. */
  code: z.string(),
  game: GameIdSchema,
  name: z.string(),
  host: z.object({ name: z.string(), avatar: z.number().int().nullable(), photoUrl: PhotoUrl }),
  /** Seats taken: people and bots, not counting players who left. */
  players: z.number().int().nonnegative(),
  maxPlayers: z.number().int(),
  /** Ludo: tokens home needed to win; null for Ochno and Dudu Bubu fight. */
  goal: z.number().int().nullable(),
  /** Dominoes: the table's rules; null for the other games. */
  domino: DominoRulesSchema.nullable(),
  /** Only 'lobby' tables can be joined; 'playing' ones are listed so people see busy tables. */
  status: z.enum(['lobby', 'playing']),
});
export type RoomSummary = z.infer<typeof RoomSummary>;

/** Public tables of one game: those still in the lobby first, then those playing. */
export const RoomListResponse = z.object({ rooms: z.array(RoomSummary) });
export type RoomListResponse = z.infer<typeof RoomListResponse>;
