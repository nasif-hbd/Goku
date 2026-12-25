import test from 'node:test';
import assert from 'node:assert/strict';
import { today, dateOf, weekOf, weekDays } from '../src/calendar.js';

test('the day changes at midnight in Bangladesh', () => {
  assert.equal(today(Date.UTC(2026, 11, 31, 17, 59, 59)), 0);
  assert.equal(today(Date.UTC(2026, 11, 31, 18, 0, 0)), 1);
  assert.equal(today(Date.UTC(2027, 0, 12, 17, 59, 59)), 12);
  assert.equal(today(Date.UTC(2027, 0, 12, 18, 0, 0)), 13);
  assert.equal(today(Date.UTC(2027, 5, 29, 17, 59, 59)), 180);
  assert.equal(today(Date.UTC(2027, 5, 29, 18, 0, 0)), 181);
});

test('before Day 1 it counts down', () => {
  assert.equal(today(Date.UTC(2026, 11, 25, 12, 0, 0)), -6);
});

test('dates read like the books', () => {
  assert.equal(dateOf(1).long, 'Friday 1 January');
  assert.equal(dateOf(31).long, 'Sunday 31 January');
  assert.equal(dateOf(32).long, 'Monday 1 February');
  assert.equal(dateOf(60).long, 'Monday 1 March');
  assert.equal(dateOf(180).long, 'Tuesday 29 June');
  assert.equal(dateOf(6).short, 'Wed');
});

test('weeks run Friday to Thursday and the last has five days', () => {
  assert.equal(weekOf(1), 1);
  assert.equal(weekOf(7), 1);
  assert.equal(weekOf(8), 2);
  assert.equal(weekOf(180), 26);
  assert.deepEqual(weekDays(2), [8, 9, 10, 11, 12, 13, 14]);
  assert.deepEqual(weekDays(26), [176, 177, 178, 179, 180]);
});
