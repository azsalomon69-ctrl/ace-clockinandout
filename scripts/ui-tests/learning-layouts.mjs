import fs from 'node:fs';

import path from 'node:path';

import os from 'node:os';

import assert from 'node:assert/strict';

import { learningBrowser } from '../../backend/tests/helpers/learning-browser.mjs';

const {browser: b, context: c, states: states, setOnline: setOnline} = await learningBrowser();

try {
  const p = await c.newPage(), errors = [], checks = [];
  p.on('pageerror', e => errors.push(e.message));
  const out = path.resolve(process.env.UI_ARTIFACTS || path.join(os.tmpdir(), 'ace-learning-checks'));
  fs.mkdirSync(out, {
    recursive: true
  });
  for (const role of [ 'ADMIN', 'USER', 'CLIENT' ]) for (const width of [ 320, 834 ]) for (const theme of [ 'light', 'dark' ]) {
    states[role] = {
      welcome: 'deferred',
      goals: [],
      preferred: [],
      tutorials: {},
      checklist: {},
      appearance: {
        theme: theme
      },
      minimized: true
    };
    await p.setViewportSize({
      width: width,
      height: 900
    });
    await p.goto('http://preview.test/404.html');
    await p.evaluate(() => localStorage.clear());
    const home = role === 'ADMIN' ? 'admin-dashboard.html' : role === 'USER' ? 'user-dashboard.html' : 'client-dashboard.html';
    await p.goto('http://preview.test/' + home + '?role=' + role);
    await p.waitForFunction(() => window.ACEOnboarding && window.AppState?.currentUser);
    await p.waitForTimeout(200);
    await p.evaluate(() => ACEOnboarding.openLearning());
    await p.locator('.learn-dialog[open]').waitFor();
    const box = await p.locator('.learn-dialog').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width + 1);
    assert.equal(await p.locator('html').getAttribute('data-theme'), theme);
    for (let i = 0; i < 18; i++) {
      await p.keyboard.press('Tab');
      assert.ok(await p.locator('.learn-dialog').evaluate(e => e.contains(document.activeElement)));
    }
    assert.ok(await p.locator('.learn-library article>div').evaluateAll(items=>items.every(e=>e.getBoundingClientRect().width>120)), 'Learning card text must remain readable');
    await p.screenshot({
      path: out + '/' + role + '-' + width + '-' + theme + '-library.png'
    });
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.learn-dialog[open]').count(), 0);
    checks.push({
      role: role,
      width: width,
      theme: theme,
      dialogFits: true,
      keyboardContained: true
    });
  }
  assert.deepEqual(errors, []);
  fs.writeFileSync(out + '/layout-checks.json', JSON.stringify({
    checks: checks,
    errors: errors
  }, null, 2));
  console.log(JSON.stringify({
    checks: checks,
    errors: errors
  }));
} finally {
  await b.close();
}
