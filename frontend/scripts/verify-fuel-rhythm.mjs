// Checks the Fuel Rhythm calculation (src/lib/fuel-rhythm.ts) against the real gauge counting rules.
// Usage (from frontend/): node scripts/verify-fuel-rhythm.mjs
// Re-runs itself under several timezones (incl. DST-change dates) to prove local-date bucketing.
// Only the Supabase client is stubbed; fuel-logs.ts / fuel-rhythm.ts run unmodified.
import { spawnSync } from 'node:child_process';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

const ZONES = ['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Asia/Kolkata', 'Pacific/Auckland'];

if (!process.env.FR_CHILD) {
  let failed = 0;
  for (const tz of ZONES) {
    console.log(`\n=== TZ=${tz} ===`);
    const r = spawnSync(process.execPath, ['--no-warnings', fileURLToPath(import.meta.url)], {
      env: { ...process.env, TZ: tz, FR_CHILD: '1' },
      stdio: 'inherit',
    });
    if (r.status !== 0) failed += 1;
  }
  console.log(failed ? `\n${failed} timezone run(s) FAILED` : '\nAll timezone runs passed');
  process.exit(failed ? 1 : 0);
}

// ── child: single timezone ───────────────────────────────────────────────────────────────────
const hooks = `
export async function resolve(specifier, context, next) {
  if (/(^|\\/)supabase$/.test(specifier)) {
    return { url: 'data:text/javascript,export const supabase = {};', shortCircuit: true };
  }
  if (specifier.startsWith('.') && !/\\.[a-z]+$/.test(specifier)) {
    try { return await next(specifier + '.ts', context); } catch {}
  }
  return next(specifier, context);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks), import.meta.url);

const { buildFuelRhythm, getRhythmDayStarts, getRhythmHistoryRange, localDateKey, rhythmFeedback } = await import(
  '../src/lib/fuel-rhythm.ts'
);

let failed = 0;
const check = (cond, label, detail = '') => {
  if (cond) console.log('OK  ', label);
  else {
    failed += 1;
    console.error('FAIL', label, detail);
  }
};

let idSeq = 0;
/** Log at a LOCAL wall-clock time: new Date(y, m, d, h, mi) -> ISO instant (what Postgres would store). */
const log = (y, m, d, h = 12, mi = 0, type = 'meal', ms = 0) => ({
  id: `l${++idSeq}`,
  log_type: type,
  created_at: new Date(y, m, d, h, mi, 0, ms).toISOString(),
});
const meals = (n, y, m, d) => Array.from({ length: n }, (_, i) => log(y, m, d, 7 + i * 3));
const NOW = new Date(2026, 11, 6, 21, 0, 0); // Sun Dec 6 2026, 9pm local

const run = (logs, extra = {}) => buildFuelRhythm({ logs, now: NOW, ...extra });
const byKey = (s) => Object.fromEntries(s.days.map((x) => [x.dateKey, x]));

// 1. New user, no records: nothing fabricated, nothing complete.
{
  const s = run([]);
  check(s.daysOnTarget === 0 && s.days.every((d) => d.status === 'empty'), 'no records -> 0/7, all empty');
  check(s.days.length === 7 && s.days[6].isToday && s.days[6].dateKey === '2026-12-06', 'seven days, last is today');
  check(new Set(s.days.map((d) => d.dateKey)).size === 7, 'seven distinct calendar dates');
  check(s.days[0].dateKey === '2026-11-30', 'window starts 6 days before today', s.days[0].dateKey);
  check(s.feedback === 'Every meal logged is a step forward.', 'no-record feedback is encouraging');
}

// 2-4. Partial, exact target, exceeding target (meals only).
{
  const s = run([...meals(2, 2026, 11, 5), ...meals(4, 2026, 11, 4), ...meals(6, 2026, 11, 3)]);
  const d = byKey(s);
  check(d['2026-12-05'].status === 'partial' && d['2026-12-05'].progressLabel === '2/4', 'partial day shows 2/4');
  check(d['2026-12-04'].status === 'complete', 'exactly at target is complete');
  check(d['2026-12-03'].status === 'complete' && d['2026-12-03'].progressLabel === '6/4', 'exceeding target is complete');
  check(s.daysOnTarget === 2, 'daysOnTarget counts only complete days');
}

// 5. Snacks follow the gauge exactly: snack = 0.5 meal-equivalent, never a full meal.
{
  let s = run([...meals(3, 2026, 11, 5), log(2026, 11, 5, 20, 0, 'snack')]);
  check(s.days[5].status === 'partial' && s.days[5].progressLabel === '3.5/4', '3 meals + 1 snack = 3.5/4, not complete');
  s = run([...meals(3, 2026, 11, 5), log(2026, 11, 5, 19, 0, 'snack'), log(2026, 11, 5, 20, 0, 'snack')]);
  check(s.days[5].status === 'complete', '3 meals + 2 snacks = 4 meal-equivalents (same as gauge Full Tank)');
  s = run(Array.from({ length: 6 }, (_, i) => log(2026, 11, 5, 8 + i, 0, 'snack')));
  check(s.days[5].status === 'partial' && s.days[5].progressLabel === '3/4', '6 snacks = 3 equivalents, still partial');
  s = run(meals(4, 2026, 11, 5).map((l) => ({ ...l, log_type: 'snack' })));
  check(s.days[5].status === 'partial', '4 snacks alone do NOT reach a 4-meal target');
}

// 6. Missing one or many days never resets progress (not a consecutive streak).
{
  const logs = [
    ...meals(4, 2026, 10, 30), // Mon Nov 30: complete
    ...meals(4, 2026, 11, 1), //  Tue Dec 1: complete
    // Wed Dec 2: missed entirely
    ...meals(4, 2026, 11, 3), //  Thu Dec 3: complete
    ...meals(1, 2026, 11, 4), //  Fri Dec 4: partial (1/4)
    ...meals(4, 2026, 11, 5), //  Sat Dec 5: complete
    // Sun Dec 6 (today): nothing yet
  ];
  const s = run(logs);
  const pattern = s.days.map((d) => d.status[0]).join('');
  check(pattern === 'ccecpce', 'per-day statuses: complete/complete/empty/complete/partial/complete/empty', pattern);
  check(s.daysOnTarget === 4, 'gaps do not reset: Nov30, Dec1, Dec3, Dec5 still count (4/7)', String(s.daysOnTarget));
  check(s.feedback === "You're building consistency.", '3-4 days feedback');
}

// 7. Feedback thresholds.
check(rhythmFeedback(7) === 'Strong rhythm. Keep it rolling.', '7 days feedback');
check(rhythmFeedback(5) === 'Strong rhythm. Keep it rolling.', '5 days feedback');
check(rhythmFeedback(4) === "You're building consistency.", '4 days feedback');
check(rhythmFeedback(3) === "You're building consistency.", '3 days feedback');
check(rhythmFeedback(2) === 'Every meal logged is a step forward.', '2 days feedback');
check(rhythmFeedback(0) === 'Every meal logged is a step forward.', '0 days feedback');

// 8. Duplicates (same id) are never double counted; deleting a log lowers the count.
{
  const base = meals(4, 2026, 11, 5);
  let s = run([...base, ...base]);
  check(s.days[5].meals === 4 && s.days[5].status === 'complete', 'duplicate records (same id) counted once');
  s = run(base.slice(0, 3));
  check(s.days[5].status === 'partial' && s.days[5].progressLabel === '3/4', 'deleting a meal recalculates (4 -> 3)');
  check(s.daysOnTarget === 0, 'deleted meal drops the day from on-target');
  s = run([...base.slice(0, 3), log(2026, 11, 5, 21, 30)]);
  check(s.days[5].status === 'complete', 'logging the 4th meal completes the day');
}

// 9. Today is in-progress, not a failure; counted when complete.
{
  const s = run(meals(2, 2026, 11, 6));
  check(s.days[6].isToday && s.days[6].status === 'partial' && s.daysOnTarget === 0, 'today partial is not complete');
  const s2 = run(meals(4, 2026, 11, 6));
  check(s2.days[6].status === 'complete' && s2.daysOnTarget === 1, 'today at target counts');
}

// 10. Midnight boundaries use LOCAL time.
{
  const a = log(2026, 11, 5, 23, 59, 'meal', 999); // 11:59:59.999pm Dec 5
  const b = log(2026, 11, 6, 0, 0, 'meal', 0); // 12:00:00.000am Dec 6
  const s = run([a, b]);
  const d = byKey(s);
  check(d['2026-12-05'].meals === 1 && d['2026-12-06'].meals === 1, 'logs either side of local midnight land on different days');
  const late = run([log(2026, 11, 5, 23, 30)]);
  check(byKey(late)['2026-12-05'].meals === 1, '11:30pm local stays on its local date regardless of UTC date');
  const early = run([log(2026, 11, 5, 0, 30)]);
  check(byKey(early)['2026-12-05'].meals === 1, '12:30am local stays on its local date regardless of UTC date');
}

// 11. Rolling window at midnight: same logs, next day -> window shifts, oldest day drops off.
{
  const logs = meals(4, 2026, 10, 30); // Nov 30
  const before = buildFuelRhythm({ logs, now: new Date(2026, 11, 6, 23, 59, 59) }); // window Nov30..Dec6
  const after = buildFuelRhythm({ logs, now: new Date(2026, 11, 7, 0, 0, 1) }); //     window Dec1..Dec7
  check(before.days[0].dateKey === '2026-11-30' && before.daysOnTarget === 1, 'Nov 30 inside window at Dec 6 11:59:59pm');
  check(after.days[0].dateKey === '2026-12-01' && after.days[6].dateKey === '2026-12-07', 'window rolls to Dec 1..Dec 7 just after midnight');
  check(!after.days.some((d) => d.dateKey === '2026-11-30') && after.daysOnTarget === 0, 'Nov 30 drops off and no longer counts');
}

// 12. Different targets (current target applied consistently).
{
  const logs = meals(3, 2026, 11, 5);
  check(run(logs, { target: 3 }).days[5].status === 'complete', 'target 3: three meals complete');
  check(run(logs, { target: 4 }).days[5].status === 'partial', 'target 4: three meals partial');
  check(run(logs, { target: 6 }).days[5].progressLabel === '3/6', 'target 6: fraction uses target');
  check(run(logs, { target: 6 }).target === 6, 'summary exposes target');
}

// 13. Account age: days before signup are not failures and never counted.
{
  const created = new Date(2026, 11, 4, 15, 0).toISOString(); // joined Dec 4
  const s = run(meals(4, 2026, 11, 5), { accountCreatedAt: created });
  const d = byKey(s);
  check(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].every((k) => d[k].status === 'before_account'), 'days before signup marked before_account');
  check(d['2026-12-04'].status === 'empty' && d['2026-12-05'].status === 'complete', 'signup day onward evaluated normally');
  check(s.hasPreAccountDays === true && s.daysOnTarget === 1, 'pre-account flag set; only real days counted');
  const old = run([], { accountCreatedAt: new Date(2025, 0, 1).toISOString() });
  check(old.hasPreAccountDays === false, 'established account has no pre-account days');
  const bad = run([], { accountCreatedAt: 'not-a-date' });
  check(bad.hasPreAccountDays === false, 'invalid account date is ignored safely');
  // Signed up at 11:30pm local on Dec 5: Dec 5 itself is a real day.
  const late = run([], { accountCreatedAt: new Date(2026, 11, 5, 23, 30).toISOString() });
  check(byKey(late)['2026-12-05'].status === 'empty', 'signup at 11:30pm local: that local date is not "before account"');
}

// 14. Invalid timestamps are ignored, not crashed on.
{
  const s = run([{ id: 'x', log_type: 'meal', created_at: 'garbage' }, ...meals(1, 2026, 11, 5)]);
  check(s.days[5].meals === 1, 'invalid created_at ignored');
}

// 15. Logs outside the 7-day window are ignored.
{
  const s = run([...meals(4, 2026, 10, 29), ...meals(4, 2026, 11, 8)]);
  check(s.daysOnTarget === 0, 'logs older than the window / in the future are ignored');
}

// 16. Window is DST-safe: always 7 distinct consecutive local dates, even across DST changes.
for (const [label, now] of [
  ['US fall-back week', new Date(2026, 10, 3, 12, 0)],
  ['US spring-forward week', new Date(2026, 2, 10, 12, 0)],
  ['EU fall-back week', new Date(2026, 9, 28, 12, 0)],
  ['AU spring-forward week', new Date(2026, 9, 6, 12, 0)],
]) {
  const starts = getRhythmDayStarts(now);
  const keys = starts.map(localDateKey);
  let consecutive = true;
  for (let i = 1; i < starts.length; i++) {
    const exp = new Date(starts[0].getFullYear(), starts[0].getMonth(), starts[0].getDate() + i);
    if (localDateKey(exp) !== keys[i]) consecutive = false;
  }
  check(starts.length === 7 && new Set(keys).size === 7 && consecutive, `DST-safe 7 distinct consecutive dates (${label})`, keys.join(','));
  check(starts.every((s) => s.getHours() === 0 || s.getHours() === 1 || s.getHours() === 23), `day starts are local midnight-ish (${label})`);
}

// 17. History range = [oldest local midnight, start of today).
{
  const { start, endExclusive } = getRhythmHistoryRange(NOW);
  check(localDateKey(start) === '2026-11-30' && localDateKey(endExclusive) === '2026-12-06', 'history range covers 6 prior days');
  check(endExclusive.getHours() === 0 && endExclusive.getMinutes() === 0, 'history range ends at today local midnight');
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll Fuel Rhythm checks passed');
process.exit(failed ? 1 : 0);
