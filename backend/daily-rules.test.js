'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { easternDay, classifyCompletion, canViewDailyStats } = require('./daily-rules');

test('Eastern midnight resets attempts and unlocks, including daylight saving changes', () => {
  assert.equal(easternDay(new Date('2026-11-04T04:59:59Z')), '2026-11-03');
  assert.equal(easternDay(new Date('2026-11-04T05:00:00Z')), '2026-11-04');
});
test('only the first completed index run is saved, later wins can unlock stats', () => {
  const input = { accountId: 'member-1', index: 'SPY', playerReturn: 1, meepleReturn: 2, completedAt: new Date('2026-11-03T20:00:00Z') };
  const first = classifyCompletion(input);
  assert.equal(first.saved, true);
  const later = classifyCompletion({ ...input, playerReturn: 3, priorCompletions: [first.completion] });
  assert.equal(later.saved, false);
  assert.deepEqual(later.unlock, { accountId: 'member-1', index: 'SPY', day: '2026-11-03' });
  assert.equal(canViewDailyStats({ accountId: 'member-1', index: 'SPY', now: input.completedAt, unlocks: [later.unlock] }), true);
  assert.equal(canViewDailyStats({ accountId: 'member-1', index: 'QQQ', now: input.completedAt, unlocks: [later.unlock] }), false);
  assert.equal(canViewDailyStats({ accountId: 'member-1', index: 'SPY', now: new Date('2026-11-04T05:00:00Z'), unlocks: [later.unlock] }), false);
});
