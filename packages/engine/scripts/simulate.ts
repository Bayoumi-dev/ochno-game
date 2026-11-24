/**
 * Plays many bot-vs-bot matches: a robustness run across table sizes and house rules,
 * then 1v1 duels (alternating seats) to check the bot levels are ordered.
 *   pnpm --filter @ochno/engine sim            # 10,000 matches
 *   pnpm --filter @ochno/engine sim -- 50000   # custom count
 */
import { createRandom, simulateMatch, type BotLevel } from '../src/index';

const LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];
const count = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 10_000);
const random = createRandom(2026);

// 1. Robustness: every combination of table size, levels and house rules.
let rounds = 0;
let actions = 0;
let longest = 0;
const started = performance.now();
for (let seed = 0; seed < count; seed++) {
  const players = 2 + Math.floor(random() * 3);
  const levels = Array.from({ length: players }, () => LEVELS[Math.floor(random() * 3)]!);
  const result = simulateMatch({
    seed,
    levels,
    rules: { stackDraws: random() < 0.5, drawUntilPlayable: random() < 0.25 },
  });
  rounds += result.rounds;
  actions += result.actions;
  longest = Math.max(longest, result.actions);
}
const seconds = (performance.now() - started) / 1000;

console.log(`Simulated ${count.toLocaleString()} matches in ${seconds.toFixed(1)}s, all finished`);
console.log(`  avg rounds per match:  ${(rounds / count).toFixed(1)}`);
console.log(`  avg actions per match: ${(actions / count).toFixed(0)} (longest ${longest})`);

// 2. Balance: 1v1 duels, swapping seats every game.
function duel(a: BotLevel, b: BotLevel, games = 1000): string {
  let aWins = 0;
  for (let seed = 0; seed < games; seed++) {
    const swapped = seed % 2 === 1;
    const result = simulateMatch({ seed: 1_000_000 + seed, levels: swapped ? [b, a] : [a, b] });
    if ((result.winnerId === 'bot0') !== swapped) aWins++;
  }
  return `${((100 * aWins) / games).toFixed(1)}%`;
}
console.log('  1v1 match win rate (1,000 matches each):');
console.log(`    normal vs easy:   ${duel('normal', 'easy')}`);
console.log(`    hard vs normal:   ${duel('hard', 'normal')}`);
console.log(`    normal vs normal: ${duel('normal', 'normal')} (should be ~50%)`);
