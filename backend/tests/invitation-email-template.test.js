import test from 'node:test';

import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';

import { parse } from 'parse5';

import { buildInvitationEmail } from '../server/invitation-email.js';

const template = parameters => buildInvitationEmail({
  applicationUrl: 'https://workspace.example.test',
  email: 'person@example.test',
  ...parameters
});

for (const role of [ 'USER', 'ADMIN', 'CLIENT' ]) test(role + ' invitation uses the current logo, login flow and optional setup', () => {
  const mail = template({
    role: role,
    invitedBy: 'A Person'
  });
  assert.ok(mail.html.includes('href="https://workspace.example.test/login"'));
  assert.ok(mail.html.includes('<v:roundrect href="https://workspace.example.test/login"'));
  assert.ok(mail.text.includes('Sign in to ACE: https://workspace.example.test/login'));
  assert.ok(mail.text.includes('Your Google account: person@example.test'));
  assert.ok(mail.html.includes('https://workspace.example.test/assets/images/ace-email-mark.png'));
  assert.ok(mail.html.includes('alt="ACE Clock"'));
  assert.ok(mail.html.includes('Geist Sans'));
  assert.ok(mail.html.includes('Welcome &amp; setup'));
  assert.ok(mail.text.includes('Learning Center'));
  assert.ok(mail.html.includes('prefers-color-scheme:dark'));
  assert.ok(!mail.html.includes('ace-logo.png'));
  assert.ok(!mail.html.includes('invitation-clock.png'));
  assert.ok(!mail.html.includes('rsms.me'));
  assert.ok(!mail.html.includes('{{'));
  assert.match(mail.subject, /^[\x20-\x7e]+$/);
});

test('role descriptions reflect real permissions rather than the old blanket client restrictions', () => {
  const client = template({
    role: 'CLIENT'
  });
  assert.ok(client.text.includes('Plan shifts only when your administrator grants planning access'));
  assert.ok(client.text.includes('PDF, CSV or Excel'));
  assert.ok(!client.text.includes('you cannot'));
  assert.ok(!client.text.includes('Clock in and out'));
  const employee = template({
    role: 'USER'
  });
  assert.ok(employee.text.includes('Clock in and out when you are ready'));
  assert.ok(!employee.text.includes('Manage people'));
  const admin = template({
    role: 'ADMIN'
  });
  assert.ok(admin.text.includes('Manage people, departments and projects'));
});

test('dynamic fields remain escaped without recursively expanding template-like user input', () => {
  const mail = template({
    role: 'USER',
    email: 'a&b@example.test',
    invitedBy: '<img src=x onerror=alert(1)> & {{HEADING}}'
  });
  assert.ok(mail.html.includes('a&amp;b@example.test'));
  assert.ok(mail.html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; {{HEADING}}'));
  assert.ok(!mail.html.includes('<img src=x'));
  assert.ok(mail.text.includes('a&b@example.test'));
  assert.ok(mail.text.includes('{{HEADING}}'));
});

test('email essentials remain text and usable when images or embedded styles are unavailable', () => {
  const mail = template({
    role: 'USER'
  });
  let text = '';
  const walk = node => {
    if (node.nodeName === '#text') text += node.value + ' ';
    for (const child of node.childNodes || []) walk(child);
  };
  walk(parse(mail.html));
  for (const value of [ 'person@example.test', 'Sign in to ACE', 'Sign in with Google', 'Make ACE your own', 'Learning Center' ]) assert.ok(text.includes(value));
  assert.ok(readFileSync(new URL('../../frontend/assets/images/ace-email-mark.png', import.meta.url)).length > 100);
  assert.throws(() => template({
    applicationUrl: 'javascript:alert(1)'
  }));
  assert.ok(template({
    role: 'USER'
  }).text.includes('Your ACE administrator'));
});
