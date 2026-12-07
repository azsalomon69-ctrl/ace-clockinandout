// Browser previews only: never sends messages or creates invitations.
import fs from 'node:fs';

import path from 'node:path';

import os from 'node:os';

import assert from 'node:assert/strict';

import { createRequire } from 'node:module';

import { buildInvitationEmail } from '../../backend/server/invitation-email.js';

const {chromium: chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');

const out = path.resolve(process.env.UI_ARTIFACTS || path.join(os.tmpdir(), 'ace-invitation-emails'));

fs.mkdirSync(out, {
  recursive: true
});

const browser = await chromium.launch({
  channel: process.platform === 'win32' ? 'msedge' : undefined,
  headless: true
});

try {
  const c = await browser.newContext(), errors = [], checks = [];
  let html = '';
  await c.route('http://email.test/**', route => route.fulfill({
    body: html,
    contentType: 'text/html'
  }));
  await c.route('https://workspace.example.test/**', route => {
    const u = new URL(route.request().url()), f = path.join(process.cwd(), 'frontend', u.pathname);
    return route.fulfill({
      body: fs.readFileSync(f),
      contentType: f.endsWith('.png') ? 'image/png' : 'font/woff2'
    });
  });
  const p = await c.newPage();
  p.on('pageerror', e => errors.push(e.message));
  for (const role of [ 'ADMIN', 'USER', 'CLIENT' ]) for (const theme of [ 'light', 'dark' ]) for (const width of [ 320, 640 ]) {
    const mail = buildInvitationEmail({
      email: 'your.account@example.test',
      role: role,
      invitedBy: 'Jordan Blake',
      applicationUrl: 'https://workspace.example.test'
    });
    html = mail.html;
    await p.setViewportSize({
      width: width,
      height: 1e3
    });
    await p.emulateMedia({
      colorScheme: theme
    });
    await p.goto('http://email.test/');
    await p.evaluate(() => document.fonts.ready);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.ok(await p.locator('img').evaluate(e => e.complete && e.naturalWidth > 0));
    const button = p.getByRole('link', {
      name: 'Sign in to ACE',
      exact: true
    });
    assert.equal(await button.getAttribute('href'), 'https://workspace.example.test/login');
    assert.ok((await button.boundingBox()).height >= 44);
    await p.screenshot({
      path: path.join(out, role + '-' + theme + '-' + width + '.png'),
      fullPage: true
    });
    checks.push({
      role: role,
      theme: theme,
      width: width,
      overflow: false,
      logoLoaded: true
    });
    if (theme === 'light' && width === 640) {
      fs.writeFileSync(path.join(out, role + '.html'), mail.html);
      fs.writeFileSync(path.join(out, role + '.txt'), mail.text);
    }
  }
  // Inline styles/text remain usable if a mail client strips embedded CSS.
    await p.locator('style').evaluateAll(elements => elements.forEach(e => e.remove()));
  await p.setViewportSize({
    width: 320,
    height: 1e3
  });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(errors, []);
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify({
    checks: checks,
    errors: errors,
    inlineFallback: true
  }, null, 2));
  console.log(JSON.stringify({
    checks: checks.length,
    errors: errors,
    inlineFallback: true
  }));
} finally {
  await browser.close();
}
