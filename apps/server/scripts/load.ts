/**
 * Load test: many tables of headless players against a running game server.
 *
 *   pnpm --filter @ochno/server load -- --tables 200 --seconds 120 [--url http://localhost:2567]
 *
 * Each table has `--people` players (default 4) who create/join a private table and play
 * like people do: the engine's bot picks the move, after a human-like pause. Players use
 * development identities, so the server must accept them (development, or staging with
 * ALLOW_DEV_TOKENS_IN_PRODUCTION=true).
 *
 * Reports how long the server takes to answer a move (send → your updated state), errors,
 * drops, and the server's own memory and event-loop lag from /health. Exits non-zero when
 * the run misses the targets below.
 */
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

import { ColyseusSDK, type Room } from '@colyseus/sdk';
import { chooseBotAction, createRandom, type PlayerView } from '@ochno/engine';
import { PROTOCOL_VERSION, ROOM_NAME, type HealthResponse } from '@ochno/protocol';

/** What "passed" means: a move is answered within 250 ms for 95% of moves, nobody drops. */
const TARGET_P95_MS = 250;
const TARGET_LOOP_LAG_MS = 100;

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:2567' },
    tables: { type: 'string', default: '100' },
    people: { type: 'string', default: '4' },
    seconds: { type: 'string', default: '90' },
    /** New tables per second while ramping up. */
    ramp: { type: 'string', default: '20' },
    /** Players' thinking time before a move, ms (min-max). */
    think: { type: 'string', default: '600-1500' },
  },
});

const httpUrl = values.url.replace(/\/$/, '');
const tables = Number(values.tables);
const people = Math.min(4, Math.max(2, Number(values.people)));
const seconds = Number(values.seconds);
const rampPerSecond = Number(values.ramp);
const [thinkMin, thinkMax] = values.think.split('-').map(Number) as [number, number];

const latencies: number[] = [];
const counts = { moves: 0, errors: 0, drops: 0, joinFailures: 0, rounds: 0, refused: 0 };
const errorCodes = new Map<string, number>();
const rooms: Room[] = [];
let stopping = false;
const random = createRandom(Date.now() | 0);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const think = () => thinkMin + Math.random() * (thinkMax - thinkMin);

function sdk() {
  const client = new ColyseusSDK(httpUrl);
  client.auth.token = `dev:${randomUUID()}`;
  return client;
}

/** One headless person at a table. */
function play(room: Room, onStarted?: () => void) {
  rooms.push(room);
  // The version of the move we're waiting on, and when we sent it.
  let waiting: { version: number; sentAt: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  room.onMessage('welcome', () => undefined);
  room.onMessage('lobby', () => onStarted?.());
  room.onMessage('emote', () => undefined);
  room.onMessage('error', (m: { code: string }) => {
    counts.errors++;
    errorCodes.set(m.code, (errorCodes.get(m.code) ?? 0) + 1);
    if (m.code === 'staleState' || m.code === 'notYourTurn') counts.refused++;
    waiting = null;
  });
  room.onMessage('state', (m: { view: PlayerView }) => {
    const v = m.view;
    if (waiting && v.version > waiting.version) {
      latencies.push(performance.now() - waiting.sentAt);
      waiting = null;
    }
    if (timer) clearTimeout(timer);
    if (stopping) return;
    if (v.status === 'roundOver') {
      counts.rounds++;
      timer = setTimeout(() => room.send('nextRound', {}), 2000);
      return;
    }
    if (v.status === 'matchOver') {
      timer = setTimeout(() => room.send('rematch', {}), 2000);
      return;
    }
    const action = chooseBotAction(v, 'normal', random);
    if (!action || action.type === 'nextRound') return;
    timer = setTimeout(() => {
      if (stopping) return;
      const stateVersion = v.version;
      counts.moves++;
      waiting = { version: stateVersion, sentAt: performance.now() };
      if (action.type === 'play') {
        room.send('play', { stateVersion, cardId: action.cardId, chosenSuit: action.chosenSuit });
      } else if (action.type === 'draw' || action.type === 'pass') {
        room.send(action.type, { stateVersion });
      } else if (action.type === 'callOchno') {
        waiting = null;
        room.send('callOchno', {});
      } else if (action.type === 'catchOchno') {
        waiting = null;
        room.send('catchOchno', { targetId: action.targetId });
      }
    }, think());
  });
  room.onLeave((code: number) => {
    if (!stopping) counts.drops++;
    if (!stopping) console.warn(`dropped (${code})`);
  });
}

async function openTable(n: number) {
  const opts = (name: string) => ({ protocolVersion: PROTOCOL_VERSION, displayName: name });
  try {
    const host = await sdk().create(ROOM_NAME, opts(`Host${n}`));
    play(host);
    for (let i = 1; i < people; i++) {
      play(await sdk().joinById(host.roomId, opts(`P${n}x${i}`)));
    }
    host.send('start', {
      fillWithBots: true,
      botLevel: 'normal',
      rules: { stackDraws: false, drawUntilPlayable: false },
    });
  } catch (error) {
    counts.joinFailures++;
    if (counts.joinFailures <= 5) console.warn(`table ${n} failed to open: ${String(error)}`);
  }
}

async function health(): Promise<HealthResponse | null> {
  try {
    return (await (await fetch(`${httpUrl}/health`)).json()) as HealthResponse;
  } catch {
    return null;
  }
}

function percentile(sorted: number[], p: number) {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]!;
}

