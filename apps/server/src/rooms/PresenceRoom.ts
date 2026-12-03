import { randomUUID } from 'node:crypto';

import {
  INVITE_SECONDS,
  JoinOptions,
  PresenceMessages,
  PresenceServerMessage,
  PROTOCOL_VERSION,
  type GameId,
  type InviteMessage,
  type InviteUpdate,
  type OnlineList,
  type OnlinePlayer,
  type PresenceStatus,
} from '@ochno/protocol';
import {
  logger,
  Room,
  ServerError,
  type AuthContext,
  type Client,
  type Delayed,
  type RoomException,
  type RoomMethodName,
} from 'colyseus';

import { authConfigFromEnv, createVerifier, type Verifier } from '../auth';
import { reportError } from '../monitoring';
import { getStore } from '../store';

type AuthResult = JoinOptions & { userId: string };

type Member = {
  id: string;
  name: string;
  avatar: number | null;
  /** From their saved profile (looked up here, never sent by the app). */
  photoUrl: string | null;
  status: PresenceStatus;
  /** The game they're at a table of; null in the menus. */
  game: GameId | null;
  sessionId: string;
  /** Players this one blocked or was blocked by: they never see or invite each other. */
  blocked: Set<string>;
};

type Invite = {
  id: string;
  from: string;
  to: string;
  code: string;
  players: number;
  game: GameId;
  timer: Delayed;
};

/** At most this many people in each player's list. */
export const ONLINE_LIST_LIMIT = 50;
/** Invites one player may have open at once. */
export const MAX_OPEN_INVITES = 5;
/** Coalesces list updates when many people come and go at once. */
const LIST_DEBOUNCE_MS = 300;

/**
 * Who's online, and invites between them. Every app in the menus joins this room (one per
 * server process). Accepting an invite means joining the inviter's private table by its
 * code, so the tables themselves don't change.
 */
export class PresenceRoom extends Room {
  /** Swappable in tests. */
  static verify: Verifier = createVerifier(authConfigFromEnv());
  /** Invite lifetime in ms; tests shorten it. */
  static inviteMs = INVITE_SECONDS * 1000;

  override maxClients = 2000;
  override maxMessagesPerSecond = 10;

  /** By player id. A second device replaces the first. */
  readonly members = new Map<string, Member>();
  private readonly invites = new Map<string, Invite>();
  private listTimer: Delayed | null = null;

  override onCreate() {
    this.onMessage('status', (client, payload) => this.handleStatus(client, payload));
    this.onMessage('invite', (client, payload) => this.handleInvite(client, payload));
    this.onMessage('reply', (client, payload) => this.handleReply(client, payload));
  }

  override async onAuth(
    _client: Client,
    options: unknown,
    context: AuthContext,
  ): Promise<AuthResult> {
    const version = (options as { protocolVersion?: unknown } | undefined)?.protocolVersion;
    if (version !== PROTOCOL_VERSION) {
      throw new ServerError(426, 'Please update Ochno to play online');
    }
    const parsed = JoinOptions.safeParse(options);
    if (!parsed.success) throw new ServerError(400, 'Invalid join options');
    try {
      const { userId } = await PresenceRoom.verify(context.token);
      return { ...parsed.data, userId };
    } catch {
      throw new ServerError(401, 'Please sign in again');
    }
  }

  override async onJoin(client: Client, _options: unknown, auth: AuthResult) {
    const previous = this.members.get(auth.userId);
    if (previous && previous.sessionId !== client.sessionId) {
      this.clients.getById(previous.sessionId)?.leave();
    }
    const [blocked, photoUrl] = await Promise.all([
      this.blockedIds(auth.userId),
      this.photoOf(auth.userId),
    ]);
    this.members.set(auth.userId, {
      id: auth.userId,
      name: auth.displayName,
      avatar: auth.avatar ?? null,
      photoUrl,
      status: 'menu',
      game: null,
      sessionId: client.sessionId,
      blocked,
    });
    // Blocks are two-way: people already here who blocked the newcomer hide them too.
    for (const other of blocked) this.members.get(other)?.blocked.add(auth.userId);
    logger.info(`[presence] online ${auth.displayName} (${this.members.size} online)`);
    this.sendList(client);
    this.scheduleList();
  }

  override onLeave(client: Client) {
    const member = this.memberOf(client);
    if (!member) return;
    this.members.delete(member.id);
    for (const invite of [...this.invites.values()]) {
      if (invite.from === member.id) this.closeInvite(invite, 'unavailable');
      else if (invite.to === member.id) this.closeInvite(invite, 'unavailable');
    }
    this.scheduleList();
  }

  override onUncaughtException(error: RoomException, methodName: RoomMethodName) {
    const cause = error.cause ?? error;
    if (cause instanceof ServerError) return;
    reportError(cause, `presence.${methodName}`);
  }

  override onDispose() {
    this.listTimer?.clear();
    for (const invite of this.invites.values()) invite.timer.clear();
  }

  /** The list one player sees: menus first, then by name, without themself or blocks. */
  listFor(member: Member): OnlineList {
    const players: OnlinePlayer[] = [];
    for (const other of this.members.values()) {
      if (other.id === member.id || member.blocked.has(other.id)) continue;
      players.push({
        id: other.id,
        name: other.name,
        avatar: other.avatar,
        photoUrl: other.photoUrl,
        status: other.status,
        game: other.game,
      });
    }
    players.sort(
      (a, b) =>
        Number(a.status === 'playing') - Number(b.status === 'playing') ||
        a.name.localeCompare(b.name),
    );
    return { players: players.slice(0, ONLINE_LIST_LIMIT) };
  }

