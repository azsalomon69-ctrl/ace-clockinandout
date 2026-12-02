import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../../frontend/js/script.js', import.meta.url), 'utf8');
const navigation = source.slice(source.indexOf('function installPageFadeNavigation()'), source.indexOf('// Shared application shell', source.indexOf('function installPageFadeNavigation()')));
function harness(pathname = '/user-dashboard') {
  const events = {}, assigned = [];
  const location = { pathname, search: '', href: 'https://clock.test' + pathname, origin: 'https://clock.test', assign: href => assigned.push(href) };
  const window = { location, addEventListener: (name, listener) => events[name] = listener };
  const document = { body: { dataset: {}, classList: { contains: () => true } }, addEventListener() {}, querySelector: () => null };
  const context = vm.createContext({ window, document, URL, AppState: { employeeHistoryStatus: 'ready' } });
  vm.runInContext(navigation + ';installPageFadeNavigation();', context);
  return { events, assigned, location };
}
test('dashboard hash-only popstate never assigns the same document again', () => {
  const h = harness();
  h.location.href += '#';
  for (let i = 0; i < 100; i++) h.events.popstate();
  assert.deepEqual(h.assigned, []);
});
test('history still returns to a different dashboard document', () => {
  const h = harness('/time-entries');
  h.location.pathname = '/user-dashboard';
  h.location.href = 'https://clock.test/user-dashboard';
  h.events.popstate();
  assert.deepEqual(h.assigned, [h.location.href]);
});
test('query-string navigation is not mistaken for a hash-only change', () => {
  const h = harness();
  h.location.search = '?view=latest';
  h.location.href += '?view=latest';
  h.events.popstate();
  assert.deepEqual(h.assigned, [h.location.href]);
});
