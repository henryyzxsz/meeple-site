'use strict';

const INDEXES = new Set(['SPY', 'QQQ', 'IWM']);
const easternDay = now => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(now);

// A saved attempt belongs to the calendar day on which it completed.
// Store completions and unlocks durably by account ID in the eventual account store.
function classifyCompletion({ accountId, index, playerReturn, meepleReturn, completedAt, priorCompletions = [], priorUnlocks = [] }) {
  if (!accountId) throw new Error('Only signed-in players have saved attempts');
  if (!INDEXES.has(index)) throw new Error('Unsupported index');
  if (![playerReturn, meepleReturn].every(Number.isFinite)) throw new Error('Invalid return');
  const day = easternDay(completedAt);
  const first = !priorCompletions.some(row => row.accountId === accountId && row.index === index && row.day === day && row.saved);
  const won = playerReturn > meepleReturn;
  return {
    day, index, saved: first,
    unlockDailyStats: won,
    // Practice wins can unlock daily stats, while only the first completed run enters history.
    completion: first ? { accountId, index, day, playerReturn, meepleReturn, saved: true } : null,
    unlock: won && !priorUnlocks.some(row => row.accountId === accountId && row.index === index && row.day === day)
      ? { accountId, index, day } : null,
  };
}

function canViewDailyStats({ accountId, index, now, unlocks = [] }) {
  return !!accountId && INDEXES.has(index) && unlocks.some(row => row.accountId === accountId && row.index === index && row.day === easternDay(now));
}

module.exports = { easternDay, classifyCompletion, canViewDailyStats };