  private handleStatus(client: Client, payload: unknown) {
    const member = this.memberOf(client);
    const parsed = PresenceMessages.status.safeParse(payload);
    if (!member || !parsed.success) return;
    member.status = parsed.data.status;
    member.game = member.status === 'playing' ? (parsed.data.game ?? null) : null;
    if (parsed.data.name) member.name = parsed.data.name;
    if (parsed.data.avatar !== undefined) member.avatar = parsed.data.avatar;
    void this.refreshPhoto(member);
    // Sitting down at a table withdraws the invites waiting for you.
    if (member.status === 'playing') {
      for (const invite of [...this.invites.values()]) {
        if (invite.to === member.id) this.closeInvite(invite, 'unavailable');
      }
    }
    this.scheduleList();
  }

  private handleInvite(client: Client, payload: unknown) {
    const from = this.memberOf(client);
    const parsed = PresenceMessages.invite.safeParse(payload);
    if (!from || !parsed.success) return;
    const { to, code, players, game } = parsed.data;
    const target = this.members.get(to);
    const update = (status: InviteUpdate['status']) =>
      client.send(PresenceServerMessage.inviteUpdate, { to, status } satisfies InviteUpdate);

    if (
      !target ||
      target.id === from.id ||
      target.status !== 'menu' ||
      from.blocked.has(target.id) ||
      target.blocked.has(from.id)
    ) {
      return update('unavailable');
    }
    const open = [...this.invites.values()];
    if (open.some((i) => i.from === from.id && i.to === to)) return update('sent');
    if (open.filter((i) => i.from === from.id).length >= MAX_OPEN_INVITES) {
      return update('unavailable');
    }

    const id = randomUUID();
    const timer = this.clock.setTimeout(() => {
      const invite = this.invites.get(id);
      if (invite) this.closeInvite(invite, 'expired');
    }, PresenceRoom.inviteMs);
    this.invites.set(id, { id, from: from.id, to, code, players, game, timer });
    this.clientOf(target)?.send(PresenceServerMessage.invite, {
      inviteId: id,
      from: { id: from.id, name: from.name, avatar: from.avatar, photoUrl: from.photoUrl },
      code,
      players,
      game,
      expiresInMs: PresenceRoom.inviteMs,
    } satisfies InviteMessage);
    update('sent');
  }

  private handleReply(client: Client, payload: unknown) {
    const member = this.memberOf(client);
    const parsed = PresenceMessages.reply.safeParse(payload);
    if (!member || !parsed.success) return;
    const invite = this.invites.get(parsed.data.inviteId);
    if (!invite || invite.to !== member.id) return;
    this.invites.delete(invite.id);
    invite.timer.clear();
    this.notifyInviter(invite, parsed.data.accept ? 'accepted' : 'declined');
  }

  /** Ends an invite: tells the inviter how, and the invitee that it's gone. */
  private closeInvite(invite: Invite, status: 'expired' | 'unavailable') {
    this.invites.delete(invite.id);
    invite.timer.clear();
    this.notifyInviter(invite, status);
    const target = this.members.get(invite.to);
    if (target)
      this.clientOf(target)?.send(PresenceServerMessage.inviteGone, { inviteId: invite.id });
  }

  private notifyInviter(invite: Invite, status: InviteUpdate['status']) {
    const from = this.members.get(invite.from);
    if (!from) return;
    this.clientOf(from)?.send(PresenceServerMessage.inviteUpdate, {
      to: invite.to,
      status,
    } satisfies InviteUpdate);
  }

  private scheduleList() {
    if (this.listTimer) return;
    this.listTimer = this.clock.setTimeout(() => {
      this.listTimer = null;
      for (const client of this.clients) this.sendList(client);
    }, LIST_DEBOUNCE_MS);
  }

  private sendList(client: Client) {
    const member = this.memberOf(client);
    if (member) client.send(PresenceServerMessage.online, this.listFor(member));
  }

  private memberOf(client: Client): Member | undefined {
    for (const member of this.members.values()) {
      if (member.sessionId === client.sessionId) return member;
    }
    return undefined;
  }

  private clientOf(member: Member): Client | undefined {
    return this.clients.getById(member.sessionId);
  }

  /**
   * Picks up a photo changed since they came online (the app sends a status update when it
   * comes back to the menus).
   */
  private async refreshPhoto(member: Member) {
    const photoUrl = await this.photoOf(member.id);
    if (photoUrl === member.photoUrl || this.members.get(member.id) !== member) return;
    member.photoUrl = photoUrl;
    this.scheduleList();
  }

  private async photoOf(userId: string): Promise<string | null> {
    try {
      return (await (await getStore()).getProfile(userId))?.photoUrl ?? null;
    } catch (error) {
      reportError(error, 'presence profile');
      return null;
    }
  }

  private async blockedIds(userId: string): Promise<Set<string>> {
    try {
      return await (await getStore()).blockedIds(userId);
    } catch (error) {
      reportError(error, 'presence blocks');
      return new Set();
    }
  }
}
