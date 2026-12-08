/**
 * Production iOS build for App Store (IPA via EAS).
 * Usage: node scripts/eas-ios-production.js
 *
 * Does NOT submit to App Store Connect. After the build succeeds, submit with:
 *   npx eas-cli submit --platform ios --profile production
 * once these App Store Connect / Apple values exist (do not commit secrets):
 *   - Apple ID (the App Store Connect user email)
 *   - Apple Team ID (10-character team id from developer.apple.com)
 *   - App Store Connect App ID (numeric ascAppId)
 *   - App Store Connect API key (Issuer ID, Key ID, .p8) configured in EAS
 *
 * Bundle identifier (already in app.json): com.ironmiles.app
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
  'ios',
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
