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
  await p.setViewportSize({
    width: 390,
    height: 900
  });
  await p.goto('http://preview.test/admin-dashboard.html?role=ADMIN');
  await p.locator('.learn-dialog[open]').waitFor();
  await p.locator('[data-learn="skip-welcome"]').click();
  assert.equal(states.ADMIN.welcome, 'skipped');
  await p.reload();
  await p.waitForTimeout(300);
  assert.equal(await p.locator('.learn-dialog[open]').count(), 0);
  checks.push('skip and no forced repeat');
  await p.locator('.shell-topbar-user-button').click();
  await p.locator('.shell-topbar-account-menu [data-open-learning]').click();
  await p.locator('.learn-dialog[open]').waitFor();
  checks.push('permanent account-menu entry');
  await p.locator('.learn-dialog [data-learn="start:attendance"]').click();
  await p.locator('.learn-guide').waitFor();
  assert.ok(p.url().includes('admin-time-entries'));
  assert.equal(await p.locator('[data-next]').isDisabled(), true);
  await p.locator('[data-focus]').click();
  assert.equal(await p.locator('#sectionSearch').evaluate(e => e === document.activeElement), true);
  await p.locator('#sectionSearch').fill('Alex');
  await p.waitForFunction(() => document.querySelector('.learn-guide h2')?.textContent === 'Review before taking action');
  assert.equal(states.ADMIN.tutorials.attendance.step, 1);
  await p.locator('.learn-guide [data-close]').click();
  await p.reload();
  await p.waitForTimeout(300);
  assert.equal(await p.locator('.learn-guide').count(), 0);
  await p.evaluate(() => ACEOnboarding.openLearning());
  await p.locator('.learn-dialog [data-learn="start:attendance"]').click();
  await p.locator('.learn-guide').waitFor();
  assert.equal(await p.locator('.learn-guide h2').textContent(), 'Review before taking action');
  await p.locator('[data-next]').click();
  await p.locator('.learn-dialog[open]').waitFor();
  assert.equal(states.ADMIN.checklist.attendance, true);
  checks.push('real input, cross-page persistence, interruption and resume');
  await p.locator('.learn-dialog [data-learn="center"]').click();
  await p.locator('.learn-dialog [data-learn="start:attendance"]').click();
  await p.locator('.learn-guide').waitFor();
  assert.equal(await p.locator('[data-next]').isDisabled(), true);
  await p.locator('[data-skip]').click();
  assert.equal(states.ADMIN.tutorials.attendance.status, 'skipped');
  checks.push('replay and explicit skip');
  await p.evaluate(() => ACEOnboarding.openLearning());
  await p.locator('[data-learn="show-checklist"]').click();
  assert.ok(await p.locator('.learn-checklist').isVisible());
  await p.locator('.learn-checklist [data-learn="dismiss"]').click();
  assert.equal(await p.locator('.learn-launcher').isVisible(), false);
  await p.evaluate(() => ACEOnboarding.openLearning());
  await p.locator('[data-learn="show-checklist"]').click();
  assert.ok(await p.locator('.learn-checklist').isVisible());
  checks.push('dismiss and reopen checklist');
  await p.evaluate(() => ACEOnboarding.openLearning());
  await p.locator('[data-learn="preferences"]').click();
  await p.locator('.learn-dialog .ace-select-trigger').click();
  await p.getByRole('option',{name:'Large',exact:true}).click();
  assert.equal(await p.locator('html').getAttribute('data-font-size'),'large');
  await p.getByLabel('Follow system',{exact:true}).check();
  await p.emulateMedia({colorScheme:'dark'});
  await p.waitForTimeout(80);
  assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
  await p.emulateMedia({colorScheme:'light'});
  await p.waitForTimeout(80);
  assert.equal(await p.locator('html').getAttribute('data-theme'),'light');
  checks.push('real text sizing and system theme changes');
  setOnline(false);
  await p.locator('[name="learn-theme"][value="light"]').check();
  await p.waitForTimeout(200);
  assert.ok((await p.locator('.learn-dialog .learn-sync').textContent()).includes('not synced'));
  setOnline(true);
  await p.locator('.learn-dialog [data-learn="retry"]').click();
  await p.waitForTimeout(100);
  assert.equal(states.ADMIN.appearance.theme, 'light');
  checks.push('offline journal and retry');
  await p.keyboard.press('Escape');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(300);
  assert.equal(await p.locator('html').getAttribute('data-theme'), 'light');
  assert.equal(await p.locator('.learn-dialog[open]').count(), 0);
  checks.push('account state restored without browser preferences');
  await p.evaluate(() => ACEOnboarding.openLearning());
  await p.locator('.learn-dialog [data-learn="start:people"]').click();
  await p.locator('.learn-guide').waitFor();
  await p.evaluate(()=>{const d=document.createElement('dialog');d.id='fixtureBusinessDialog';d.textContent='Business action';document.body.append(d);d.showModal();});
  await p.waitForTimeout(80);
  assert.equal(await p.locator('.learn-guide').count(),0);
  assert.equal(states.ADMIN.checklist.people,undefined);
  await p.locator('#fixtureBusinessDialog').evaluate(e=>e.remove());
  await p.evaluate(()=>ACEOnboarding.openLearning());
  await p.locator('.learn-dialog [data-learn="start:people"]').click();
  await p.locator('.learn-guide').waitFor();
  checks.push('guides pause for application dialogs');
  await p.locator('#sectionSearch').evaluate(e => e.remove());
  await p.waitForTimeout(200);
  assert.ok((await p.locator('.learn-guide p').first().textContent()).includes('no longer available'));
  assert.equal(await p.locator('[data-next]').isDisabled(), true);
  assert.equal(states.ADMIN.checklist.people, undefined);
  await p.keyboard.press('Escape');
  checks.push('detached target never falsely completes');
  await p.emulateMedia({
    reducedMotion: 'reduce'
  });
  await p.evaluate(() => ACEOnboarding.openLearning());
  assert.equal(await p.locator('.learn-dialog').evaluate(e => getComputedStyle(e).animationName), 'none');
  await p.keyboard.press('Escape');
  await p.goto('http://preview.test/admin-dashboard.html?role=ADMIN&setup=welcome');
  await p.getByRole('button',{name:'Make it yours',exact:true}).waitFor();
  assert.equal(new URL(p.url()).searchParams.has('setup'),false);
  await p.getByRole('button',{name:'Skip for now',exact:true}).click();
  await p.evaluate(()=>ACEOnboarding.openLearning());
  await p.getByRole('button',{name:'Welcome & setup',exact:true}).click();
  await p.getByRole('button',{name:'Make it yours',exact:true}).waitFor();
  checks.push('existing users can explicitly reopen welcome from a link or Learning Center');
  assert.deepEqual(errors, []);
  fs.writeFileSync(out + '/behavior-checks.json', JSON.stringify({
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
