import {
  HISTORY_LENGTH,
  type BlockRequest,
  type HistoryEntry,
  type MeResponse,
  type ReportRequest,
  type TableMode,
} from '@ochno/protocol';

import type { Db } from './db';

/** A finished match, as the room hands it over. Bots have `playerId: null`. */
export type MatchRecord = {
  tableCode: string;
  mode: TableMode;
  rounds: number;
  startedAt: Date;
  players: {
    seat: number;
    playerId: string | null;
    name: string;
    score: number;
    /** 1 for the winner. */
    placement: number;
    won: boolean;
    roundsWon: number;
    catches: number;
  }[];
};

export type ProfileUpdate = { displayName?: string; avatar?: number };

/** What tables and the online list show of a player, read from their saved profile. */
export type Profile = { displayName: string; avatar: number | null; photoUrl: string | null };

/** Everything the game server keeps about players. */
export interface Store {
  getMe(userId: string): Promise<MeResponse>;
  /** Updates the name and/or picture; a missing field keeps its value. */
  saveProfile(userId: string, profile: ProfileUpdate): Promise<void>;
  /** The saved profile, or null when the player has none yet. */
  getProfile(userId: string): Promise<Profile | null>;
  /**
   * Sets the profile photo's URL (null removes it). False when the player has no account
   * to save it on (test identities on staging).
   */
  setPhotoUrl(userId: string, photoUrl: string | null): Promise<boolean>;
  recordMatch(match: MatchRecord): Promise<void>;
  block(userId: string, request: BlockRequest): Promise<void>;
  unblock(userId: string, blockedId: string): Promise<void>;
  /** True when `userId` blocked any of `others`, or any of them blocked `userId`. */
  blockedWith(userId: string, others: readonly string[]): Promise<boolean>;
  /** Everyone this player blocked or was blocked by. */
  blockedIds(userId: string): Promise<Set<string>>;
  report(userId: string, request: ReportRequest): Promise<void>;
  /** Deletes the account and, through the database's cascades, everything tied to it. */
  deleteAccount(userId: string): Promise<void>;
}

