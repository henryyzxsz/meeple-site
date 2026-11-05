'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const {existsSync}=require('node:fs');
const pythonRoot=process.env.MEEPLE_PYTHON_BOT_PATH||path.join(__dirname,'..','bot-source/options-mimic-bot');
const strategy = require('./strategy-active');
const { startGame } = require('./game-core');

test('entry trigger direction and scores match the captured Python baseline',()=>{
  for(const row of require('./fixtures/strategy-v1-parity.json').cases){const candidate=strategy.signal(row.input);assert.deepEqual(candidate?{trigger:candidate.trigger,kind:candidate.kind,score:strategy.score('SPY',candidate,row.input)}:null,row.expected)}
});

test('optional live parity against the separate private Python bot', {skip:!existsSync(path.join(pythonRoot,'mimic_bot/triggers.py'))}, () => {
  const cases = [
    { minute: 630, ret15: 0.2, early15: -0.3, fromOpen: -0.1, vwap: 0.2, rnd: 0.2 },
    { minute: 690, ret15: -0.2, early15: 0.3, fromOpen: 0.1, vwap: -0.1, rnd: 0.2 },
    { minute: 750, ret15: -0.08, early15: -0.08, fromOpen: -0.2, vwap: 0.01, rnd: 0.2 },
  ];
  const python = process.env.MEEPLE_TEST_PYTHON || 'python3';
  const source = `import sys,json\nfrom datetime import datetime\nsys.path.insert(0, sys.argv[1])\nfrom mimic_bot import triggers,ranking\nout=[]\nfor row in json.loads(sys.stdin.read()):\n f=dict(t=datetime(2026,11,3,row['minute']//60,row['minute']%60),ret15=row['ret15'],early15=row['early15'],from_open=row['fromOpen'],vwap=row['vwap'],rnd=row['rnd'],pdh=None,pdl=None,gap=None)\n s=triggers.evaluate('SPY',f,mode='active')\n out.append(dict(trigger=s[0],kind=s[1],score=ranking.score_signal('SPY',*s,f).score) if s else None)\nprint(json.dumps(out))`;
  const result = spawnSync(python, ['-c', source, pythonRoot], { input: JSON.stringify(cases), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const expected = JSON.parse(result.stdout);
  cases.forEach((f, i) => {
    const signal = strategy.signal(f);
    assert.deepEqual({ trigger: signal.trigger, kind: signal.kind, score: strategy.score('SPY', signal, f) }, expected[i]);
  });
});

function day() {
  const contract = 'SPY261103C00500000';
  const closes = [500, 499.4, 498.8, 498.2, 498.6, 499, 499.4, 499.5, 499.6, 499.5];
  const start = Date.parse('2026-11-03T14:31:00Z');
  const frames = Array.from({ length: 50 }, (_, i) => {
    const close = closes[Math.floor(i / 5)];
    return { time: start + i * 60_000, open: close, high: close, low: close, close, volume: 100,
      quotes: { [contract]: { time: start + i * 60_000, bid: 0.95, ask: 1, tradable: true } } };
  });
  return { symbol: 'SPY', date: '2026-11-03', frames, contracts: [{ symbol: contract, type: 'call', strike: 500 }] };
}

test('future candles do not change earlier decisions and the bot uses the shared ledger', () => {
  const original = day();
  const changed = structuredClone(original);
  for (let i = 40; i < changed.frames.length; i++) changed.frames[i].close = changed.frames[i].high = changed.frames[i].open = changed.frames[i].low = 800;
  function run(tape) {
    const game = startGame(tape, { strategyVersion: strategy.VERSION });
    for (let i = 0; i < 40; i++) { game.cursor = i; strategy.step(tape, game); }
    return game;
  }
  const a = run(original), b = run(changed);
  assert.ok(a.meeple.trades.length > 0, 'Fixture must contain an actual entry');
  assert.deepEqual(a.meeple, b.meeple);
  assert.deepEqual(a.brain, b.brain);
  assert.ok(a.meeple.cash < 10000);
});
