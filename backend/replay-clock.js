'use strict';

// Milliseconds throughout. Only the server supplies now and accepted trade times.
// New games end at their selected historical window; legacy runs retain their close.
function replayCursor({ frames, startIndex, startedAt, speed, endIndex = frames.length - 1, endTime = frames[endIndex]?.time, lastTradeAt = startedAt }, now) {
  if (!Array.isArray(frames) || !frames.length || !Number.isInteger(startIndex) || startIndex < 0 || startIndex >= frames.length) {
    throw new Error('Invalid replay frames');
  }
  if (![1, 2, 5, 60, 120, 300].includes(speed) || ![startedAt, lastTradeAt, now].every(Number.isFinite) || lastTradeAt < startedAt || lastTradeAt > now || now < startedAt) {
    throw new Error('Invalid server clock');
  }
  if (!Number.isInteger(endIndex) || endIndex < startIndex || endIndex >= frames.length || !Number.isFinite(endTime) || endTime < frames[endIndex].time || endTime > frames.at(-1).time) throw new Error('Invalid replay window');
  const end = endIndex;
  const target = frames[startIndex].time + (now - startedAt) * speed;
  // When the recorded close was reached before inactivity expiry, the game
  // completes normally, including a zero-trade 0% game.
  const closeAt = startedAt + (endTime - frames[startIndex].time) / speed;
  const timeoutAt = lastTradeAt + 60 * 60 * 1000;
  if (now >= timeoutAt && timeoutAt < closeAt) return { status: 'timed_out', redirect: '/404', cursor: null };
  let low = startIndex;
  let high = end;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (frames[middle].time <= target) low = middle;
    else high = middle - 1;
  }
  return { status: now >= closeAt ? 'completed' : 'active', cursor: low };
}

module.exports = { replayCursor };
