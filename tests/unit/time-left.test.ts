import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TimeLeft, sayDuration, sayTimeLeft } from '../../src/lib/time-left.ts';

test('stays quiet until there is enough to go on', () => {
  const t = new TimeLeft(0);
  assert.equal(t.update(3, 100, 900), null);
  assert.equal(t.update(20, 100, 400), null);
});

test('closes in on the real time left', () => {
  const t = new TimeLeft(0);
  let left: number | null = null;
  for (let i = 1; i <= 60; i++) left = t.update(i, 100, i * 50);
  assert.ok(left !== null && Math.abs(left - 40 * 50) < 60);
});

test('does not creep upwards because of small hiccups', () => {
  const t = new TimeLeft(0);
  for (let i = 1; i <= 40; i++) t.update(i, 100, i * 50);
  const before = t.update(41, 100, 41 * 50)!;
  assert.ok(t.update(42, 100, 41 * 50 + 90)! <= before);
});

test('writes times the way people say them', () => {
  assert.equal(sayDuration(342), '0.3 s');
  assert.equal(sayDuration(75_000), '1 min 15 s');
  assert.equal(sayTimeLeft(400), 'About 1 s left');
  assert.equal(sayTimeLeft(118_000), 'About 2 min left');
});
