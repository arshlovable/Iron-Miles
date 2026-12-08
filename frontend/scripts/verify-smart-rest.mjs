import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Lightweight smoke checks (run: node scripts/verify-smart-rest.mjs from frontend/)
const base = new URL('../src/lib/smartRestDuration.ts', import.meta.url);
const src = readFileSync(base, 'utf8');

const checks = [
  ['hypertrophy compound 120', /hypertrophy: \{ compound: 120/],
  ['strength compound 180', /strength: \{ compound: 180/],
  ['intensity +30 high', /high.*return 30/],
  ['intensity +60 very_high', /very_high.*return 60/],
];

let failed = 0;
for (const [label, pattern] of checks) {
  if (!pattern.test(src)) {
    console.error('FAIL', label);
    failed += 1;
  } else {
    console.log('OK', label);
  }
}

process.exit(failed ? 1 : 0);