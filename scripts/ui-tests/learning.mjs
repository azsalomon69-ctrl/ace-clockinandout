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
  fs.mkdirSync(out, {
    recursive: true
  });
  for (const role of [ 'ADMIN', 'USER', 'CLIENT' ]) for (const width of [ 390, 1440 ]) {
    states[role] = undefined;
    await p.setViewportSize({
      width: width,
      height: 900
    });
    await p.goto('http://preview.test/404.html');
    await p.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    const home = role === 'ADMIN' ? 'admin-dashboard.html' : role === 'USER' ? 'user-dashboard.html' : 'client-dashboard.html';
    await p.goto('http://preview.test/' + home + '?role=' + role);
    await p.locator('.learn-dialog[open]').waitFor({
      timeout: 15e3
    });
    await p.locator('[data-learn="welcome:1"]').click();
    await p.locator('[name="learn-theme"][value="dark"]').check();
    assert.equal(await p.locator('html').getAttribute('data-theme'), 'dark');
    await p.locator('#learnCompact').check();
    assert.ok(await p.locator('body').evaluate(e => e.classList.contains('compact-mode')));
    await p.screenshot({
      path: out + '/' + role + '-' + width + '-appearance.png'
    });
    await p.locator('[data-learn="appearance-next"]').click();
    const goal = role === 'ADMIN' ? 'attendance' : 'history';
    await p.locator('[name="learn-goal"][value="' + goal + '"]').check();
    await p.locator('[data-learn="goals-next"]').click();
    assert.ok(await p.locator('[name="learn-guide"][value="' + goal + '"]').isChecked());
    await p.locator('[data-learn="select-all"]').click();
    assert.equal(await p.locator('[name="learn-guide"]:checked').count(), await p.locator('[name="learn-guide"]').count());
    await p.locator('[data-learn="finish-later"]').click();
    assert.equal(states[role].welcome, 'complete');
    assert.ok(states[role].goals.includes(goal));
    await p.evaluate(() => ACEOnboarding.openLearning());
    await p.screenshot({
      path: out + '/' + role + '-' + width + '-center.png'
    });
    assert.equal(await p.locator('.learn-dialog [data-learn="start:people"]').count(), role === 'ADMIN' ? 1 : 0);
    await p.locator('.learn-dialog [data-learn="start:overview"]').click();
    await p.locator('.learn-guide').waitFor();
    assert.ok(await p.locator('.learn-target').count());
    await p.screenshot({
      path: out + '/' + role + '-' + width + '-guide.png'
    });
    await p.locator('[data-next]').click();
    if (role === 'CLIENT') {
      await p.locator('#clientRefresh').click();
    } else await p.locator('[data-next]').click();
    await p.locator('.learn-dialog[open]').waitFor();
    assert.equal(states[role].tutorials.overview.status, 'completed');
    assert.equal(states[role].checklist.overview, true);
    await p.locator('[data-learn="close"]').first().click();
    await p.reload();
    await p.waitForTimeout(500);
    assert.equal(await p.locator('.learn-dialog[open]').count(), 0);
    assert.equal(states[role].welcome, 'complete');
    checks.push({
      role: role,
      width: width,
      welcome: true,
      personalized: true,
      realAppearance: true,
      guideCompleted: true,
      retained: true
    });
  }
  assert.deepEqual(errors, []);
  fs.writeFileSync(out + '/checks.json', JSON.stringify({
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
