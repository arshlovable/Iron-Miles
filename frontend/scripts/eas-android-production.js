/**
 * Production Android App Bundle for Play internal testing.
 * Usage: node scripts/eas-android-production.js
 *
 * Does not submit to Play. Upload the AAB in Play Console.
 */
const { spawn } = require('child_process');
const path = require('path');

const frontendRoot = path.resolve(__dirname, '..');

const env = {
  ...process.env,
  EAS_NO_VCS: '1',
  EAS_PROJECT_ROOT: frontendRoot,
};

const args = [
  'eas-cli',
  'build',
  '--profile',
  'production',
  '--platform',
  'android',
  '--non-interactive',
];

const child = spawn('npx', args, {
  cwd: frontendRoot,
  env,
  stdio: 'inherit',
  shell: true,
});

child.on('exit', (code) => {
  process.exit(code ?? 1);
});
