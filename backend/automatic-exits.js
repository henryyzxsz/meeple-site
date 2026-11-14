'use strict';
const { placeOrder } = require('./game-core');
function validateExit(settings, legs, game) {
  if (settings == null) return null;
  const { stopLossPercent = null, takeProfitPercent = null } = settings;
  if (stopLossPercent === null && takeProfitPercent === null) return null;
  for (const [value, max] of [[stopLossPercent, 99], [takeProfitPercent, 1000]]) {
    if (value !== null && (!Number.isFinite(value) || value <= 0 || value > max)) throw new Error('Invalid automatic exit percentage');
  }
  if (legs.some(l => game.player.positions[l.contract])) throw new Error('Automatic exits require a new position; close the existing contract first');
  if (legs.length === 1 && legs[0].side !== 'buy') throw new Error('Automatic exits support long options and vertical spreads');
  return { stopLossPercent, takeProfitPercent };
}
function recordExit(game, fills, settings, id) {
  // Any manual change in a contract cancels its prior linked exit. It can never
  // sell an already-closed position or open a short after a manual close.
  game.automaticExits = (game.automaticExits || []).filter(p => !p.legs.some(l => fills.some(f => f.contract === l.contract)));
  if (!settings) return;
  const entryValue = fills.reduce((sum, f) => sum + (f.side === 'buy' ? 1 : -1) * f.quantity * f.price * 100, 0);
  const width = fills.length === 2 ? Math.abs(Number(fills[0].contract.slice(-8)) - Number(fills[1].contract.slice(-8))) / 1000 * 100 * fills[0].quantity : 0;
  const basis = entryValue > 0 ? entryValue : width + entryValue;
  if (basis <= 0) throw new Error('Invalid automatic exit risk basis');
  game.automaticExits.push({ id, ...settings, entryValue, basis, legs: fills.map(({ contract, quantity, side }) => ({ contract, quantity, side })), createdAt: fills[0].time });
}
function processExits(day, game) {
  const frame = day.frames[game.cursor], keep = [];
  for (const p of game.automaticExits || []) {
    if (p.legs.some(l => (game.player.positions[l.contract] || 0) !== (l.side === 'buy' ? l.quantity : -l.quantity))) continue;
    if (p.legs.some(l => !frame.quotes[l.contract] || frame.quotes[l.contract].tradable === false)) { keep.push(p); continue; }
    const value = p.legs.reduce((sum, l) => { const q = frame.quotes[l.contract]; return sum + (l.side === 'buy' ? q.bid : -q.ask) * l.quantity * 100; }, 0);
    const change = (value - p.entryValue) / p.basis * 100;
    const reason = p.stopLossPercent !== null && change <= -p.stopLossPercent ? 'stop-loss'
      : p.takeProfitPercent !== null && change >= p.takeProfitPercent ? 'take-profit' : null;
    if (!reason) { keep.push(p); continue; }
    const fills = placeOrder(day, game, 'player', p.legs.map(l => ({ ...l, side: l.side === 'buy' ? 'sell' : 'buy' }))).fills;
    for (const fill of fills) { fill.automatic = true; fill.exitReason = reason; }
  }
  game.automaticExits = keep;
}
module.exports = { validateExit, recordExit, processExits };
