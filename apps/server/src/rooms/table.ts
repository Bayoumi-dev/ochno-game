import type { BotLevel } from '@ochno/engine';
import {
  CHAT_BURST_COUNT,
  CHAT_BURST_WINDOW_MS,
  CHAT_HISTORY_LENGTH,
  CHAT_MIN_INTERVAL_MS,
  dominoTableId,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  RoomName,
  ServerMessageType,
  TableSize,
  type AwayReason,
  type ChatMessage,
  type DominoTableId,
  type GameId,
  type LobbyState,
  type SeatInfo,
  type TableMode,
  type Visibility,
} from '@ochno/protocol';
import { matchMaker, type Client } from 'colyseus';

/** What the game rooms share: seats, the bots that fill them, table codes, listing and chat. */

export type Seat = {
  /** Player id: the account id for people, `bot:<n>` for bots. */
  id: string;
  name: string;
  /** Profile picture index, null when the app didn't send one. */
  avatar: number | null;
  /** The person's profile photo, looked up by the server when they sit down. */
  photoUrl: string | null;
  /** Current Colyseus session, null when not connected. */
  sessionId: string | null;
  connected: boolean;
  /** A real bot. */
  bot: boolean;
  /** A person whose seat a bot is playing for, and why. */
  away: AwayReason | null;
  /** The person left the match (forfeit): out of the game, nobody plays the seat. */
  left: boolean;
  botLevel: BotLevel;
};

/** True when the server plays this seat: bots, and people a bot is standing in for. */
export const botPlays = (seat: Seat) => seat.bot || seat.away !== null;

/** Bots are the people in the app's profile pictures: name and picture index. */
export const BOTS: readonly [string, number][] = [
  ['Karim', 0],
  ['Omar', 1],
  ['Layla', 2],
  ['Sara', 3],
  ['Yusuf', 4],
  ['Adam', 5],
  ['Mina', 6],
  ['Nour', 7],
];

/** Seats bots until the table has `size` seats. */
export function fillWithBots(
  seats: Seat[],
  size: number,
  level: BotLevel,
  random: () => number,
): void {
  // Bots avoid the names and pictures already at the table.
  const takenNames = new Set(seats.map((s) => s.name));
  const takenPictures = new Set(seats.map((s) => s.avatar));
  const free = BOTS.filter(([name, pic]) => !takenNames.has(name) && !takenPictures.has(pic));
  // Start at a random free bot so tables don't always get the same faces; fall back to bots
  // whose picture is taken, then to numbered ones.
  const start = Math.floor(random() * Math.max(1, free.length));
  const order = [
    ...free.slice(start),
    ...free.slice(0, start),
    ...BOTS.filter(([name]) => !takenNames.has(name) && !free.some(([f]) => f === name)),
  ];
  let next = 0;
  while (seats.length < size) {
    const n = seats.length;
    const [name, avatar] = order[next++] ?? [`Bot ${n}`, n % BOTS.length];
    seats.push({
      id: `bot:${n}`,
      name,
      avatar,
      photoUrl: null,
      sessionId: null,
      connected: true,
      bot: true,
      away: null,
      left: false,
      botLevel: level,
    });
  }
}

/**
 * Before a rematch: the seats of players who left are taken away (the others keep their
 * order), and a host who left hands the table to the next person.
 */
export function dropLeavers(seats: Seat[], hostId: string | null): string | null {
  for (let i = seats.length - 1; i >= 0; i--) {
    if (seats[i]!.left) seats.splice(i, 1);
  }
  if (hostId === null || seats.some((s) => s.id === hostId)) return hostId;
  return seats.find((s) => !s.bot)?.id ?? null;
}

/** A fresh 6-character code not used by any open room (of either game). */
export async function uniqueRoomCode(): Promise<string> {
  for (;;) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    const existing = await matchMaker.query({ roomId: code });
    if (existing.length === 0) return code;
  }
}

// ---------------------------------------------------------------------------
// Creating a table, and the room list
// ---------------------------------------------------------------------------

export type TableSettings = {
  size: number | null;
  visibility: Visibility;
  /** The host's name for the table; null for the default "<host name>'s table". */
  customName: string | null;
};

