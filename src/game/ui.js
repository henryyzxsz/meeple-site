// The player's side of Meeple: home cards, the round, the scoreboard and the Rulebook levels.
// Progress lives in localStorage today; swap Store for an accounts API later.
import { crew, dailyRound, outcome, pctText, practiceRound, scoreCall } from './rounds';
import { addRound, firstPlays, levelFor, LEVELS, newPlayer, stats, streaks } from './player';
import { briefChart } from './chart';
import { mountPayoff, ruinBars } from '../learn/payoff';
import { confetti, countUps, motionReduced, reveals } from '../lib/motion';

const $ = id => document.getElementById(id);
const ARROW = { up: '▲ Up', down: '▼ Down', flat: '■ Flat' }, CONF = { low: 'Low', med: 'Medium', high: 'High' };
const WHO = ['atlas', 'echo', 'shield', 'nova'], BODY = ['#95af6d', '#9f8abf', '#c89a66', '#79aeb1'];
const LOOK = ['', '<rect x="-17" y="-29" width="34" height="14" fill="#c2a069"/>', '<rect x="-12" y="-13" width="28" height="7" fill="#333a2e"/>', '<rect x="-17" y="-29" width="34" height="12" fill="#a9bbb0"/>'];
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let agents = [], page = () => {}, select = () => {}, glossify = () => {};

const Store = { key: 'meeple.player.v1',
  load() { try { return Object.assign(newPlayer(), JSON.parse(localStorage.getItem(this.key) || '{}')); } catch { return newPlayer(); } },
  save(o) { try { localStorage.setItem(this.key, JSON.stringify(o)); } catch {} } };

