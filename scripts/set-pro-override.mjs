#!/usr/bin/env node
/**
 * Grant server-controlled Pro override to a user by email (service role only).
 * Apply supabase/migrations/20260912220000_profiles_pro_override.sql first.
 *
 * Usage (PowerShell):
 *   $env:SUPABASE_URL="https://dwooodyaesfnofsyhyyn.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY="<service role key>"
 *   node scripts/set-pro-override.mjs arsh24.ag@gmail.com
 */

import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'frontend', 'package.json'));
const { createClient } = require('@supabase/supabase-js');

function fail(message) {
  console.error(message);
  process.exit(1);
}

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  fail('Usage: node scripts/set-pro-override.mjs <email>');
}

const url = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!url || !serviceRoleKey) {
  fail(
    'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the shell (never in frontend/.env).',
  );
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data: listData, error: listError } = await supabase.auth.admin.listUsers({
  page: 1,
  perPage: 1000,
});
if (listError) fail(`auth.admin.listUsers failed: ${listError.message}`);

const authUser = listData.users.find((u) => u.email?.toLowerCase() === email);
if (!authUser) {
  fail(`No auth user found for email: ${email}`);
}

const { data: profile, error: profileError } = await supabase
  .from('profiles')
  .select('id, full_name, pro_override')
  .eq('id', authUser.id)
  .maybeSingle();

if (profileError) {
  fail(`profiles select failed: ${profileError.message}`);
}
if (!profile) {
  fail(`No profiles row for ${email} (id=${authUser.id}). Sign in once so ensureProfile runs.`);
}

const { data: updated, error: updateError } = await supabase
  .from('profiles')
  .update({ pro_override: true })
  .eq('id', authUser.id)
  .select('id, full_name, pro_override')
  .single();

if (updateError) {
  fail(`profiles update failed: ${updateError.message}`);
}

console.log('Pro override enabled:');
console.log(JSON.stringify({ email, userId: updated.id, pro_override: updated.pro_override }, null, 2));
