import { randomUUID } from 'node:crypto';

import type { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';

import { openLocalDatabase, SqlStore, type MatchRecord } from '../src/store';

/** The Supabase migrations, run for real against an in-memory Postgres. */
describe('SqlStore', () => {
  let db: PGlite;
  let store: SqlStore;
  const maya = randomUUID();
  const omar = randomUUID();

  beforeEach(async () => {
    db = await openLocalDatabase();
    store = new SqlStore(db, { localAccounts: true });
  });

  const match = (winner: string, overrides: Partial<MatchRecord> = {}): MatchRecord => ({
    tableCode: 'ABC234',
    mode: 'private',
    rounds: 3,
    startedAt: new Date('2026-11-25T10:00:00Z'),
    players: [
      {
        seat: 0,
        playerId: maya,
        name: 'Maya',
        score: winner === maya ? 520 : 140,
        placement: winner === maya ? 1 : 2,
        won: winner === maya,
        roundsWon: 2,
        catches: 1,
      },
      {
        seat: 1,
        playerId: omar,
        name: 'Omar',
        score: winner === omar ? 505 : 90,
        placement: winner === omar ? 1 : 3,
        won: winner === omar,
        roundsWon: 1,
        catches: 0,
      },
      {
        seat: 2,
        playerId: null,
        name: 'Zoe',
        score: 60,
        placement: 4,
        won: false,
        roundsWon: 0,
        catches: 2,
      },
      {
        seat: 3,
        playerId: 'bot:3',
        name: 'Kai',
        score: 100,
        placement: 2,
        won: false,
        roundsWon: 0,
        catches: 0,
      },
    ],
    ...overrides,
  });

  it('starts every player at zero', async () => {
    const me = await store.getMe(maya);
    expect(me).toMatchObject({ id: maya, displayName: null, history: [], blocked: [] });
    expect(Object.values(me.stats).every((n) => n === 0)).toBe(true);
  });

  it('keeps a profile name', async () => {
    await store.saveProfile(maya, { displayName: 'Maya' });
    await store.saveProfile(maya, { displayName: 'Maya B' });
    expect((await store.getMe(maya)).displayName).toBe('Maya B');
  });

  it('keeps a profile picture apart from the name', async () => {
    await store.saveProfile(maya, { displayName: 'Maya', avatar: 3 });
    await store.saveProfile(maya, { avatar: 6 });
    await store.saveProfile(maya, { displayName: 'Maya C' });
    expect(await store.getMe(maya)).toMatchObject({ displayName: 'Maya C', avatar: 6 });
  });

  it('adds finished matches to stats and history', async () => {
    await store.recordMatch(match(maya));
    await store.recordMatch(match(omar, { startedAt: new Date('2026-11-25T11:00:00Z') }));

    const me = await store.getMe(maya);
    expect(me.stats).toEqual({
      matchesPlayed: 2,
      matchesWon: 1,
      roundsPlayed: 6,
      roundsWon: 4,
      points: 660,
      catches: 2,
    });
    expect(me.history).toHaveLength(2);
    const [latest] = me.history;
    expect(latest).toMatchObject({ won: false, placement: 2, score: 140, tableCode: 'ABC234' });
    expect(latest!.players.map((p) => p.name)).toEqual(['Omar', 'Maya', 'Kai', 'Zoe']);
    expect(latest!.players.find((p) => p.name === 'Kai')!.id).toBeNull();
  });

  it('blocks both ways and unblocks', async () => {
    await store.block(maya, { playerId: omar, name: 'Omar' });
    expect(await store.blockedWith(maya, [omar])).toBe(true);
    expect(await store.blockedWith(omar, [randomUUID(), maya])).toBe(true);
    expect(await store.blockedWith(omar, [randomUUID(), 'bot:1'])).toBe(false);
    expect((await store.getMe(maya)).blocked).toMatchObject([{ id: omar, name: 'Omar' }]);

    await store.unblock(maya, omar);
    expect(await store.blockedWith(maya, [omar])).toBe(false);
  });

  it('files reports for review', async () => {
    await store.report(maya, {
      playerId: omar,
      name: 'Omar',
      tableCode: 'ABC234',
      reason: 'offensiveName',
    });
    const { rows } = await db.query('select reporter_id, reported_id, reason from public.reports');
    expect(rows).toEqual([{ reporter_id: maya, reported_id: omar, reason: 'offensiveName' }]);
  });

  it('deletes an account and everything tied to it', async () => {
    await store.saveProfile(maya, { displayName: 'Maya' });
    await store.recordMatch(match(maya));
    await store.block(maya, { playerId: omar, name: 'Omar' });
    await store.report(omar, {
      playerId: maya,
      name: 'Maya',
      tableCode: 'ABC234',
      reason: 'other',
    });

    await store.deleteAccount(maya);

    const me = await store.getMe(maya);
    expect(me.displayName).toBeNull();
    expect(me.stats.matchesPlayed).toBe(0);
    expect(await store.blockedWith(omar, [maya])).toBe(false);
    // Omar's history no longer names Maya; the report stays, without her account.
    const omars = await store.getMe(omar);
    expect(omars.history[0]!.players.map((p) => p.name)).not.toContain('Maya');
    const { rows } = await db.query('select reported_id from public.reports');
    expect(rows).toEqual([{ reported_id: null }]);
  });

  it('on Supabase, saves only players who have an account', async () => {
    // Maya signed up; Omar is a test identity on staging with no account.
    await db.query('insert into auth.users (id) values ($1)', [maya]);
    const remote = new SqlStore(db, { localAccounts: false });

    await remote.saveProfile(omar, { displayName: 'Omar' });
    await remote.block(maya, { playerId: omar, name: 'Omar' });
    await remote.recordMatch(match(maya));
    await remote.report(maya, {
      playerId: omar,
      name: 'Omar',
      tableCode: 'ABC234',
      reason: 'other',
    });

    expect((await remote.getMe(maya)).stats.matchesWon).toBe(1);
    expect((await remote.getMe(maya)).blocked).toEqual([]);
    const omars = await remote.getMe(omar);
    expect(omars.displayName).toBeNull();
    expect(omars.stats.matchesPlayed).toBe(0);
    const { rows } = await db.query('select reported_id, reported_name from public.reports');
    expect(rows).toEqual([{ reported_id: null, reported_name: 'Omar' }]);
  });

  it("keeps the app's own Supabase roles out of these tables", async () => {
    await store.recordMatch(match(maya));
    await db.exec('set role authenticated');
    try {
      const { rows } = await db.query('select count(*)::int as n from public.player_stats');
      expect(rows).toEqual([{ n: 0 }]);
      await expect(
        db.query(
          "insert into public.blocks (blocker_id, blocked_id, blocked_name) values ($1, $2, 'x')",
          [maya, omar],
        ),
      ).rejects.toThrow(/row-level security/);
      await expect(db.query("select public.record_match('{}'::jsonb)")).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await db.exec('reset role');
    }
  });
});