/** Only touches the page when the content changed, so polling never replays an animation. */
const put = (el, html) => { if (el._html === html) return; el._html = html; el.innerHTML = html; countUps(el); reveals(el); };
const portrait = i => `<span class="portrait" style="--color:${agents[i].color}"><svg viewBox="-31 -36 62 62" shape-rendering="crispEdges" aria-hidden="true"><use href="#person" color="${BODY[i]}"/>${LOOK[i]}</svg></span>`;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/* ---------- progress everywhere ---------- */
function renderChip(o) {
  const L = levelFor(firstPlays(o.rounds).length), c = $('playerchip'), t = 'LV ' + L.n;
  if (c.textContent !== t) { c.textContent = t; c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
  c.title = `${L.rank} · ${o.points} points`;
}
const tiles = o => {
  const F = firstPlays(o.rounds), s = streaks(o.rounds, new Date()), L = levelFor(F.length);
  const tile = (l, v, sub) => `<div><span class="eyebrow muted">${l}</span><b data-count="${v}">${v}</b><small>${sub}</small></div>`;
  return tile('DAY STREAK', s.current, s.best > 1 ? `Best: ${s.best} days` : 'Play daily to build it') + tile('POINTS', o.points, 'Daily rounds only') + tile('LEVEL', L.n, L.rank) + tile('ROUNDS', F.length, 'Daily and practice');
};
function renderToday(o) {
  const R = GAME.today(), done = o.rounds.find(r => r.id === R.id), s = streaks(o.rounds, new Date());
  const tile = (i, l, v, sub, act) => `<div class="card todaycard reveal" style="--i:${i}"><span class="eyebrow muted">${l}</span><div class="big">${v}</div><p>${sub}</p>${act}</div>`;
  put($('hometoday'), [
    tile(0, 'TODAY&#39;S ROUND', done ? (done.correct ? '✓ Right call' : '✗ Missed it') : 'Not played yet', done ? `You called ${ARROW[done.call]} · ${done.points > 0 ? '+' : ''}${done.points} points` : `${R.real ? 'Replay of ' + esc(R.day) + ', real market data' : 'Simulated example'} · about a minute`, `<button class="btn ${done ? '' : 'primary'}" data-page="play">${done ? 'See the round' : '▶ Play now'}</button>`),
    tile(1, 'DAY STREAK', `<span data-count="${s.current}">${s.current}</span> ${s.current === 1 ? 'day' : 'days'}`, s.best > 1 ? `Best so far: ${s.best} days` : 'Play once a day to build it', '<button class="btn" data-page="scoreboard">Open the scoreboard</button>'),
    tile(2, 'THE CREW&#39;S THESIS', esc($('decisiontitle').textContent), `<span class="chip simchip">EDUCATIONAL SIMULATION</span>${esc($('decisiontag').textContent)}`, '<button class="btn" data-page="boardroom">Enter the boardroom</button>'),
  ].join(''));
}
function renderHomeRecord(o) {
  const F = firstPlays(o.rounds), n = F.length, me = F.filter(r => r.correct).length, bot = F.filter(r => r.botCorrect).length, rec = (window.GD && window.GD.record) || null;
  const botTxt = rec && rec.closed ? `${rec.wins} wins · ${rec.losses} losses` : 'No closed trades yet';
  put($('homerecord'), [['Your rounds', String(n), n ? `${me} of ${n} calls right · ${o.points} points` : 'Play a round to start'], ['The crew in your rounds', n ? `${bot} of ${n}` : '–', n ? 'How often the bot&#39;s call was right' : 'Shows up after your first round'], ['The bot&#39;s paper ledger', botTxt, rec && rec.closed ? `Real paper account · ${rec.win_rate}% of trades won` : 'Real paper account · updates after each trade']].map((c, i) => `<div class="card reveal" style="--i:${i}"><div class="eyebrow muted">${c[0].toUpperCase()}</div><div class="big">${c[1]}</div><p>${c[2]}</p></div>`).join(''));
}

/* ---------- scoreboard ---------- */
function renderYou(o) {
  const S = stats(o.rounds), F = firstPlays(o.rounds), n = S.played, lead = S.right - S.botRight;
  put($('youstats'), tiles(o));
  ['youdetail', 'youlast'].forEach(id => $(id).classList.toggle('hidden', !n)); $('youreset').classList.toggle('hidden', !n);
  if (!n) return put($('h2h'), '<section class="panel h2h empty"><div class="eyebrow green">NO ROUNDS YET</div><h2>Your first call starts the scoreboard.</h2><p class="muted">Make a call, see the crew, and find out who read the market better.</p><button class="btn primary lg" data-page="play">▶ PLAY TODAY&#39;S ROUND</button></section>');
  put($('h2h'), `<section class="panel h2h"><div class="h2hside"><span class="eyebrow green">YOU</span><div class="h2hnum" data-count="${S.right}">${S.right}</div><p class="muted">of ${n} calls right</p></div><div class="h2hmid"><span class="vs"><b>VS</b></span><p>${lead > 0 ? `You&#39;re ahead by ${lead} ${lead === 1 ? 'call' : 'calls'}.` : lead < 0 ? `The bot leads by ${-lead} ${lead === -1 ? 'call' : 'calls'}.` : 'Dead even.'}</p></div><div class="h2hside right"><span class="eyebrow" style="color:var(--orange)">THE BOT</span><div class="h2hnum" data-count="${S.botRight}">${S.botRight}</div><p class="muted">of ${n} calls right</p></div><div class="h2hbar"><i style="--w:${pct(S.right, n)}%"></i><b style="--w:${pct(S.botRight, n)}%"></b></div></section>`);
  const row = (i, label, t, c) => `<div class="barrow" style="--i:${i}"><span>${label}</span><div class="bar"><i style="--w:${pct(t.right, t.n)}%;--c:${c}"></i></div><b class="mono">${t.n ? `${t.right} of ${t.n}` : '–'}</b></div>`;
  put($('youconf'), ['low', 'med', 'high'].map((k, i) => row(i, CONF[k], S.byConf[k], 'var(--lime)')).join(''));
  put($('youcrew'), WHO.map((w, i) => row(i, agents[i].name, S.byCrew[w], agents[i].color)).join(''));
  $('yourounds').textContent = `${n} ${n === 1 ? 'ROUND' : 'ROUNDS'} · ${F.filter(r => !r.practice).length} DAILY`;
  put($('youtable'), `<table class="tbl"><thead><tr><th>Date</th><th>Round</th><th>Your call</th><th>Sure?</th><th>Close</th><th>Result</th><th>Points</th></tr></thead><tbody>${F.slice(-10).reverse().map(r => `<tr><td class="mono">${new Date(r.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td><td><span class="chip ${r.practice ? '' : r.real ? '' : 'simchip'}">${r.practice ? 'PRACTICE' : r.real ? 'REAL REPLAY' : 'SIMULATED'}</span></td><td>${ARROW[r.call]}</td><td class="muted">${CONF[r.conf]}</td><td>${ARROW[r.outcome]}</td><td class="${r.correct ? 'win' : 'loss'}">${r.correct ? '✓ Right' : '✗ Missed'}</td><td class="mono">${r.practice ? '–' : (r.points > 0 ? '+' : '') + r.points}</td></tr>`).join('')}</tbody></table>`);
}

/* ---------- rulebook levels ---------- */
let openLevels = null;
function renderLevels(o) {
  const n = firstPlays(o.rounds).length, isOpen = l => o.unlockAll || n >= l.need, was = openLevels;
  openLevels = LEVELS.filter(isOpen).map(l => l.n);
  put($('levelbar'), LEVELS.map(l => `<button type="button" class="levelchip ${isOpen(l) ? 'open' : ''}" data-lv="${l.n}"><span class="lvnum">${isOpen(l) ? l.n : '🔒'}</span><span><b>${l.title}</b><small>${isOpen(l) ? 'Open' : `${l.need - n} more ${l.need - n === 1 ? 'round' : 'rounds'}`}</small></span></button>`).join(''));
  LEVELS.forEach(l => {
    const el = $('lv' + l.n), on = isOpen(l), left = l.need - n, lock = el.querySelector('.lvlock');
    el.classList.toggle('locked', !on); el.querySelector('.lvbody').hidden = !on; lock.hidden = on;
    el.querySelector('[data-lvstate]').textContent = on ? 'OPEN' : 'LOCKED';
    if (!on) put(lock, `<p class="muted">Play ${left} more ${left === 1 ? 'round' : 'rounds'} to open this level. Practice rounds count.</p><button class="btn primary" data-page="play">▶ Play a round</button><button type="button" class="linkbtn" data-unlockall>Open every level</button>`);
    if (was && on && !was.includes(l.n)) { el.classList.remove('justopen'); void el.offsetWidth; el.classList.add('justopen'); }
  });
}

function renderProgress() { const o = Store.load(); renderChip(o); renderToday(o); renderHomeRecord(o); put($('playstats'), tiles(o)); renderYou(o); renderLevels(o); }

/* ---------- the round ---------- */
const setStage = n => [0, 1, 2, 3].forEach(i => { const s = $('rs' + i); s.classList.toggle('done', i <= n); s.classList.toggle('now', i === n); });
const shake = el => { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };
let lastBrief = '';

const GAME = { locked: false, round: null, mode: 'daily', timers: [],
  today() {
    const d = window.GD, cp = d && d.premarket && d.premarket.checkpoints ? [...d.premarket.checkpoints].reverse().find(c => c.ready && c.rows && c.rows.find(r => r.sym === 'SPY' && r.open)) : null;
    const row = cp && cp.rows.find(r => r.sym === 'SPY'), spy = d && d.tape && d.tape.find(t => t.sym === 'SPY');
    if (d && !d.market_open && row && row.prev_close && spy && spy.px) return { id: 'sample-' + (d.premarket.day || d.session), real: true, day: d.premarket.day || d.session, prev: row.prev_close, gap: row.gap, first15: row.open.first15, close: spy.px };
    return dailyRound(new Date());
  },
  current() {
    if (this.mode !== 'practice') return this.today();
    return this.round && this.round.practice ? this.round : practiceRound(new Set(Store.load().rounds.map(r => r.id)));
  },
  brief() {
    const R = this.round = this.current(), played = !R.practice && Store.load().rounds.some(r => r.id === R.id);
    const html = `<div class="eyebrow ${R.real ? 'green' : ''}" style="${R.real ? '' : 'color:var(--orange)'}">${R.practice ? 'PRACTICE ROUND' : 'TODAY&#39;S ROUND'} · ${R.real ? 'REPLAY OF ' + esc(R.day) + ' (REAL MARKET DATA)' : 'SIMULATED EXAMPLE, NOT REAL MARKET DATA'}</div><p class="brieftext">SPY finished the day before at <b>$${R.prev.toFixed(2)}</b>. It opened <b>${pctText(R.gap)}</b> from there, which is called a gap. In the first 15 minutes after the open it moved another <b>${pctText(R.first15)}</b>. That&#39;s everything the crew knew at the time. Where did SPY close?</p><p class="muted" style="font-size:12px;margin:0">"Flat" means it closed within 0.20% of yesterday&#39;s close.</p>${played ? '<p class="playednote">You&#39;ve already played today&#39;s round, so this replay won&#39;t score. <button type="button" class="linkbtn" data-mode="practice">Try a practice round</button></p>' : ''}`;
    if (html !== lastBrief) {
      lastBrief = html; $('rbrief').innerHTML = html;
      $('rside').innerHTML = `<div class="briefchart">${briefChart(R)}</div><div class="waiting" id="waiting"><span class="eyebrow muted" id="crewstate">THE CREW IS WAITING</span><div class="waitrow">${agents.map((a, i) => `<div style="--i:${i}">${portrait(i)}${a.name}</div>`).join('')}</div><p class="muted">Their reads stay hidden until you lock in.</p></div>`;
    }
    setStage(1);
  },
  open() { if (!this.locked) this.brief(); },
  lock(e) {
    e.preventDefault();
    const fd = new FormData($('rform')), dir = fd.get('dir'), conf = fd.get('conf'), why = $('rreason').value;
    if (!dir || !conf || !why) { $('rhint').textContent = 'Pick a direction, how sure you are, and a reason.'; shake($('rform')); return; }
    this.locked = true; const R = this.round;
    $('rform').querySelectorAll('input,select,button').forEach(x => x.disabled = true);
    $('lockin').textContent = '🔒 LOCKED IN'; $('lockin').classList.add('stamped'); $('rhint').textContent = '';
    const C = crew(R), O = outcome(R), bot = C[3].vote, right = dir === O.dir, botRight = bot === O.dir;
    const before = Store.load(), lvBefore = levelFor(firstPlays(before.rounds).length).n;
    const o = addRound(before, { id: R.id, day: R.day, real: R.real, practice: !!R.practice, call: dir, conf, reason: why, outcome: O.dir, correct: right, botCorrect: botRight, points: R.practice ? 0 : scoreCall(right, conf), pct: +O.pct.toFixed(2), votes: Object.fromEntries(C.map((c, i) => [WHO[i], c.vote])), at: new Date().toISOString() });
    Store.save(o);
    const pts = o.rounds[o.rounds.length - 1].points, counted = o.rounds.filter(r => r.id === R.id).length === 1, lvNow = levelFor(firstPlays(o.rounds).length);

    setStage(2);
    $('crewstate').textContent = 'THE CREW HAS VOTED'; $('waiting').classList.add('voted');
    $('rreveal').classList.remove('hidden');
    $('rreveal').innerHTML = `<div class="eyebrow green" style="margin-top:22px">THE CREW&#39;S READ</div><div class="crew">${C.map((c, i) => { const a = agents[c.a]; return `<div class="agent flipin" style="--i:${i}">${portrait(c.a)}<h3>${a.name}</h3><p>${c.t}</p><span class="vote ${c.vote}">${ARROW[c.vote]}</span></div>`; }).join('')}</div><p class="flipin" style="--i:4;margin:0">The bot&#39;s call: <span class="vote ${bot}">${ARROW[bot]}</span> <span class="chip simchip" style="margin-left:8px">EDUCATIONAL SIMULATION</span></p>`;
    $('rreveal').scrollIntoView({ behavior: motionReduced() ? 'auto' : 'smooth', block: 'start' });

    const who = C.filter(c => c.vote === O.dir && c.a < 3).map(c => agents[c.a].name);
    const L = O.dir === 'flat' ? { t: 'Most days, the market barely moves.', b: 'SPY closes within a fraction of a percent of the day before more often than beginners expect. "Flat" is a real answer, and a careful player picks it when the evidence is weak.' } : who.includes('Atlas') ? { t: 'Momentum can carry through the day.', b: 'The first few minutes after the open often show which way buyers and sellers are leaning. That early push is called momentum, and on this day it held.' } : who.includes('Echo') ? { t: 'A gap can set the tone.', b: 'When a price opens well above or below yesterday&#39;s close, it often keeps going that way if the news behind it is strong.' } : who.includes('Shield') ? { t: 'Big gaps often partly reverse.', b: 'After a big gap, some traders take quick profits, which can pull the price back toward yesterday&#39;s close. That&#39;s called filling the gap.' } : { t: 'Sometimes nobody sees it coming.', b: 'None of the crew&#39;s simple rules caught this move. Markets react to things that happen during the day, and no rule catches everything.' };
    const head = right && !botRight ? 'You beat the bot.' : !right && botRight ? 'The bot got this one.' : right ? 'You and the bot were both right.' : 'You and the bot both missed.';
    const note = right && !botRight ? 'The crew is an early beta, and here its simple rules got it wrong.' : !right && botRight ? 'Look at what the crew weighed in the briefing: the gap and the first 15 minutes.' : right ? 'Nice read. Check whether you got there for the same reason as the crew.' : (who.length ? `You and the bot missed it, but ${who.join(' and ')} saw it. Read why below.` : 'Neither you nor the crew saw this move coming.');
    const score = R.practice ? '<b>Practice round.</b> It doesn&#39;t score, but it counts toward new Rulebook levels.' : counted ? `<b class="pointsbig ${pts < 0 ? 'loss' : ''}"><span data-count="${pts}" data-sign>${pts}</span> points.</b> Right calls earn more when you were more sure, and wrong ones cost more.` : 'Practice replay. You&#39;ve already played this round, so no points this time.';
    const levelUp = lvNow.n > lvBefore ? `<div class="levelup"><span class="lvnum">${lvNow.n}</span><div><div class="eyebrow green">LEVEL ${lvNow.n} UNLOCKED</div><b>${lvNow.title}</b></div><button class="btn primary" data-page="learn">Open the Rulebook →</button></div>` : '';
    const next = R.practice ? '<button class="btn primary" type="button" id="rnext">▶ Next practice round</button><button class="btn" type="button" data-mode="daily">Back to today&#39;s round</button>' : '<button class="btn primary" type="button" data-mode="practice">▶ Try a practice round</button><button class="btn" type="button" id="ragain">↺ Play it again</button><button class="btn" type="button" id="rshare">Copy my result</button>';

    const pause = motionReduced() ? 0 : 2300;
    this.timers.push(setTimeout(() => {
      setStage(3);
      $('rresult').classList.remove('hidden');
      $('rresult').innerHTML = `<div class="eyebrow green" style="margin-top:24px">THE DEBRIEF</div><div class="resultgrid"><div><h2 class="pop headline" style="margin:8px 0 4px">${head}</h2><p class="muted" style="margin:0">SPY closed at $${R.close.toFixed(2)}, ${pctText(O.pct)} from the day before. That counts as <b>${ARROW[O.dir]}</b>. ${note}</p><p class="scoreline">${score}</p></div><div class="briefchart">${briefChart(R, true)}</div></div>
        <div class="verdict">${[['You', ARROW[dir], right], ['The bot', ARROW[bot], botRight], ...C.slice(0, 3).map(c => [agents[c.a].name, ARROW[c.vote], c.vote === O.dir])].map((v, i) => `<div class="card enter" style="--i:${i};padding:14px"><div class="eyebrow muted">${v[0].toUpperCase()}</div><div style="font-size:16px;margin:6px 0">${v[1]}</div><span class="vote ${v[2] ? '' : 'down'}">${v[2] ? '✓ RIGHT' : '✗ MISSED'}</span></div>`).join('')}</div>
        ${levelUp}<div class="lesson enter"><div class="eyebrow green">LESSON OF THE DAY</div><h3 style="margin:6px 0">${L.t}</h3><p class="muted" style="margin:0 0 8px">${L.b}</p><a href="#learn" data-page="learn">Read more in the Rulebook →</a></div>
        <div class="row resultrow">${next}</div>`;
      countUps($('rresult'));
      this.share = shareText(dir, O, pts, right, o);
      if (right && !botRight) confetti();
      renderProgress(); glossify();
      $('rresult').scrollIntoView({ behavior: motionReduced() ? 'auto' : 'smooth', block: 'start' });
    }, pause));
  },
  reset() {
    this.timers.forEach(clearTimeout); this.timers = []; this.locked = false;
    $('rform').reset(); $('rform').querySelectorAll('input,select,button').forEach(x => x.disabled = false);
    $('lockin').textContent = '🔒 LOCK IN MY CALL'; $('lockin').classList.remove('stamped');
    $('rreveal').classList.add('hidden'); $('rresult').classList.add('hidden'); $('rhint').textContent = '';
    lastBrief = ''; this.brief(); $('round').scrollIntoView({ block: 'start' });
  },
  next() { this.round = null; this.reset(); },
  setMode(m) {
    this.mode = m; this.round = null;
    document.querySelectorAll('.modetabs [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    $('playtitle').textContent = m === 'practice' ? 'Practice round.' : 'Today’s round.';
    this.reset();
  },
};

function shareText(dir, O, pts, right, o) {
  const day = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), s = streaks(o.rounds, new Date());
  return [`Meeple · ${day}`, `My call: ${ARROW[dir]} · SPY closed ${ARROW[O.dir]}`, `${right ? '✓' : '✗'} ${pts > 0 ? '+' : ''}${pts} points · ${s.current} day streak`, `Can you beat Meeple? ${location.origin}`].join('\n');
}
async function copyResult(btn) {
  try { await navigator.clipboard.writeText(GAME.share); btn.textContent = '✓ Copied'; } catch { btn.textContent = 'Couldn’t copy'; }
  setTimeout(() => { btn.textContent = 'Copy my result'; }, 1800);
}

/* ---------- home hero ---------- */
function heroTalk() {
  const t = $('herotalk'), who = [...document.querySelectorAll('.heroart [data-who]')];
  let i = -1;
  const speak = () => {
    if ($('home').classList.contains('hidden') || document.hidden) return;
    i = (i + 1) % agents.length;
    t.textContent = agents[i].bubble; t.classList.remove('say'); void t.offsetWidth; t.classList.add('say');
    who.forEach((g, k) => g.classList.toggle('speaking', k === i));
  };
  speak(); setInterval(speak, 3400);
}

export function initPlay(deps) {
  ({ agents, page, select, glossify } = deps);
  window.GAME = GAME;
  window.gameData = () => { renderProgress(); if (!GAME.locked && !$('play').classList.contains('hidden')) GAME.brief(); };
  $('rform').onsubmit = e => GAME.lock(e);
  $('homeagents').innerHTML = agents.map((a, i) => `<button class="agent reveal" style="--i:${i}" data-meet="${i}">${portrait(i)}<h3>${a.name} · ${a.role}</h3><p class="muted" style="font-size:12px">${a.intro}</p><span class="go">Meet ${a.name} <i>→</i></span></button>`).join('');
  $('howagents').innerHTML = agents.map((a, i) => `<div class="agent">${portrait(i)}<h3>${a.name} · ${a.role}</h3><p class="muted" style="font-size:12px">${a.intro}</p></div>`).join('');
  mountPayoff($('payoff')); $('ruin').innerHTML = ruinBars();
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-mode],[data-lv],[data-meet],[data-unlockall],#ragain,#rnext,#rshare');
    if (!b) return;
    if (b.dataset.mode) GAME.setMode(b.dataset.mode);
    else if (b.dataset.lv) $('lv' + b.dataset.lv).scrollIntoView({ behavior: motionReduced() ? 'auto' : 'smooth', block: 'center' });
    else if (b.dataset.meet) { page('boardroom'); select(+b.dataset.meet); }
    else if ('unlockall' in b.dataset) { const o = Store.load(); o.unlockAll = true; Store.save(o); renderProgress(); }
    else if (b.id === 'ragain') GAME.reset();
    else if (b.id === 'rnext') GAME.next();
    else if (b.id === 'rshare') copyResult(b);
  });
  $('youreset').onclick = () => { if (confirm('Reset your scoreboard? This clears your rounds, points and streak from this browser.')) { Store.save(newPlayer()); renderProgress(); GAME.reset(); } };
  document.addEventListener('meeple:page', e => { if (e.detail === 'scoreboard') { countUps($('you')); } });
  renderProgress(); heroTalk(); reveals(document);
}
