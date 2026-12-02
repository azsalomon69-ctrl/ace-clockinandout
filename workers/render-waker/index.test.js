import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { shouldWakeRender } from './index.js';
const manila = (day, time) => Date.parse(`2026-11-${String(day).padStart(2, '0')}T${time}:00+08:00`);

test('recurring activity wakes 20 minutes before and covers the whole bucket', () => {
  assert.equal(shouldWakeRender(manila(24, '04:09')), false);
  assert.equal(shouldWakeRender(manila(24, '04:10')), true);
  assert.equal(shouldWakeRender(manila(24, '05:29')), true);
  assert.equal(shouldWakeRender(manila(24, '05:30')), false);
  assert.equal(shouldWakeRender(manila(24, '11:09')), false);
  assert.equal(shouldWakeRender(manila(24, '11:10')), true);
  assert.equal(shouldWakeRender(manila(24, '11:59')), true);
  assert.equal(shouldWakeRender(manila(24, '12:00')), false);
});

test('wake schedule uses Manila weekdays across UTC dates and weekend rollover', () => {
  assert.equal(shouldWakeRender(Date.parse('2026-11-23T20:10:00Z')), true);
  assert.equal(shouldWakeRender(manila(28, '06:40')), true);
  assert.equal(shouldWakeRender(manila(29, '20:10')), true);
  assert.equal(shouldWakeRender(manila(29, '23:40')), true);
  assert.equal(shouldWakeRender(manila(30, '00:00')), true);
  assert.equal(shouldWakeRender(manila(29, '10:00')), false);
});

test('every previously scheduled minute remains covered for the whole week', () => {
  for (let day = 0; day < 7; day++) {
    for (let minute = 0; minute < 1440; minute++) {
      const time = Math.floor(minute / 60) * 100 + minute % 60;
      const wasCovered = time >= 2330 || time <= 40
        || [1,2,3,4,5].includes(day) && ((time >= 1400 && time <= 1520) || (time >= 1550 && time <= 1710))
        || [2,3,4,5,6].includes(day) && ((time >= 130 && time <= 210) || (time >= 630 && time <= 710))
        || [0,6].includes(day) && time >= 2020 && time <= 2110;
      if (wasCovered) assert.equal(shouldWakeRender(manila(22 + day, '00:00') + minute * 60000), true);
    }
  }
});

test('worker skips quiet periods and calls only the existing production health endpoint', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, options]);
    return new Response(null, { status: 200 });
  };
  try {
    await worker.scheduled({ scheduledTime: manila(24, '10:00') });
    assert.equal(calls.length, 0);
    await worker.scheduled({ scheduledTime: manila(24, '11:10') });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'https://ace-clockinandout.onrender.com/v1/auth/config');
    assert.equal(calls[0][1].method, 'GET');
  } finally { globalThis.fetch = original; }
});


test('daily 8 AM coverage begins at 7:40 AM Manila and ends at 8:30 AM', () => {
  for (let day = 22; day <= 28; day++) {
    assert.equal(shouldWakeRender(manila(day, '07:39')), false);
    assert.equal(shouldWakeRender(manila(day, '07:40')), true);
    assert.equal(shouldWakeRender(manila(day, '08:00')), true);
    assert.equal(shouldWakeRender(manila(day, '08:29')), true);
  }
  assert.equal(shouldWakeRender(manila(22, '08:30')), false);
});
