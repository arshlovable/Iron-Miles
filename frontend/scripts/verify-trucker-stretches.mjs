// Checks the Trucker Stretches routine data without a test framework.
// Usage (from frontend/): node scripts/verify-trucker-stretches.mjs   (Node 22.6+ / 24 strips TS types)
import { readFileSync } from 'node:fs';
import {
  STRETCH_ROUTINES,
  estimateRoutineMinutes,
  estimateRoutineSeconds,
  parsePrescription,
  formatPrescription,
} from '../src/data/truckerStretchRoutines.ts';

let failed = 0;
const ok = (label) => console.log('OK  ', label);
const fail = (label, detail = '') => {
  failed += 1;
  console.error('FAIL', label, detail);
};
const check = (cond, label, detail) => (cond ? ok(label) : fail(label, detail));

// 1. Every referenced exercise exists in the v1 library (no invented exercises).
const lib = readFileSync(new URL('../src/data/exerciseLibraryV1.ts', import.meta.url), 'utf8');
const libNames = new Set([...lib.matchAll(/^\s+name: '([^']+)'/gm)].map((m) => m[1]));
const libActive = new Map();
for (const block of lib.split(/\n  \{\n/).slice(1)) {
  const name = block.match(/name: '([^']+)'/)?.[1];
  const active = /is_active: true/.test(block);
  if (name) libActive.set(name, active);
}

for (const r of STRETCH_ROUTINES) {
  const names = r.items.map((i) => i.name);
  check(new Set(names).size === names.length, `${r.title}: no duplicate exercises in routine`);
  for (const n of names) {
    check(libNames.has(n), `${r.title}: "${n}" exists in v1 library`);
    check(libActive.get(n) === true, `${r.title}: "${n}" is active in v1 library`);
  }

  // 2. Computed duration lands inside the stated target.
  const mins = estimateRoutineMinutes(r.items);
  const secs = estimateRoutineSeconds(r.items);
  check(
    mins >= r.targetMinutes.min && mins <= r.targetMinutes.max,
    `${r.title}: ~${mins} min (${secs}s) within ${r.targetMinutes.min}-${r.targetMinutes.max} min`,
  );
}

// 3. Fuel Stop Reset needs no mat / floor work.
const fuel = STRETCH_ROUTINES.find((r) => r.id === 'fuel-stop-reset');
check(!!fuel && fuel.items.every((i) => !i.needsFloor), 'Fuel Stop Reset has no floor/mat exercises');

// 4. Prescription parsing.
const p1 = parsePrescription('30 sec per side');
check(p1.kind === 'hold' && p1.amount === 30 && p1.sides === 2, 'parse "30 sec per side"', JSON.stringify(p1));
const p2 = parsePrescription('10 each way');
check(p2.kind === 'reps' && p2.amount === 10 && p2.sides === 2, 'parse "10 each way"', JSON.stringify(p2));
const p3 = parsePrescription('40 sec');
check(p3.kind === 'hold' && p3.amount === 40 && p3.sides === 1, 'parse "40 sec"', JSON.stringify(p3));
const p4 = parsePrescription('20 reps');
check(p4.kind === 'reps' && p4.amount === 20 && p4.sides === 1, 'parse "20 reps"', JSON.stringify(p4));
check(parsePrescription('').amount === 30, 'empty prescription falls back safely');
check(formatPrescription({ sets: 2, reps: '40 sec' }) === '2 × 40 sec', 'format multi-set prescription');
check(formatPrescription({ sets: 1, reps: '40 sec' }) === '40 sec', 'format single-set prescription');

// 5. Empty routine never reports 0 minutes.
check(estimateRoutineMinutes([]) === 1, 'empty routine minutes clamp to 1');

console.log(failed ? `\n${failed} check(s) failed` : '\nAll trucker stretch checks passed');
process.exit(failed ? 1 : 0);
