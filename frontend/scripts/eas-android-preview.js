/**
 * Packs only this Expo app for EAS (skips git-root .git + monorepo siblings).
 * Usage: node scripts/eas-android-preview.js
 *        node scripts/eas-android-preview.js --inspect
 */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');

const frontendRoot = path.resolve(__dirname, '..');
const inspect = process.argv.includes('--inspect');
const inspectOut = path.join(os.tmpdir(), 'eas-frontend-only');

const env = {
  ...process.env,
  EAS_NO_VCS: '1',
  EAS_PROJECT_ROOT: frontendRoot,
};

const args = inspect
  ? [
      'eas-cli',
      'build:inspect',
      '--platform',
      'android',
      '--profile',
      'preview',
      '--stage',
      'archive',
      '--output',
      inspectOut,
    ]
  : ['eas-cli', 'build', '--profile', 'preview', '--platform', 'android'];

const child = spawn('npx', args, {
  cwd: frontendRoot,
  env,
  stdio: 'inherit',
  shell: true,
});

child.on('exit', (code) => {
  process.exit(code ?? 1);
});