/** The table settings in the creator's options. Quick-match tables are never public. */
export function tableSettings(options: unknown, mode: TableMode): TableSettings {
  const o = (options ?? {}) as { players?: unknown; visibility?: unknown; roomName?: unknown };
  const size = TableSize.safeParse(o.players);
  const name = RoomName.safeParse(o.roomName);
  return {
    size: size.success ? size.data : null,
    visibility: mode === 'private' && o.visibility === 'public' ? 'public' : 'private',
    customName: mode === 'private' && name.success ? name.data : null,
  };
}

/** The table's name: the host's choice, else "<host name>'s table". */
export function tableName(
  mode: TableMode,
  customName: string | null,
  seats: readonly Seat[],
  hostId: string | null,
): string {
  if (mode === 'quick') return 'Quick match';
  if (customName) return customName;
  const host = seats.find((s) => s.id === hostId);
  return host ? `${host.name}'s table` : 'Open table';
}

/** The seat as the app sees it. */
export function seatInfo(seat: Seat, hostId: string | null): SeatInfo {
  return {
    id: seat.id,
    name: seat.name,
    avatar: seat.avatar,
    photoUrl: seat.photoUrl,
    isHost: seat.id === hostId,
    isBot: seat.bot,
    away: seat.away,
    connected: seat.connected,
    left: seat.left,
  };
}

/** What a table keeps in its matchmaking metadata, for the room list (GET /rooms). */
export type TableListing = {
  game: GameId;
  goal: number | null;
  /** Dominoes: the table's rules; quick match compares it too. */
  dominoTable: DominoTableId | null;
  visibility: Visibility;
  name: string;
  host: { name: string; avatar: number | null; photoUrl: string | null } | null;
  /** Seats taken, not counting players who left. */
  players: number;
  maxPlayers: number;
  status: 'lobby' | 'playing';
};

export function tableListing(lobby: LobbyState): TableListing {
  const host = lobby.seats.find((s) => s.isHost);
  return {
    game: lobby.game,
    goal: lobby.goal,
    dominoTable: lobby.domino && dominoTableId(lobby.domino),
    visibility: lobby.visibility,
    name: lobby.name,
    host: host ? { name: host.name, avatar: host.avatar, photoUrl: host.photoUrl } : null,
    players: lobby.seats.filter((s) => !s.left).length,
    maxPlayers: lobby.maxPlayers,
    status: lobby.status,
  };
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

/**
 * A table's chat: the recent messages, and each player's rate limit (one message per
 * CHAT_MIN_INTERVAL_MS, and CHAT_BURST_COUNT per CHAT_BURST_WINDOW_MS).
 */
export class TableChat {
  private readonly messages: ChatMessage[] = [];
  /** Send times of each player's recent messages, oldest first. */
  private readonly sentAt = new Map<string, number[]>();
  private nextId = 1;

  /** Takes a message from `from`, or refuses it because they're writing too fast. */
  post(from: { id: string; name: string }, text: string, now = Date.now()): ChatMessage | null {
    const times = (this.sentAt.get(from.id) ?? []).filter((t) => now - t < CHAT_BURST_WINDOW_MS);
    const last = times.at(-1);
    if (last !== undefined && now - last < CHAT_MIN_INTERVAL_MS) return null;
    if (times.length >= CHAT_BURST_COUNT) return null;
    times.push(now);
    this.sentAt.set(from.id, times);

    const message: ChatMessage = {
      id: String(this.nextId++),
      playerId: from.id,
      name: from.name,
      text,
      at: now,
    };
    this.messages.push(message);
    if (this.messages.length > CHAT_HISTORY_LENGTH) this.messages.shift();
    return message;
  }

  /** The recent messages, minus those from players `blocked` (either way). */
  history(blocked: ReadonlySet<string>): ChatMessage[] {
    return this.messages.filter((m) => !blocked.has(m.playerId));
  }
}

/**
 * Sends a chat message to every person at the table except those blocked with the sender
 * (`blocked` is the sender's set: blocks both ways).
 */
export function deliverChat(
  clients: { getById(sessionId: string): Client | undefined },
  seats: readonly Seat[],
  message: ChatMessage,
  blocked: ReadonlySet<string>,
): void {
  for (const seat of seats) {
    if (!seat.sessionId || blocked.has(seat.id)) continue;
    clients.getById(seat.sessionId)?.send(ServerMessageType.chat, message);
  }
}
