/**
 * One-time exercise video migration (local mp4 -> Supabase Storage + exercises.video_url).
 *
 * Does not read frontend/.env, Expo env files, or EAS env files.
 * Never embed the service role key. Pass it only as a shell environment variable:
 *
 *   $env:SUPABASE_URL="https://<project>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY="<temporary key>"
 *   node scripts/migrate-exercise-videos.mjs --status
 *   node scripts/migrate-exercise-videos.mjs --resume
 *   node scripts/migrate-exercise-videos.mjs --resume --dry-run
 *   node scripts/migrate-exercise-videos.mjs --resume --apply
 *
 * Defaults to dry-run (no upload, no UPDATE).
 * --apply is refused unless --test, --all, or --resume is also set.
 * --status is read-only and exits before any upload.
 * Rows that already have video_url are skipped and not re-uploaded.
 * Local assets are never deleted.
 */
import { createRequire } from 'node:module';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const BUCKET = 'exercise-videos';
const TEST_SLUGS = ['push_up', 'band_face_pull', 'arnold_press'];
const MAX_UPLOAD_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [1000, 2000, 4000];
const FLAGS = ['--apply', '--dry-run', '--test', '--all', '--resume', '--status'];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const videosDir = path.join(root, 'frontend', 'assets', 'exercise-videos');
const libraryPath = path.join(root, 'frontend', 'src', 'data', 'exerciseLibraryV1.ts');

function fail(message) {
  console.error(message);
  process.exit(1);
}

function parseArgs(argv) {
  for (const arg of argv) {
    if (arg.startsWith('eyJ') || /service[_-]?role/i.test(arg) || arg.includes('sb_secret')) {
      fail('Refusing to accept secrets on the command line. Set SUPABASE_SERVICE_ROLE_KEY in the shell only.');
    }
  }

  const flags = new Set(argv);
  const apply = flags.has('--apply');
  const dryRunFlag = flags.has('--dry-run');
  const test = flags.has('--test');
  const all = flags.has('--all');
  const resume = flags.has('--resume');
  const status = flags.has('--status');
  const scopes = [test, all, resume].filter(Boolean).length;

  if (status && (apply || test || all || resume)) {
    fail('Refusing --status with another mode. --status only queries and exits.');
  }
  if (apply && dryRunFlag) {
    fail('Refusing --apply together with --dry-run.');
  }
  if (scopes > 1) {
    fail('Refusing mixed scopes. Use only one of --test, --all, or --resume.');
  }
  if (apply && scopes === 0) {
    fail('Refusing --apply without --test, --all, or --resume.');
  }

  const unknown = argv.filter((arg) => !FLAGS.includes(arg));
  if (unknown.length > 0) {
    fail(`Unknown argument(s): ${unknown.join(', ')}`);
  }

  return { apply, test, all, resume, status, dryRun: status || !apply };
}

function quoteFilename(name) {
  return JSON.stringify(name);
}