const before = await health();
if (!before) {
  console.error(`No game server at ${httpUrl}`);
  process.exit(2);
}
console.log(
  `Load test: ${tables} tables × ${people} people (${tables * people} connections), ` +
    `${seconds}s, against ${httpUrl}`,
);

const startedAt = Date.now();
const opening: Promise<void>[] = [];
for (let n = 0; n < tables; n++) {
  opening.push(openTable(n));
  if ((n + 1) % rampPerSecond === 0) await sleep(1000);
}
await Promise.all(opening);
console.log(`All tables open after ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);

let peakMemory = 0;
let peakLag = 0;
const report = setInterval(async () => {
  const h = await health();
  if (!h) return console.warn('health check failed');
  peakMemory = Math.max(peakMemory, h.memoryMb ?? 0);
  peakLag = Math.max(peakLag, h.eventLoopLagMs ?? 0);
  const recent = latencies.slice(-500).sort((a, b) => a - b);
  console.log(
    `${Math.round((Date.now() - startedAt) / 1000)}s  rooms ${h.rooms}  players ${h.players}  ` +
      `mem ${h.memoryMb} MB  loop lag p99 ${h.eventLoopLagMs} ms  ` +
      `moves ${counts.moves}  p95 ${percentile(recent, 95).toFixed(0)} ms`,
  );
}, 10_000);

await sleep(seconds * 1000);
stopping = true;
clearInterval(report);
const after = await health();
await Promise.allSettled(rooms.map((r) => r.leave()));

const sorted = latencies.sort((a, b) => a - b);
const p95 = percentile(sorted, 95);
const passed =
  counts.joinFailures === 0 &&
  counts.drops === 0 &&
  p95 <= TARGET_P95_MS &&
  peakLag <= TARGET_LOOP_LAG_MS;

console.log('\nResults');
console.log(`  tables opened      ${tables - counts.joinFailures}/${tables}`);
console.log(`  moves answered     ${sorted.length} (${counts.rounds} rounds finished)`);
console.log(
  `  answer time        p50 ${percentile(sorted, 50).toFixed(0)} ms · p95 ${p95.toFixed(0)} ms · ` +
    `p99 ${percentile(sorted, 99).toFixed(0)} ms · max ${(sorted.at(-1) ?? 0).toFixed(0)} ms`,
);
console.log(
  `  errors             ${counts.errors}${errorCodes.size ? ` (${[...errorCodes].map(([c, n]) => `${c} ${n}`).join(', ')})` : ''}`,
);
console.log(`  drops              ${counts.drops}`);
console.log(
  `  server memory      peak ${peakMemory} MB (was ${before.memoryMb} MB, now ${after?.memoryMb} MB)`,
);
console.log(`  event-loop lag     peak p99 ${peakLag} ms`);
console.log(
  passed
    ? `PASSED (p95 ≤ ${TARGET_P95_MS} ms, loop lag ≤ ${TARGET_LOOP_LAG_MS} ms, no drops)`
    : 'FAILED',
);
process.exit(passed ? 0 : 1);