export type SqlStoreOptions = {
  /**
   * Outside Supabase (development, tests) there's no sign-up: accounts are added to the
   * stand-in `auth.users` table the first time a player shows up. On Supabase, players
   * without an account (test identities on staging) play but aren't saved.
   */
  localAccounts: boolean;
  /** How to delete an account. Defaults to deleting the `auth.users` row. */
  deleteAuthUser?: (userId: string) => Promise<void>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (value: unknown) => new Date(value as string | Date).toISOString();

type StatsRow = {
  matches_played: number;
  matches_won: number;
  rounds_played: number;
  rounds_won: number;
  points: number;
  catches: number;
};

type HistoryRow = {
  match_id: string;
  ended_at: string | Date;
  table_code: string;
  won: boolean;
  placement: number;
  score: number;
  players: { id: string | null; name: string; score: number }[];
};

export class SqlStore implements Store {
  constructor(
    private readonly db: Db,
    private readonly options: SqlStoreOptions,
  ) {}

  async getMe(userId: string): Promise<MeResponse> {
    const [profile, stats, history, blocked] = await Promise.all([
      this.db.query<{ display_name: string; avatar: number | null; photo_url: string | null }>(
        'select display_name, avatar, photo_url from public.profiles where id = $1',
        [userId],
      ),
      this.db.query<StatsRow>('select * from public.player_stats where player_id = $1', [userId]),
      this.db.query<HistoryRow>(
        `select m.id as match_id, m.ended_at, m.table_code, me.won, me.placement, me.score,
                (select json_agg(json_build_object('id', o.player_id, 'name', o.name, 'score', o.score)
                                 order by o.placement, o.seat)
                   from public.match_players o where o.match_id = m.id) as players
           from public.match_players me
           join public.matches m on m.id = me.match_id
          where me.player_id = $1
          order by m.ended_at desc
          limit ${HISTORY_LENGTH}`,
        [userId],
      ),
      this.db.query<{ blocked_id: string; blocked_name: string; created_at: string | Date }>(
        `select blocked_id, blocked_name, created_at from public.blocks
          where blocker_id = $1 order by created_at desc`,
        [userId],
      ),
    ]);

    const s = stats.rows[0];
    return {
      id: userId,
      displayName: profile.rows[0]?.display_name ?? null,
      avatar: profile.rows[0]?.avatar ?? null,
      photoUrl: profile.rows[0]?.photo_url ?? null,
      stats: {
        matchesPlayed: s?.matches_played ?? 0,
        matchesWon: s?.matches_won ?? 0,
        roundsPlayed: s?.rounds_played ?? 0,
        roundsWon: s?.rounds_won ?? 0,
        points: s?.points ?? 0,
        catches: s?.catches ?? 0,
      },
      history: history.rows.map((r): HistoryEntry => ({
        matchId: r.match_id,
        endedAt: iso(r.ended_at),
        tableCode: r.table_code,
        won: r.won,
        placement: r.placement,
        score: r.score,
        players: r.players ?? [],
      })),
      blocked: blocked.rows.map((r) => ({
        id: r.blocked_id,
        name: r.blocked_name,
        blockedAt: iso(r.created_at),
      })),
    };
  }

  async saveProfile(userId: string, { displayName, avatar }: ProfileUpdate): Promise<void> {
    if (displayName === undefined && avatar === undefined) return;
    if (!(await this.accounts([userId])).has(userId)) return;
    await this.db.query(
      `insert into public.profiles (id, display_name, avatar) values ($1, coalesce($2, 'Player'), $3)
       on conflict (id) do update set
         display_name = coalesce($2, public.profiles.display_name),
         avatar = coalesce($3, public.profiles.avatar),
         updated_at = now()`,
      [userId, displayName ?? null, avatar ?? null],
    );
  }

  async getProfile(userId: string): Promise<Profile | null> {
    if (!UUID.test(userId)) return null;
    const { rows } = await this.db.query<{
      display_name: string;
      avatar: number | null;
      photo_url: string | null;
    }>('select display_name, avatar, photo_url from public.profiles where id = $1', [userId]);
    const row = rows[0];
    return row
      ? { displayName: row.display_name, avatar: row.avatar, photoUrl: row.photo_url }
      : null;
  }

  async setPhotoUrl(userId: string, photoUrl: string | null): Promise<boolean> {
    if (!(await this.accounts([userId])).has(userId)) return false;
    await this.db.query(
      `insert into public.profiles (id, display_name, photo_url) values ($1, 'Player', $2)
       on conflict (id) do update set photo_url = excluded.photo_url, updated_at = now()`,
      [userId, photoUrl],
    );
    return true;
  }

  async recordMatch(match: MatchRecord): Promise<void> {
    // Only real accounts get stats; anything else at the table (bots, test identities on
    // staging) is stored like a bot.
    const known = await this.accounts(
      match.players.flatMap((p) => (p.playerId ? [p.playerId] : [])),
    );
    const players = match.players.map((p) => ({
      ...p,
      playerId: p.playerId && known.has(p.playerId) ? p.playerId : null,
    }));
    await this.db.query('select public.record_match($1::jsonb)', [
      JSON.stringify({ ...match, startedAt: match.startedAt.toISOString(), players }),
    ]);
  }

  async block(userId: string, { playerId, name }: BlockRequest): Promise<void> {
    if (playerId === userId) return;
    const known = await this.accounts([userId, playerId]);
    if (!known.has(userId) || !known.has(playerId)) return;
    await this.db.query(
      `insert into public.blocks (blocker_id, blocked_id, blocked_name) values ($1, $2, $3)
       on conflict (blocker_id, blocked_id) do update set blocked_name = excluded.blocked_name`,
      [userId, playerId, name],
    );
  }

  async unblock(userId: string, blockedId: string): Promise<void> {
    if (!UUID.test(blockedId)) return;
    await this.db.query('delete from public.blocks where blocker_id = $1 and blocked_id = $2', [
      userId,
      blockedId,
    ]);
  }

  async blockedWith(userId: string, others: readonly string[]): Promise<boolean> {
    const ids = others.filter((id) => id !== userId && UUID.test(id));
    if (ids.length === 0 || !UUID.test(userId)) return false;
    const { rows } = await this.db.query<{ found: boolean }>(
      `select exists (
         select 1 from public.blocks
          where (blocker_id = $1 and blocked_id = any($2::uuid[]))
             or (blocked_id = $1 and blocker_id = any($2::uuid[]))
       ) as found`,
      [userId, ids],
    );
    return rows[0]?.found === true;
  }

  async blockedIds(userId: string): Promise<Set<string>> {
    if (!UUID.test(userId)) return new Set();
    const { rows } = await this.db.query<{ id: string }>(
      `select blocked_id as id from public.blocks where blocker_id = $1
       union select blocker_id as id from public.blocks where blocked_id = $1`,
      [userId],
    );
    return new Set(rows.map((r) => r.id));
  }

  async report(
    userId: string,
    { playerId, name, tableCode, reason }: ReportRequest,
  ): Promise<void> {
    const known = await this.accounts([userId, playerId]);
    if (!known.has(userId)) return;
    // A report about someone without an account still keeps their name and table.
    await this.db.query(
      `insert into public.reports (reporter_id, reported_id, reported_name, table_code, reason)
       values ($1, $2, $3, $4, $5)`,
      [userId, known.has(playerId) ? playerId : null, name, tableCode, reason],
    );
  }

  async deleteAccount(userId: string): Promise<void> {
    if (!UUID.test(userId)) return;
    if (this.options.deleteAuthUser) await this.options.deleteAuthUser(userId);
    else await this.db.query('delete from auth.users where id = $1', [userId]);
  }

  /**
   * Which of `ids` are accounts. Locally every player becomes one on first sight; on
   * Supabase only real sign-ins are (staging also lets test identities play, unsaved).
   */
  private async accounts(ids: string[]): Promise<Set<string>> {
    const uuids = [...new Set(ids.filter((id) => UUID.test(id)))];
    if (uuids.length === 0) return new Set();
    if (this.options.localAccounts) {
      await this.db.query(
        'insert into auth.users (id) select unnest($1::uuid[]) on conflict (id) do nothing',
        [uuids],
      );
      return new Set(uuids);
    }
    const { rows } = await this.db.query<{ id: string }>(
      'select id from auth.users where id = any($1::uuid[])',
      [uuids],
    );
    return new Set(rows.map((r) => r.id));
  }
}