function parseLibrary(source) {
  const blockRe =
    /slug:\s*'([^']+)'[\s\S]*?name:\s*'([^']+)'[\s\S]*?equipment_type:\s*'([^']+)'[\s\S]*?video_file:\s*'([^']*)'/g;
  const entries = [];
  let match = blockRe.exec(source);
  while (match) {
    entries.push({
      slug: match[1],
      name: match[2],
      equipmentType: match[3],
      videoFile: match[4],
    });
    match = blockRe.exec(source);
  }
  return entries;
}

function indexLibrary(entries) {
  const byFile = new Map();
  const bySlug = new Map();
  for (const entry of entries) {
    const fileHits = byFile.get(entry.videoFile) ?? [];
    fileHits.push(entry);
    byFile.set(entry.videoFile, fileHits);

    const slugHits = bySlug.get(entry.slug) ?? [];
    slugHits.push(entry);
    bySlug.set(entry.slug, slugHits);
  }
  return { byFile, bySlug };
}

function publicObjectUrl(supabaseUrl, filename) {
  const encoded = encodeURIComponent(filename);
  return `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${BUCKET}/${encoded}`;
}

function readProcessEnv() {
  if (process.env.EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY) {
    fail(
      'Refusing EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY. Do not put the service role key in Expo env. Set SUPABASE_SERVICE_ROLE_KEY in the shell only.',
    );
  }

  return {
    url: process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || '',
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  };
}

async function listMp4Files(dir) {
  let names;
  try {
    names = await readdir(dir);
  } catch (error) {
    fail(`Could not read ${videosDir}: ${error instanceof Error ? error.message : error}`);
  }

  return names.filter((name) => name.toLowerCase().endsWith('.mp4')).sort((a, b) => a.localeCompare(b));
}

function pickDbRow(rows) {
  const active = rows.filter((row) => row.is_active === true);
  const pool = active.length > 0 ? active : rows;
  if (pool.length === 1) return { row: pool[0], ambiguous: false, inactiveOnly: active.length === 0 };
  if (pool.length > 1) return { row: null, ambiguous: true, inactiveOnly: false };
  return { row: null, ambiguous: false, inactiveOnly: false };
}

function matchDbRow(libraryEntry, exercises) {
  const slugRows = exercises.filter((row) => row.slug === libraryEntry.slug);
  if (slugRows.length > 1) {
    return { status: 'ambiguous', reason: `duplicate exercises.slug=${libraryEntry.slug}`, rows: slugRows };
  }
  if (slugRows.length === 1) {
    const picked = pickDbRow(slugRows);
    if (picked.ambiguous) {
      return { status: 'ambiguous', reason: `multiple active rows for slug=${libraryEntry.slug}`, rows: slugRows };
    }
    if (picked.row && !picked.inactiveOnly) {
      return { status: 'matched', row: picked.row, via: 'slug' };
    }
  }

  const nameRows = exercises.filter(
    (row) => row.is_active === true && row.name === libraryEntry.name,
  );
  if (nameRows.length === 1) {
    return { status: 'matched', row: nameRows[0], via: 'name' };
  }
  if (nameRows.length > 1) {
    return { status: 'ambiguous', reason: `multiple active exercises.name=${libraryEntry.name}`, rows: nameRows };
  }
  return { status: 'unmatched', reason: 'no unique active exercises row for slug or name' };
}

function printInventory({
  files,
  library,
  byFile,
  missingLocal,
  fileResults,
  dbQueried,
}) {
  console.log('--- inventory (before any upload or database write) ---');
  console.log(`TOTAL LOCAL VIDEOS: ${files.length}`);
  console.log(`LIBRARY EXERCISES: ${library.length}`);

  const libraryMatched = fileResults.filter((item) => item.libraryStatus === 'matched');
  const libraryUnmatched = fileResults.filter((item) => item.libraryStatus === 'unmatched');
  const libraryAmbiguous = fileResults.filter((item) => item.libraryStatus === 'ambiguous');

  console.log(`MATCHED (library file -> unique exercise): ${libraryMatched.length}`);
  console.log(`UNMATCHED (local file has no unique library video_file): ${libraryUnmatched.length}`);
  console.log(`AMBIGUOUS (library file mapped to more than one exercise): ${libraryAmbiguous.length}`);
  console.log(`LIBRARY VIDEOS MISSING ON DISK: ${missingLocal.length}`);

  if (libraryUnmatched.length > 0) {
    console.log('UNMATCHED FILES:');
    for (const item of libraryUnmatched) console.log(`  ${quoteFilename(item.filename)}`);
  }
  if (libraryAmbiguous.length > 0) {
    console.log('AMBIGUOUS FILES:');
    for (const item of libraryAmbiguous) {
      console.log(`  ${quoteFilename(item.filename)} -> ${item.libraryReason}`);
    }
  }
  if (missingLocal.length > 0) {
    console.log('EXERCISES EXPECTING VIDEOS BUT MISSING LOCAL FILES:');
    for (const entry of missingLocal) {
      console.log(`  ${entry.slug} expected ${quoteFilename(entry.videoFile)}`);
    }
  }

  if (!dbQueried) {
    console.log('DB MATCH: skipped (SUPABASE_SERVICE_ROLE_KEY or SUPABASE_URL not set in the shell). Local matching only.');
  }
}

async function loadSupabase(url, serviceRoleKey) {
  const require = createRequire(path.join(root, 'frontend', 'package.json'));
  const { createClient } = require('@supabase/supabase-js');
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function fetchExercises(supabase) {
  const { data, error } = await supabase
    .from('exercises')
    .select('id, slug, name, is_active, video_url');
  if (error) {
    throw new Error(describeError(error));
  }
  return data ?? [];
}

function hasVideoUrl(row) {
  return typeof row?.video_url === 'string' && row.video_url.trim().length > 0;
}

function sanitize(text) {
  return String(text ?? '')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/sb_secret_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/service[_-]?role[=:]\s*\S+/gi, 'service_role=[redacted]');
}

function describeError(error) {
  if (!error) return 'unknown error';
  if (typeof error === 'string') return sanitize(error);
  const parts = [];
  if (error.name) parts.push(`name=${sanitize(error.name)}`);
  if (error.message) parts.push(`message=${sanitize(error.message)}`);
  if (error.status || error.statusCode) parts.push(`status=${error.status || error.statusCode}`);
  const cause = error.cause;
  if (cause && typeof cause === 'object') {
    if (cause.code) parts.push(`cause.code=${sanitize(cause.code)}`);
    if (cause.errno != null) parts.push(`cause.errno=${sanitize(cause.errno)}`);
    if (cause.syscall) parts.push(`cause.syscall=${sanitize(cause.syscall)}`);
    if (cause.name) parts.push(`cause.name=${sanitize(cause.name)}`);
    if (cause.message) parts.push(`cause.message=${sanitize(cause.message)}`);
  } else if (cause) {
    parts.push(`cause=${sanitize(cause)}`);
  }
  return parts.join(' ') || 'unknown error';
}

function classifyMigration(library, diskSet, exercises) {
  const migrated = [];
  const missing = [];
  const unmatched = [];
  const ambiguous = [];

  for (const entry of library) {
    const dbMatch = matchDbRow(entry, exercises);
    const onDisk = diskSet.has(entry.videoFile);
    if (dbMatch.status === 'ambiguous') {
      ambiguous.push({ entry, reason: dbMatch.reason, onDisk });
      continue;
    }
    if (dbMatch.status !== 'matched') {
      unmatched.push({ entry, reason: dbMatch.reason, onDisk });
      continue;
    }
    if (hasVideoUrl(dbMatch.row)) {
      migrated.push({ entry, row: dbMatch.row, onDisk });
    } else {
      missing.push({ entry, row: dbMatch.row, onDisk });
    }
  }

  return { migrated, missing, unmatched, ambiguous };
}

function printMigrationStatus(classified) {
  console.log('--- migration status (read-only, no upload) ---');
  console.log(`TOTAL MAPPED VIDEOS: ${classified.migrated.length + classified.missing.length + classified.unmatched.length + classified.ambiguous.length}`);
  console.log(`ALREADY MIGRATED: ${classified.migrated.length}`);
  console.log(`STILL MISSING: ${classified.missing.length}`);
  if (classified.missing.length > 0) {
    console.log('MISSING FILES/SLUGS:');
    for (const item of classified.missing) {
      const diskNote = item.onDisk ? '' : ' (local file missing)';
      console.log(`  ${item.entry.slug} ${quoteFilename(item.entry.videoFile)}${diskNote}`);
    }
  }
  if (classified.unmatched.length > 0) {
    console.log('UNMATCHED LIBRARY ROWS:');
    for (const item of classified.unmatched) {
      console.log(`  ${item.entry.slug} ${item.reason}`);
    }
  }
  if (classified.ambiguous.length > 0) {
    console.log('AMBIGUOUS LIBRARY ROWS:');
    for (const item of classified.ambiguous) {
      console.log(`  ${item.entry.slug} ${item.reason}`);
    }
  }
}

async function listBucketNames(supabase) {
  const names = new Set();
  let offset = 0;
  const limit = 1000;
  for (;;) {
    const { data, error } = await supabase.storage.from(BUCKET).list('', {
      limit,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error) {
      throw new Error(describeError(error));
    }
    for (const item of data ?? []) {
      if (item?.name && !item.id?.endsWith?.('/') && item.name !== '.emptyFolderPlaceholder') {
        names.add(item.name);
      }
    }
    if (!data || data.length < limit) break;
    offset += data.length;
  }
  return names;
}

async function uploadWithRetry(supabase, filename, bytes) {
  let lastError = null;
  for (let attempt = 1; attempt <= MAX_UPLOAD_ATTEMPTS; attempt += 1) {
    const upload = await supabase.storage.from(BUCKET).upload(filename, bytes, {
      contentType: 'video/mp4',
      upsert: false,
    });
    if (!upload.error) {
      return { ok: true, alreadyThere: false };
    }
    const alreadyThere = /already exists|duplicate|resource already exists/i.test(upload.error.message || '');
    if (alreadyThere) {
      return { ok: true, alreadyThere: true };
    }
    lastError = upload.error;
    if (attempt < MAX_UPLOAD_ATTEMPTS) {
      const delay = RETRY_DELAYS_MS[attempt - 1];
      console.log(`UPLOAD RETRY ${attempt + 1}/3: ${describeError(upload.error)}`);
      await sleep(delay);
    }
  }
  return { ok: false, error: lastError };
}

async function writeVideoUrlIfEmpty(supabase, row, videoUrl) {
  const currentUrl = row.video_url;
  if (hasVideoUrl(row)) {
    console.log('DB UPDATE SKIPPED existing video_url');
    return;
  }

  let updateQuery = supabase.from('exercises').update({ video_url: videoUrl }).eq('id', row.id);
  updateQuery = currentUrl == null ? updateQuery.is('video_url', null) : updateQuery.eq('video_url', currentUrl);

  const { error: updateError } = await updateQuery;
  if (updateError) {
    console.log(`DB UPDATE FAIL: ${describeError(updateError)}`);
    return;
  }

  const { data: confirmed, error: confirmError } = await supabase
    .from('exercises')
    .select('id, video_url')
    .eq('id', row.id)
    .maybeSingle();

  if (confirmError) {
    console.log(`DB UPDATE FAIL: ${describeError(confirmError)}`);
    return;
  }
  if (confirmed?.video_url === videoUrl) {
    console.log('DB UPDATE OK');
  } else if (hasVideoUrl(confirmed)) {
    console.log('DB UPDATE SKIPPED existing video_url');
  } else {
    console.log('DB UPDATE FAIL: video_url was not written');
  }
}

async function main() {
  const { apply, test, all, resume, status, dryRun } = parseArgs(process.argv.slice(2));
  const { url, serviceRoleKey } = readProcessEnv();
  const canQueryDb = Boolean(url && serviceRoleKey);

  if ((status || resume || apply) && !canQueryDb) {
    fail('Refusing without credentials. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the shell. Do not put the key in frontend/.env.');
  }

  const [files, librarySource] = await Promise.all([
    listMp4Files(videosDir),
    readFile(libraryPath, 'utf8'),
  ]);
  const library = parseLibrary(librarySource);
  if (library.length === 0) {
    fail(`Could not parse exercise entries from ${libraryPath}`);
  }

  const { byFile, bySlug } = indexLibrary(library);
  const diskSet = new Set(files);

  const fileResults = files.map((filename) => {
    const hits = byFile.get(filename) ?? [];
    if (hits.length === 1) {
      return { filename, libraryStatus: 'matched', entry: hits[0] };
    }
    if (hits.length > 1) {
      return {
        filename,
        libraryStatus: 'ambiguous',
        libraryReason: hits.map((entry) => entry.slug).join(', '),
      };
    }
    return { filename, libraryStatus: 'unmatched' };
  });

  const missingLocal = library.filter((entry) => !diskSet.has(entry.videoFile));
  const duplicateLibrarySlugs = [...bySlug.entries()].filter(([, hits]) => hits.length > 1);

  printInventory({
    files,
    library,
    byFile,
    missingLocal,
    fileResults,
    dbQueried: canQueryDb,
  });

  if (duplicateLibrarySlugs.length > 0) {
    console.log('AMBIGUOUS LIBRARY SLUGS:');
    for (const [slug, hits] of duplicateLibrarySlugs) {
      console.log(`  ${slug} (${hits.length} library rows)`);
    }
  }

  let exercises = [];
  let supabase = null;
  if (canQueryDb) {
    supabase = await loadSupabase(url, serviceRoleKey);
    try {
      exercises = await fetchExercises(supabase);
    } catch (error) {
      fail(`DB MATCH FAIL: ${error instanceof Error ? error.message : error}`);
    }
    console.log(`DB ROWS LOADED: ${exercises.length}`);
  }

  let classified = null;
  if (canQueryDb) {
    classified = classifyMigration(library, diskSet, exercises);
    printMigrationStatus(classified);
    if (status) {
      console.log('LOCAL ASSETS DELETED: NO');
      return;
    }
  }

  if (test) {
    console.log(`TEST MODE slugs: ${TEST_SLUGS.join(', ')}`);
    const foundSlugs = new Set(
      fileResults.filter((item) => item.entry && TEST_SLUGS.includes(item.entry.slug)).map((item) => item.entry.slug),
    );
    for (const slug of TEST_SLUGS) {
      if (!foundSlugs.has(slug)) {
        const entry = library.find((entry) => entry.slug === slug);
        console.log(`TEST FILE MISSING: ${slug} expected ${quoteFilename(entry?.videoFile ?? '')}`);
      }
    }
  }

  if (all || resume) {
    console.log('RESUME/FULL: existing video_url rows are skipped and not re-uploaded; only empty video_url rows are eligible');
  }
  console.log(
    dryRun
      ? `MODE: DRY RUN (no upload, no database write)${resume ? ' resume' : ''}`
      : resume
        ? 'MODE: RESUME APPLY (missing video_url only)'
        : all
          ? 'MODE: APPLY (skip existing video_url)'
          : 'MODE: APPLY (test exercises only)',
  );

  let bucketNames = null;
  if (supabase && (resume || !dryRun)) {
    try {
      bucketNames = await listBucketNames(supabase);
      console.log(`BUCKET OBJECTS LISTED: ${bucketNames.size}`);
    } catch (error) {
      console.log(`BUCKET LIST FAIL: ${error instanceof Error ? error.message : describeError(error)}`);
      console.log('Continuing with upload-exists check only.');
    }
  }

  let matched = 0;
  let unmatched = 0;
  let ambiguous = 0;

  for (const item of fileResults) {
    console.log(`FILE FOUND: ${quoteFilename(item.filename)}`);

    if (item.libraryStatus !== 'matched') {
      if (item.libraryStatus === 'ambiguous') {
        ambiguous += 1;
        console.log(`AMBIGUOUS: ${quoteFilename(item.filename)} library slugs ${item.libraryReason}`);
      } else {
        unmatched += 1;
        console.log(`UNMATCHED: ${quoteFilename(item.filename)} has no exerciseLibraryV1.video_file`);
      }
      console.log('UPLOAD SKIPPED');
      console.log('DB UPDATE SKIPPED');
      continue;
    }

    const inScope = !test || TEST_SLUGS.includes(item.entry.slug);
    let dbMatch = null;
    if (canQueryDb) {
      dbMatch = matchDbRow(item.entry, exercises);
      if (dbMatch.status === 'ambiguous') {
        ambiguous += 1;
        console.log(`AMBIGUOUS: ${item.entry.slug} ${dbMatch.reason}`);
        console.log('UPLOAD SKIPPED');
        console.log('DB UPDATE SKIPPED');
        continue;
      }
      if (dbMatch.status !== 'matched') {
        unmatched += 1;
        console.log(`UNMATCHED: ${item.entry.slug} ${dbMatch.reason}`);
        console.log('UPLOAD SKIPPED');
        console.log('DB UPDATE SKIPPED');
        continue;
      }
      matched += 1;
      console.log(
        `MATCHED: slug=${item.entry.slug} name=${JSON.stringify(item.entry.name)} id=${dbMatch.row.id} via=${dbMatch.via}`,
      );
    } else {
      matched += 1;
      console.log(
        `MATCHED: slug=${item.entry.slug} name=${JSON.stringify(item.entry.name)} equipment=${item.entry.equipmentType} (library only)`,
      );
    }

    if (!inScope) {
      console.log('UPLOAD SKIPPED (outside test set)');
      console.log('DB UPDATE SKIPPED (outside test set)');
      continue;
    }

    const existingUrl = dbMatch?.row?.video_url?.trim?.() ? dbMatch.row.video_url.trim() : '';
    if (existingUrl) {
      console.log('UPLOAD SKIPPED');
      console.log('DB UPDATE SKIPPED existing video_url');
      continue;
    }

    const alreadyInBucket = bucketNames?.has(item.filename) ?? false;
    if (dryRun) {
      const previewUrl = url ? publicObjectUrl(url, item.filename) : '(set SUPABASE_URL to preview public URL)';
      if (alreadyInBucket) {
        console.log(`UPLOAD DRY RUN: already in bucket, would not re-upload ${quoteFilename(item.filename)}`);
      } else {
        console.log(`UPLOAD DRY RUN: would upload ${quoteFilename(item.filename)} -> ${BUCKET}`);
      }
      console.log(`PUBLIC URL (not written): ${previewUrl}`);
      console.log('DB UPDATE DRY RUN: would set exercises.video_url');
      continue;
    }

    let uploaded = alreadyInBucket;
    if (alreadyInBucket) {
      console.log('UPLOAD SKIPPED (already in bucket, not overwritten)');
    } else {
      const bytes = await readFile(path.join(videosDir, item.filename));
      const upload = await uploadWithRetry(supabase, item.filename, bytes);
      if (!upload.ok) {
        console.log(`UPLOAD FAIL: ${describeError(upload.error)}`);
        console.log('DB UPDATE SKIPPED');
        continue;
      }
      uploaded = true;
      console.log(upload.alreadyThere ? 'UPLOAD OK (already present, not overwritten)' : 'UPLOAD OK');
    }

    if (!uploaded) {
      console.log('DB UPDATE SKIPPED');
      continue;
    }

    const { data: publicData } = supabase.storage.from(BUCKET).getPublicUrl(item.filename);
    const videoUrl = publicData?.publicUrl || publicObjectUrl(url, item.filename);
    console.log(`PUBLIC URL: ${videoUrl}`);
    await writeVideoUrlIfEmpty(supabase, dbMatch.row, videoUrl);
  }

  console.log('--- summary ---');
  console.log(`TOTAL LOCAL VIDEOS: ${files.length}`);
  console.log(`MATCHED: ${matched}`);
  console.log(`UNMATCHED: ${unmatched}`);
  console.log(`AMBIGUOUS: ${ambiguous}`);
  console.log(`LIBRARY VIDEOS MISSING ON DISK: ${missingLocal.length}`);
  console.log(`MODE: ${dryRun ? 'DRY RUN' : 'APPLY'}`);
  console.log(`TEST MODE: ${test ? 'YES' : 'NO'}`);
  console.log(`FULL MODE: ${all ? 'YES' : 'NO'}`);
  console.log(`RESUME MODE: ${resume ? 'YES' : 'NO'}`);
  console.log('LOCAL ASSETS DELETED: NO');
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
