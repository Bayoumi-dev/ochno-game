import {
  SUITS,
  type Action,
  type BotLevel,
  type GameErrorCode,
  type GameEvent,
  type PlayerView,
} from '@ochno/engine';
import { z } from 'zod';

/**
 * Bump when a message shape changes incompatibly.
 * The server refuses clients on a different version and the app asks the player to update.
 */
export const PROTOCOL_VERSION = 6;

/** Name of the Colyseus room for private tables, joined by code. */
export const ROOM_NAME = 'ochno';
/** Name of the Colyseus room for quick match: public tables that fill with bots. */
export const QUICK_ROOM_NAME = 'ochno_quick';
/** Name of the Colyseus room every app in the menu joins: who's online, and invites. */
export const PRESENCE_ROOM_NAME = 'ochno_presence';

/** Seconds a player has for each turn. On timeout the server draws and passes for them. */
export const TURN_SECONDS = 20;
/** Timeouts in a row before a bot takes over the seat until the player taps "I'm back". */
export const TIMEOUTS_BEFORE_TAKEOVER = 2;
/** After a deal, bots wait this much longer so everyone sees the cards go round. */
export const DEAL_PAUSE_MS = 1800;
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

export const MeResponse = z.object({
  id: z.string(),
  displayName: z.string().nullable(),
  /** Profile picture index; null until the player picked or was given one. */
  avatar: AvatarId.nullable(),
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

export const JoinOptions = z.object({
  protocolVersion: z.number().int(),
  displayName: z.string().trim().min(1).max(20),
  /** Seats at the table, when creating one (and the size to match in quick match). */
  players: TableSize.optional(),
  avatar: AvatarId.optional(),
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

/** Preset reactions. There's no free-text chat: nothing to moderate. */
export const EMOTES = ['nice', 'gg', 'oops', 'hurry', 'wow', 'haha'] as const;
export type Emote = (typeof EMOTES)[number];

/** The server drops emotes sent faster than this, per player. */
export const EMOTE_COOLDOWN_MS = 1500;

/** Sent to everyone at the table when someone reacts. */
export type EmoteMessage = { playerId: string; emote: Emote };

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
  /** A preset reaction, shown to everyone at the table. */
  emote: z.object({ emote: z.enum(EMOTES) }),
} as const;
export type StartMessage = z.infer<typeof LobbyMessages.start>;

/** Why a bot is playing for a person. */
export type AwayReason = 'idle' | 'offline' | 'left';

export type SeatInfo = {
  /** Player id (the account id), stable across reconnects. */
  id: string;
  name: string;
  /** Profile picture index (bots have one too); null for older apps. */
  avatar: number | null;
  isHost: boolean;
  /** A real bot (not a person). */
  isBot: boolean;
  /** A person whose seat a bot is playing for, and why; null while they play themselves. */
  away: AwayReason | null;
  connected: boolean;
};

export type TableMode = 'private' | 'quick';

export type LobbyState = {
  code: string;
  mode: TableMode;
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
  | 'unknownMessage'
  | 'invalidMessage'
  | 'staleState'
  | 'gameNotStarted'
  | 'notHost'
  | 'notEnoughPlayers'
  | 'alreadyStarted'
  | 'notQuickMatch';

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
  unknownMessage: 'Unknown message.',
  invalidMessage: 'Invalid message.',
  staleState: 'The table changed. Try again.',
  gameNotStarted: "The game hasn't started yet.",
  notHost: 'Only the host can do that.',
  notEnoughPlayers: 'You need at least two players, or turn on bots.',
  alreadyStarted: 'The game has already started.',
  notQuickMatch: 'Quick-match tables start on their own.',
};

export function errorMessage(code: ErrorCode): ErrorMessage {
  return { code, message: ERROR_TEXT[code] };
}

// ---------------------------------------------------------------------------
// Presence: who's online, and invites
// ---------------------------------------------------------------------------

/** What an online player is doing: in the menus (invitable) or at a table. */
export type PresenceStatus = 'menu' | 'playing';

export type OnlinePlayer = {
  id: string;
  name: string;
  avatar: number | null;
  status: PresenceStatus;
};

/** Presence messages a client may send. */
export const PresenceMessages = {
  /** You opened or left a table, or changed your name. */
  status: z.object({
    status: z.enum(['menu', 'playing']),
    name: z.string().trim().min(1).max(20).optional(),
    avatar: AvatarId.optional(),
  }),
  /** Invite someone to the private table you just created. */
  invite: z.object({
    to: z.string().min(1).max(64),
    code: z.string().min(1).max(12),
    players: TableSize,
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
  from: { id: string; name: string; avatar: number | null };
  code: string;
  players: number;
  /** Milliseconds until it expires. */
  expiresInMs: number;
};

export type InviteUpdate = {
  to: string;
  status: 'sent' | 'accepted' | 'declined' | 'expired' | 'unavailable';
};
