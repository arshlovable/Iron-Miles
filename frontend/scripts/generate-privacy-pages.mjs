/**
 * Generates static public privacy policy pages for Google Play / web hosting.
 * Run: node scripts/generate-privacy-pages.mjs
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(__dirname, '..', 'public');
const policy = JSON.parse(
  readFileSync(path.join(__dirname, '..', 'src', 'data', 'privacyPolicyContent.json'), 'utf8'),
);

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderBullets(items) {
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
}

function renderSections() {
  return policy.sections
    .map((section) => {
      const paragraphs = (section.paragraphs ?? [])
        .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
        .join('');
      const subsections = (section.subsections ?? [])
        .map(
          (subsection) =>
            `<div class="subsection"><h3>${escapeHtml(subsection.title)}</h3>${renderBullets(subsection.bullets)}</div>`,
        )
        .join('');
      const bullets = section.bullets ? renderBullets(section.bullets) : '';
      const contact =
        section.number === 12
          ? `<div class="contact">
            <p><strong>${escapeHtml(policy.contact.operator)}</strong></p>
            <p>${escapeHtml(policy.contact.supportLabel)}</p>
            <p>Email: <a href="mailto:${escapeHtml(policy.contact.email)}">${escapeHtml(policy.contact.email)}</a></p>
            <p>Website: <a href="${escapeHtml(policy.contact.website)}">${escapeHtml(policy.contact.website)}</a></p>
          </div>`
          : '';

      return `<section class="block">
      <h2>${section.number}. ${escapeHtml(section.title)}</h2>
      ${paragraphs}
      ${subsections}
      ${bullets}
      ${contact}
    </section>`;
    })
    .join('\n');
}

function buildHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Iron Miles Privacy Policy</title>
  <meta name="description" content="Iron Miles Privacy Policy for the Iron Miles mobile application and related services." />
  <style>
    :root {
      color-scheme: dark;
      --bg: #0c0b09;
      --text: #d8d2c8;
      --muted: #9a9080;
      --gold: #d4a843;
      --border: #2a2820;
      --max: 720px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
    }
    main {
      max-width: var(--max);
      margin: 0 auto;
      padding: 32px 20px 48px;
    }
    h1 {
      color: #fff;
      font-size: 1.75rem;
      margin: 0 0 8px;
    }
    .updated {
      color: var(--muted);
      font-style: italic;
      margin: 0 0 24px;
      font-size: 0.95rem;
    }
    .intro-title {
      color: var(--gold);
      font-size: 1.05rem;
      margin: 0 0 10px;
    }
    .intro {
      margin: 0 0 28px;
    }
    .block {
      margin-bottom: 24px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .block:last-of-type {
      border-bottom: none;
    }
    h2 {
      color: var(--gold);
      font-size: 0.95rem;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin: 0 0 12px;
    }
    h3 {
      color: #fff;
      font-size: 1rem;
      margin: 12px 0 8px;
    }
    p { margin: 0 0 10px; }
    ul {
      margin: 0 0 12px;
      padding-left: 1.25rem;
    }
    li { margin-bottom: 6px; }
    a { color: var(--gold); }
    .contact p { margin: 0 0 6px; }
    footer {
      margin-top: 28px;
      color: var(--muted);
      font-size: 0.9rem;
    }
  </style>
</head>
<body>
  <main>
    <h1>Privacy Policy</h1>
    <p class="updated">Last Updated: ${escapeHtml(policy.lastUpdated)}</p>
    <p class="intro-title">Iron Miles Privacy Policy</p>
    <p class="intro">${escapeHtml(policy.intro)}</p>
    ${renderSections()}
    <footer>
      <p>&copy; ${new Date().getFullYear()} ${escapeHtml(policy.contact.operator)}. All rights reserved.</p>
    </footer>
  </main>
</body>
</html>`;
}

function buildDeleteAccountHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Delete Your Iron Miles Account</title>
  <meta name="description" content="How to permanently delete your Iron Miles account and associated data. No login required." />
  <style>
    :root {
      color-scheme: dark;
      --bg: #0c0b09;
      --text: #d8d2c8;
      --muted: #9a9080;
      --gold: #d4a843;
      --border: #2a2820;
      --max: 720px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
    }
    main {
      max-width: var(--max);
      margin: 0 auto;
      padding: 32px 20px 48px;
    }
    h1 {
      color: #fff;
      font-size: 1.75rem;
      margin: 0 0 8px;
    }
    .updated {
      color: var(--muted);
      font-style: italic;
      margin: 0 0 24px;
      font-size: 0.95rem;
    }
    .block {
      margin-bottom: 24px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .block:last-of-type { border-bottom: none; }
    h2 {
      color: var(--gold);
      font-size: 0.95rem;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin: 0 0 12px;
    }
    p { margin: 0 0 10px; }
    ol, ul { margin: 0 0 12px; padding-left: 1.25rem; }
    li { margin-bottom: 6px; }
    a { color: var(--gold); }
    .steps {
      background: #13120f;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 4px 16px 8px;
    }
    footer {
      margin-top: 28px;
      color: var(--muted);
      font-size: 0.9rem;
    }
  </style>
</head>
<body>
  <main>
    <h1>Delete Your Iron Miles Account</h1>
    <p class="updated">Last Updated: ${escapeHtml(policy.lastUpdated)}</p>
    <p><strong>Iron Miles</strong> is a mobile app developed by <strong>${escapeHtml(policy.contact.operator)}</strong>. This page explains how to permanently delete your Iron Miles account and associated data. You do not need to sign in on this website.</p>

    <section class="block">
      <h2>How to delete your account</h2>
      <p><strong>In the app (recommended)</strong></p>
      <ol class="steps">
        <li>Open the Iron Miles app and sign in.</li>
        <li>Tap the settings gear on the home screen.</li>
        <li>Under <strong>Account</strong>, tap <strong>Delete Account</strong>.</li>
        <li>Review what will be deleted, then tap <strong>Delete My Account</strong> and confirm.</li>
      </ol>
      <p>Your account and associated Iron Miles data are deleted immediately. This cannot be undone.</p>
      <p><strong>By email</strong></p>
      <p>If you cannot open the app, email <a href="mailto:${escapeHtml(policy.contact.email)}?subject=Delete%20my%20Iron%20Miles%20account">${escapeHtml(policy.contact.email)}</a> from the email address on your Iron Miles account. Use the subject line <strong>Delete my Iron Miles account</strong>. ${escapeHtml(policy.contact.operator)} will delete the account and associated app data.</p>
    </section>

    <section class="block">
      <h2>Data that is deleted</h2>
      <ul>
        <li>Your Iron Miles account, including name, email, and sign-in details</li>
        <li>Driver profile, goals, and equipment preferences</li>
        <li>Generated and saved workouts</li>
        <li>Workout history and Iron Miles earned</li>
        <li>Fuel and meal log entries</li>
      </ul>
    </section>

    <section class="block">
      <h2>Data that may be kept</h2>
      <p>Deleting your Iron Miles account does not cancel an active Google Play subscription. Cancel it separately in the Google Play Store under Payments and subscriptions, or billing may continue.</p>
      <p>Purchase and billing records held by Google Play or our subscription provider (RevenueCat) may be retained by those services under their own policies. Iron Miles does not keep a copy of your profile, workouts, history, or fuel logs after deletion.</p>
    </section>

    <section class="block">
      <h2>Contact</h2>
      <p><strong>${escapeHtml(policy.contact.operator)}</strong></p>
      <p>${escapeHtml(policy.contact.supportLabel)}</p>
      <p>Email: <a href="mailto:${escapeHtml(policy.contact.email)}">${escapeHtml(policy.contact.email)}</a></p>
      <p>Privacy policy: <a href="https://ironmiles.app/privacypolicy">https://ironmiles.app/privacypolicy</a></p>
    </section>

    <footer>
      <p>&copy; ${new Date().getFullYear()} ${escapeHtml(policy.contact.operator)}. All rights reserved.</p>
    </footer>
  </main>
</body>
</html>`;
}

function buildSupportHtml() {
  const supportEmail = 'ironmiles104@gmail.com';
  const mailto = `mailto:${supportEmail}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Iron Miles Support</title>
  <meta name="description" content="Get help and contact support for the Iron Miles fitness app for truck drivers." />
  <style>
    :root {
      color-scheme: dark;
      --bg: #0c0b09;
      --text: #d8d2c8;
      --muted: #9a9080;
      --gold: #d4a843;
      --green: #27503b;
      --border: #2a2820;
      --max: 720px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
    }
    main {
      max-width: var(--max);
      margin: 0 auto;
      padding: 32px 20px 48px;
    }
    .brand {
      color: var(--gold);
      font-size: 0.85rem;
      letter-spacing: 0.2em;
      text-transform: uppercase;
      margin: 0 0 4px;
      font-weight: 700;
    }
    h1 {
      color: #fff;
      font-size: 1.75rem;
      margin: 0 0 20px;
    }
    .intro {
      margin: 0 0 28px;
      color: var(--text);
    }
    .block {
      margin-bottom: 24px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .block:last-of-type { border-bottom: none; }
    h2 {
      color: var(--gold);
      font-size: 0.95rem;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      margin: 0 0 12px;
    }
    p { margin: 0 0 10px; }
    a { color: var(--gold); }
    a:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
    .email-display {
      color: #fff;
      font-weight: 600;
      margin: 8px 0 12px;
    }
    .btn {
      display: inline-block;
      margin: 8px 0 4px;
      padding: 12px 18px;
      background: var(--green);
      color: #f0eadd;
      text-decoration: none;
      border-radius: 6px;
      font-weight: 600;
      font-size: 0.95rem;
      border: 1px solid #3a6b52;
    }
    .btn:hover { filter: brightness(1.08); }
    .hint {
      color: var(--muted);
      font-size: 0.92rem;
      margin-top: 8px;
    }
    .links-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .links-list li { margin-bottom: 10px; }
    footer {
      margin-top: 32px;
      padding-top: 20px;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-size: 0.9rem;
    }
    footer p { margin: 0 0 8px; }
    footer .footer-brand {
      color: #fff;
      font-weight: 700;
      margin-bottom: 4px;
    }
    footer .footer-tagline {
      color: var(--muted);
      font-size: 0.88rem;
      margin-bottom: 12px;
    }
  </style>
</head>
<body>
  <main>
    <p class="brand">Iron Miles</p>
    <h1>Support</h1>
    <p class="intro">Need help with Iron Miles? We're here to help. Choose one of the options below to contact us.</p>

    <section class="block" aria-labelledby="email-support-heading">
      <h2 id="email-support-heading">Email Support</h2>
      <p>For questions about your account, subscriptions, workouts, Fuel, technical issues, or anything else related to Iron Miles, contact us by email.</p>
      <p class="email-display"><a href="${mailto}">${supportEmail}</a></p>
      <a class="btn" href="${mailto}">Email Iron Miles Support</a>
    </section>

    <section class="block" aria-labelledby="google-chat-heading">
      <h2 id="google-chat-heading">Google Chat</h2>
      <p>Prefer to chat? You can also contact Iron Miles through Google Chat using our support email.</p>
      <p class="email-display">${supportEmail}</p>
      <p class="hint">Open Google Chat and start a conversation with ${supportEmail}.</p>
      <p class="hint">Open Google Chat, then search for <strong>${supportEmail}</strong> to start a conversation.</p>
    </section>

    <section class="block" aria-labelledby="response-time-heading">
      <h2 id="response-time-heading">Response Time</h2>
      <p>We aim to respond to support requests as soon as possible. Response times may vary depending on request volume.</p>
    </section>

    <section class="block" aria-labelledby="useful-links-heading">
      <h2 id="useful-links-heading">Useful Links</h2>
      <ul class="links-list">
        <li><a href="/privacypolicy">Privacy Policy</a></li>
        <li><a href="/delete-account">Account Deletion</a></li>
      </ul>
    </section>

    <footer>
      <p class="footer-brand">Iron Miles</p>
      <p class="footer-tagline">Fitness Journey for Truck Drivers</p>
      <p>Support: <a href="${mailto}">${supportEmail}</a></p>
      <p>&copy; 2026 Iron Miles. All rights reserved.</p>
    </footer>
  </main>
</body>
</html>`;
}

const html = buildHtml();

for (const route of ['privacy', 'privacypolicy']) {
  const dir = path.join(publicRoot, route);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
}

const deleteDir = path.join(publicRoot, 'delete-account');
mkdirSync(deleteDir, { recursive: true });
writeFileSync(path.join(deleteDir, 'index.html'), buildDeleteAccountHtml(), 'utf8');

const supportDir = path.join(publicRoot, 'support');
mkdirSync(supportDir, { recursive: true });
writeFileSync(path.join(supportDir, 'index.html'), buildSupportHtml(), 'utf8');

console.log('Generated public privacy pages at /privacy and /privacypolicy');
console.log('Generated public account deletion page at /delete-account');
console.log('Generated public support page at /support');
