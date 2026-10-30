import { mountShell, esc, reducedMotion } from '../lib/shell';
import { dailySeed, puzzleNumber, randomPracticeSeed, generatePuzzle, MAP_BARS, BARS, TURNS, PATTERNS, barTime, roundStep } from '../puzzle/generate';
import type { Puzzle, PatternId } from '../puzzle/generate';
import { renderChart, geom, W, H } from '../chart/chart';
import type { Mark } from '../chart/chart';
import { newSide, applyMove, simulate, legal, isOpen, chunkEnd, atr, tradeR, STOP_ATR, TARGET_ATR } from '../game/engine';
import type { Side, BoardMap, Move, StopKind, TargetKind, Read, Action, Trade } from '../game/engine';
import { score, outcome, shareText, patternName } from '../game/score';
import type { Result, Tile } from '../game/score';
import { crewCards, botNote } from '../game/insights';
import { botMove } from '../game/bot';
import { recordDaily, savedGame, loadStats } from '../game/stats';
import '../styles/chart.css';
import '../styles/play.css';

mountShell();
const $ = (id: string) => document.getElementById(id)!;
const q = new URLSearchParams(location.search);
const today = dailySeed();
// Seeds: practice seeds start with "p-". A date seed is a daily puzzle, and future days are never shown.
let seed = q.get('seed') || '';
const isDate = /^\d{4}-\d{2}-\d{2}$/.test(seed);
if (seed && !isDate && !seed.startsWith('p-')) seed = '';
if (isDate && seed > today) seed = today;
const practice = seed ? seed.startsWith('p-') : q.get('mode') === 'practice';
if (!seed) seed = practice ? randomPracticeSeed() : today;
if (practice && q.get('seed') !== seed) history.replaceState(null, '', `/play?mode=practice&seed=${encodeURIComponent(seed)}`);
const num = practice ? null : puzzleNumber(seed);
const FAST = q.get('fast') === '1';
const reduced = () => FAST || reducedMotion();
$('ptitle').textContent = practice ? 'Practice puzzle' : `Puzzle #${num}`;
$('pseed').innerHTML = `MEEP · seed <code>${esc(seed)}</code>${practice ? ' · reuse this link to replay it' : seed === today ? ' · same for everyone today (New York date)' : ' · an earlier daily puzzle'}`;

// ---------- sound (optional, off by default) ----------
let soundOn = false; try { soundOn = localStorage.getItem('meeple.sound') === 'on'; } catch {}
let actx: AudioContext | null = null;
function blip(freq = 520, dur = 0.04, vol = 0.03) {
  if (!soundOn) return;
  try { actx = actx || new AudioContext(); const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = freq; g.gain.value = vol; o.connect(g).connect(actx.destination); o.start(); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur); o.stop(actx.currentTime + dur); } catch {}
}
const sb = $('soundbtn') as HTMLButtonElement;
const paintSound = () => { sb.textContent = `Sound: ${soundOn ? 'on' : 'off'}`; sb.setAttribute('aria-pressed', String(soundOn)); };
sb.onclick = () => { soundOn = !soundOn; try { localStorage.setItem('meeple.sound', soundOn ? 'on' : 'off'); } catch {} paintSound(); blip(660); };
paintSound();

// ---------- state ----------
let p: Puzzle;
try { p = generatePuzzle(seed); } catch {
  $('chart').innerHTML = '';
  $('panel').innerHTML = '<h2 id="paneltitle">This puzzle could not be built</h2><p>Something went wrong making this imaginary day. Try a <a href="/play?mode=practice">new practice puzzle</a>.</p>';
  throw new Error('puzzle');
}
type Phase = 'map' | 'turn' | 'reveal' | 'done';
interface St { phase: Phase; map: BoardMap; you: Side; bot: Side | null; botState: unknown; turnIdx: number; shown: number; pending: 'L' | 'S' | null; stop: StopKind; target: TargetKind; active: number; botLast: Action | null }
const st: St = { phase: 'map', map: { levels: [], read: null, pattern: null }, you: newSide(), bot: newSide(), botState: null, turnIdx: 0, shown: MAP_BARS, pending: null, stop: 'normal', target: 'medium', active: -1, botLast: null };
const PROG = 'meeple.progress.v1';
function saveProgress() { if (practice) return; try { localStorage.setItem(PROG, JSON.stringify({ seed, map: st.map, you: st.you, bot: st.bot, botState: st.botState, turnIdx: st.turnIdx, shown: st.shown })); } catch {} }
function loadProgress() { if (practice) return; try { const g = JSON.parse(localStorage.getItem(PROG) || 'null'); if (g && g.seed === seed) { Object.assign(st, { map: g.map, you: g.you, bot: g.bot, botState: g.botState, turnIdx: g.turnIdx, shown: g.shown, phase: g.turnIdx > 0 || g.map.read ? 'turn' : 'map' }); return true; } } catch {} return false; }
const clearProgress = () => { try { localStorage.removeItem(PROG); } catch {} };
const live = (t: string) => { $('live').textContent = t; };

// ---------- chart ----------
const toMark = (who: 'you' | 'bot', t: Trade | null): Mark[] => t ? [{ who, dir: t.dir, entryBar: t.entryBar, entry: t.entry, stop: t.stop, target: t.target, exitBar: t.exitBar, exit: t.exit }] : [];
function drawChart(animateFrom?: number, extra: { ghost?: boolean; full?: boolean } = {}) {
  const marks = [...toMark('you', st.you.trade && st.you.trade.entryBar < st.shown ? st.you.trade : null), ...(st.phase === 'map' ? [] : toMark('bot', st.bot?.trade && st.bot.trade.entryBar < st.shown ? st.bot.trade : null))];
  $('chart').innerHTML = renderChart(p, { shown: st.shown, animateFrom, reduced: reduced(), levels: st.map.levels, activeLevel: st.active, marks, ghost: extra.ghost ? p.best : null, fullSpan: extra.full });
}
// Dragging level lines while mapping the board.
function svgY(ev: PointerEvent): number { const svg = $('chart').querySelector('svg')!; const r = svg.getBoundingClientRect(); return (ev.clientY - r.top) / r.height * H; }
let dragging = -1;
$('chart').addEventListener('pointerdown', ev => {
  if (st.phase !== 'map') return;
  const g = (ev.target as Element).closest('[data-lvl]');
  const gm = geom(p, { shown: st.shown, marks: [] });
  if (g) { dragging = +(g as HTMLElement).dataset.lvl!; }
  else if (st.map.levels.length < 3) { st.map.levels.push(snap(gm.price(svgY(ev)))); dragging = st.map.levels.length - 1; }
  else return;
  st.active = dragging; ($('chart') as HTMLElement).setPointerCapture(ev.pointerId); drawChart(); renderPanel(); ev.preventDefault();
});
$('chart').addEventListener('pointermove', ev => {
  if (dragging < 0) return;
  const gm = geom(p, { shown: st.shown, marks: [] });
  st.map.levels[dragging] = snap(Math.min(gm.hi, Math.max(gm.lo, gm.price(svgY(ev))))); drawChart();
  const inp = document.querySelector<HTMLInputElement>(`#lvl${dragging}`); if (inp) inp.value = st.map.levels[dragging].toFixed(2);
});
const endDrag = () => { if (dragging >= 0) { dragging = -1; renderPanel(); } };
$('chart').addEventListener('pointerup', endDrag); $('chart').addEventListener('pointercancel', endDrag);
const snap = (v: number) => Math.round(v * 100) / 100;
void W;

// ---------- tiles ----------
function tileHtml(t: Tile, i: number, reveal: boolean, who: string) {
  const cls = !reveal ? 'pending' : t.action === '.' ? 'none' : t.well === null ? 'pass' : t.well ? 'well' : 'poor';
  const glyph = !reveal ? '' : t.action === '.' ? '·' : t.well === null ? '–' : t.well ? '■' : '□';
  const word: Record<string, string> = { L: 'long', S: 'short', P: 'pass', H: 'hold', X: 'exit', '.': 'no move needed' };
  const label = `${who} turn ${i + 1}: ${word[t.action]}${reveal && t.well !== null && t.action !== '.' ? (t.well ? ', acted well' : ', acted poorly') : ''}`;
  return `<span class="tile ${cls}${reveal && !reduced() ? ' flip' : ''}" style="--i:${i}" role="img" aria-label="${label}"><b>${t.action === '.' ? '' : t.action}</b><i>${glyph}</i></span>`;
}
function drawTiles() {
  const ts: Tile[] = st.you.turns.map(r => ({ action: r.action, well: null }));
  while (ts.length < TURNS.length) ts.push({ action: '.', well: null });
  $('tiles').innerHTML = `<span class="who">You</span>` + ts.map((t, i) => i < st.you.turns.length ? tileHtml(t, i, false, 'Your') : `<span class="tile empty" aria-hidden="true"></span>`).join('');
}

// ---------- panels ----------
const READS: [Read, string][] = [['up', '▲ Uptrend'], ['down', '▼ Downtrend'], ['range', '↔ Range']];
function renderPanel() {
  const el = $('panel');
  if (st.phase === 'map') {
    const lv = st.map.levels.map((v, i) => `<div class="lvlrow"><label for="lvl${i}">Level ${i + 1}</label><input id="lvl${i}" type="number" inputmode="decimal" step="0.01" value="${v.toFixed(2)}"><button class="btn small" data-rm="${i}" aria-label="Remove level ${i + 1}">Remove</button></div>`).join('');
    el.innerHTML = `<h2 id="paneltitle">Map the board</h2>
      <p class="muted">Here are MEEP's first 90 minutes. Mark up to 3 levels you think matter (tap or drag on the chart), pick your read, and name the pattern if you like. Then the turns begin.</p>
      <div class="lvls">${lv}${st.map.levels.length < 3 ? `<button class="btn small" id="addlvl">+ Add a level</button>` : ''}</div>
      <fieldset class="seg"><legend>Your read on the opening</legend>${READS.map(([k, t]) => `<button class="btn${st.map.read === k ? ' sel' : ''}" data-read="${k}" aria-pressed="${st.map.read === k}">${t}</button>`).join('')}</fieldset>
      <label class="patsel">Pattern name (optional) <select id="pat"><option value="">Not sure</option>${PATTERNS.map(x => `<option value="${x.id}"${st.map.pattern === x.id ? ' selected' : ''}>${x.name}</option>`).join('')}</select></label>
      <div class="actions"><button class="btn primary big" id="lock"${st.map.read ? '' : ' disabled'}>Lock in my map</button><span class="muted small">${st.map.read ? 'Press Enter to lock in.' : 'Pick a read to continue.'}</span></div>`;
    el.querySelectorAll<HTMLInputElement>('.lvlrow input').forEach((inp, i) => inp.onchange = () => { const v = parseFloat(inp.value); if (isFinite(v) && v > 0) { st.map.levels[i] = snap(v); drawChart(); } });
    el.querySelectorAll<HTMLButtonElement>('[data-rm]').forEach(b => b.onclick = () => { st.map.levels.splice(+b.dataset.rm!, 1); st.active = -1; drawChart(); renderPanel(); });
    const add = el.querySelector<HTMLButtonElement>('#addlvl'); if (add) add.onclick = () => { st.map.levels.push(snap(p.bars[st.shown - 1][3])); st.active = st.map.levels.length - 1; drawChart(); renderPanel(); document.querySelector<HTMLInputElement>(`#lvl${st.active}`)?.focus(); };
    el.querySelectorAll<HTMLButtonElement>('[data-read]').forEach(b => b.onclick = () => { st.map.read = b.dataset.read as Read; renderPanel(); el.querySelector<HTMLButtonElement>(`[data-read=${st.map.read}]`)?.focus(); });
    (el.querySelector('#pat') as HTMLSelectElement).onchange = e => { st.map.pattern = ((e.target as HTMLSelectElement).value || null) as PatternId | null; };
    (el.querySelector('#lock') as HTMLButtonElement).onclick = lockMap;
    return;
  }
  if (st.phase === 'turn') {
    const k = st.turnIdx, at = TURNS[k], last = p.bars[at - 1][3], t = st.you.trade;
    const head = `<h2 id="paneltitle">Turn ${k + 1} of ${TURNS.length} · ${barTime(at)} ET</h2>`;
    const status = t && isOpen(st.you) ? `<p>You're ${t.dir === 1 ? 'long' : 'short'} from ${t.entry.toFixed(2)}. MEEP is at ${last.toFixed(2)}, so the trade is at <b>${tradeR(t, last) >= 0 ? '+' : ''}${tradeR(t, last).toFixed(1)}R</b>.</p>` : `<p class="muted">MEEP is at ${last.toFixed(2)}. You're flat. One trade per puzzle; everything is closed by the 3:25 rule.</p>`;
    const botLine = st.botLast ? `<p class="botline">Bot's last move: <b>${moveWord(st.botLast)}</b></p>` : '';
    let body = '';
    if (isOpen(st.you)) body = `<div class="actions"><button class="btn big" data-act="H">Hold <kbd>H</kbd></button><button class="btn big" data-act="X">Exit <kbd>X</kbd></button></div>`;
    else if (st.pending) {
      const a = atr(p, at), px = p.bars[at][0];
      body = `<p>Going <b>${st.pending === 'L' ? '▲ long' : '▼ short'}</b> at the next bar's open. Choose how much room to give it.</p>
        <fieldset class="seg"><legend>Stop (where you'd get out if wrong)</legend>${(['tight', 'normal', 'wide'] as StopKind[]).map((s, i) => `<button class="btn${st.stop === s ? ' sel' : ''}" data-stop="${s}" aria-pressed="${st.stop === s}">${cap(s)} <small>${(STOP_ATR[s] * a / px * 100).toFixed(2)}% away</small> <kbd>${i + 1}</kbd></button>`).join('')}</fieldset>
        <fieldset class="seg"><legend>Target (where you'd take the gain)</legend>${(['small', 'medium', 'large'] as TargetKind[]).map((s, i) => `<button class="btn${st.target === s ? ' sel' : ''}" data-tgt="${s}" aria-pressed="${st.target === s}">${cap(s)} <small>${(TARGET_ATR[s] / STOP_ATR[st.stop]).toFixed(1)}R</small> <kbd>${i + 4}</kbd></button>`).join('')}</fieldset>
        <div class="actions"><button class="btn primary big" data-act="go">Confirm <kbd>Enter</kbd></button><button class="btn" data-act="back">Back</button></div>`;
    } else body = `<div class="actions"><button class="btn big long" data-act="L">▲ Long <kbd>L</kbd></button><button class="btn big short" data-act="S">▼ Short <kbd>S</kbd></button><button class="btn big" data-act="P">Pass <kbd>P</kbd></button></div>`;
    el.innerHTML = head + status + body + botLine;
    el.classList.remove('pulse'); void el.offsetWidth; if (!reduced()) el.classList.add('pulse');
    el.querySelectorAll<HTMLButtonElement>('[data-act]').forEach(b => b.onclick = () => act(b.dataset.act!));
    el.querySelectorAll<HTMLButtonElement>('[data-stop]').forEach(b => b.onclick = () => { st.stop = b.dataset.stop as StopKind; renderPanel(); focusSel('stop'); });
    el.querySelectorAll<HTMLButtonElement>('[data-tgt]').forEach(b => b.onclick = () => { st.target = b.dataset.tgt as TargetKind; renderPanel(); focusSel('tgt'); });
    el.querySelector<HTMLButtonElement>('[data-act]')?.focus({ preventScroll: true });
    return;
  }
  if (st.phase === 'reveal') {
    const k = st.turnIdx, end = chunkEnd(k);
    el.classList.remove('pulse');
    el.innerHTML = `<h2 id="paneltitle">Playing ${barTime(TURNS[k])} to ${end >= BARS ? '4:00' : barTime(end)} ET</h2><p class="muted">Watch the bars come in.</p><div class="actions"><button class="btn" id="skip">Skip ahead <kbd>Space</kbd></button></div>`;
    (el.querySelector('#skip') as HTMLButtonElement).onclick = () => { skip = true; };
    return;
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const moveWord = (a: Action) => ({ L: 'Long', S: 'Short', P: 'Pass', H: 'Hold', X: 'Exit', '.': 'Done for the day' }[a]);
const focusSel = (k: string) => document.querySelector<HTMLButtonElement>(`[data-${k}].sel`)?.focus();

function lockMap() {
  if (!st.map.read) return;
  st.phase = 'turn'; st.active = -1; saveProgress(); drawChart(); renderPanel(); drawTiles();
  live('Map locked in. Turn 1 of 5.');
}
function act(a: string) {
  if (st.phase !== 'turn') return;
  if (a === 'back') { st.pending = null; renderPanel(); return; }
  if (a === 'L' || a === 'S') { if (isOpen(st.you)) return; st.pending = a; renderPanel(); return; }
  if (a === 'go' && st.pending) { const m: Move = { action: st.pending, stop: st.stop, target: st.target }; st.pending = null; void doTurn(m); return; }
  const ok = legal(st.you);
  if ((a === 'P' || a === 'H' || a === 'X') && ok.includes(a as Action)) void doTurn({ action: a as Action });
}

let skip = false;
async function doTurn(m: Move) {
  const k = st.turnIdx;
  st.phase = 'reveal';   // lock input right away so a double press can't play the turn twice
  st.you = applyMove(p, st.you, k, m); blip(440);
  if (st.bot) {
    const r = await botMove(seed, k, st.botState);
    if (!r) st.bot = null;
    else { st.bot = applyMove(p, st.bot, k, r.move); st.botState = r.botState; st.botLast = st.bot.turns[st.bot.turns.length - 1].action; }
  }
  drawTiles();
  st.phase = 'reveal'; renderPanel();
  const from = TURNS[k], end = chunkEnd(k), n = end - from;
  skip = false;
  const delay = reduced() ? 0 : (m.action === '.' ? 1500 : 4000) / n;
  for (let i = from; i < end; i++) {
    st.shown = i + 1;
    st.you = simulate(p, st.you, i, i + 1); if (st.bot) st.bot = simulate(p, st.bot, i, i + 1);
    if (delay && !skip) { drawChart(i); blip(300 + (p.bars[i][3] >= p.bars[i][0] ? 120 : 0), 0.02, 0.012); await wait(delay); }
  }
  drawChart(skip || !delay ? undefined : end);
  const t = st.you.trade;
  live(`Bars to ${end >= BARS ? '4:00' : barTime(end)} ET revealed. MEEP at ${p.bars[end - 1][3].toFixed(2)}.${t && t.exitBar !== undefined && t.exitBar < end && t.exitBar >= from ? ` Your trade closed ${t.reason === 'stop' ? 'at your stop' : t.reason === 'target' ? 'at your target' : t.reason === 'close' ? 'at the 3:25 rule' : ''} for ${tradeR(t).toFixed(1)}R.` : ''}${st.botLast ? ` Bot's move: ${moveWord(st.botLast)}.` : ''}`);
  st.turnIdx = k + 1;
  if (st.turnIdx >= TURNS.length) return finish();
  saveProgress();
  if (legal(st.you)[0] === '.') return doTurn({ action: '.' });   // trade done: nothing left to decide
  st.phase = 'turn'; renderPanel();
}
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

document.addEventListener('keydown', e => {
  if ((e.target as HTMLElement).closest('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (st.phase === 'map' && e.key === 'Enter' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); lockMap(); }
  else if (st.phase === 'reveal' && (e.key === ' ' || k === 'escape')) { e.preventDefault(); skip = true; }
  else if (st.phase === 'turn') {
    if (st.pending) {
      if ('123'.includes(k) && k) { st.stop = (['tight', 'normal', 'wide'] as StopKind[])[+k - 1]; renderPanel(); }
      else if ('456'.includes(k) && k) { st.target = (['small', 'medium', 'large'] as TargetKind[])[+k - 4]; renderPanel(); }
      else if (e.key === 'Enter' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); act('go'); }
      else if (k === 'escape') act('back');
    } else if ('lsphx'.includes(k) && k.length === 1) act(k.toUpperCase());
  }
});

// ---------- results ----------
const fmtR = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(1)}R`;
function finish(saved = false) {
  st.phase = 'done'; st.shown = BARS; clearProgress();
  const you = score(p, st.map, st.you), bot = st.bot ? score(p, st.map, st.bot) : null;
  const oc = bot ? outcome(you.r, bot.r) : null;
  const url = `${location.origin}/play${practice ? `?seed=${seed}` : ''}`;
  const share = shareText(num, you, bot, url);
  let note = '';
  if (!practice && !saved) note = recordDaily({ seed, num: num!, r: you.r, botR: bot?.r ?? null, outcome: oc, share, state: { map: st.map, you: st.you, bot: st.bot } }).note;
  drawChart(undefined, { ghost: true, full: true });
  $('tiles').innerHTML = `<span class="who">You</span>` + you.tiles.map((t, i) => tileHtml(t, i, true, 'Your')).join('') + (bot ? `<span class="who bot">Bot</span>` + bot.tiles.map((t, i) => tileHtml(t, i, true, 'Bot')).join('') : '');
  if (!reduced()) you.tiles.forEach((_, i) => setTimeout(() => blip(500 + i * 60, 0.05, 0.02), 150 + i * 120));
  const headline = !bot ? 'The bot is sitting this one out' : oc === 'beat' ? 'You beat the bot' : oc === 'tied' ? 'You tied the bot' : 'The bot took this one';
  const sub = !bot ? 'Its moves are being rebuilt and it isn\'t playing yet, so today is you against the chart.' : oc === 'lost' ? 'No streak lost over it. Every puzzle is a lesson either way.' : '';
  const pr = you.process;
  const cards = crewCards(p, st.map, st.you, you);
  const s = loadStats();
  const dist = s.dist, tot = Math.max(1, dist.beat + dist.tied + dist.lost);
  const bar = (k: 'beat' | 'tied' | 'lost', label: string) => `<div class="dist"><span>${label}</span><i style="transform:scaleX(${(dist[k] / tot).toFixed(3)})"></i><b>${dist[k]}</b></div>`;
  $('panel').classList.remove('pulse');
  $('panel').innerHTML = `
    <div class="reveal"><p class="eyebrow">Today's pattern</p><h2 id="paneltitle" class="patname">${esc(patternName(p.pattern))}</h2>${st.map.pattern ? `<p class="muted">You named it ${esc(patternName(st.map.pattern))}${st.map.pattern === p.pattern ? '. Nice read.' : '.'}</p>` : ''}</div>
    <div class="score"><div class="side you"><span>You</span><b>${fmtR(you.r)}</b></div><div class="vs">vs</div><div class="side bot"><span>Bot</span><b>${bot ? fmtR(bot.r) : 'not playing yet'}</b></div></div>
    <h3>${headline}</h3>${sub ? `<p class="muted">${sub}</p>` : ''}${you.discipline ? '<p><b>Discipline:</b> you sat out a choppy day. That counts.</p>' : ''}
    <p class="muted small">R means multiples of the risk you chose: +1R is a gain the size of your stop distance. These are scores in a game on imaginary data, not trading results.</p>
    <h3>Process ${pr.points}/${pr.max}</h3>
    <ul class="proc"><li>${pr.levels ? '■' : '□'} Levels near key levels: ${pr.levels}/3${pr.matched.length ? ` (${pr.matched.join(', ')})` : ''}</li><li>${pr.read ? '■' : '□'} Trend read: ${pr.read ? 'right' : 'not this time'}</li><li>${pr.pattern ? '■' : '□'} Pattern name: ${pr.pattern ? 'right (2 points)' : st.map.pattern ? 'not this time' : 'skipped'}</li><li>${pr.stop ? '■' : '□'} Sensible stop: ${!st.you.trade ? 'no risk taken' : pr.stop ? 'yes' : 'too tight for normal wiggles'}</li></ul>
    <div class="actions"><button class="btn primary" id="share">Share</button><button class="btn" id="replay">Replay the day</button><span id="sharemsg" class="muted small" aria-live="polite"></span></div>
    <h3>From the crew</h3><div class="cards">${cards.map(c => `<article class="card"><b>${c.who}</b> <span class="muted small">on ${c.role}</span><p>${esc(c.text)}</p></article>`).join('')}</div>
    ${bot ? `<p class="botnote">${botNote(you.r, bot.r)}</p>` : ''}
    ${practice ? `<div class="actions"><a class="btn primary" href="/play?mode=practice">Another practice puzzle</a><a class="btn" href="/play">Today's puzzle</a></div>` : `
    <h3>Your stats</h3><div class="stats"><div><b>${s.played}</b><span>played</span></div><div><b>${s.streak}</b><span>streak</span></div><div><b>${s.best}</b><span>best streak</span></div><div><b>${s.freezes}</b><span>streak freezes</span></div></div>
    ${dist.beat + dist.tied + dist.lost ? bar('beat', 'Beat') + bar('tied', 'Tied') + bar('lost', 'Lost') : `<p class="muted small">Your beat, tied and lost record starts once the bot is playing.</p>`}
    ${note ? `<p>${esc(note)}</p>` : ''}
    <p class="next">Next puzzle in <b id="count">--:--:--</b></p><div class="actions"><a class="btn" href="/play?mode=practice">Practice</a></div>`}`;
  $('share').onclick = async () => {
    try { await navigator.clipboard.writeText(share); $('sharemsg').textContent = 'Copied. No spoilers in it.'; }
    catch { $('sharemsg').innerHTML = `<textarea readonly rows="5" aria-label="Share text">${esc(share)}</textarea>`; (document.querySelector('#sharemsg textarea') as HTMLTextAreaElement).select(); }
  };
  $('replay').onclick = () => replay();
  if (!practice) tick();
  live(`${headline}. You scored ${fmtR(you.r)}${bot ? `, the bot ${fmtR(bot.r)}` : ''}. Today's pattern was ${patternName(p.pattern)}.`);
  ($('paneltitle') as HTMLElement).setAttribute('tabindex', '-1'); ($('paneltitle') as HTMLElement).focus({ preventScroll: true });
  if (saved) $('panel').insertAdjacentHTML('afterbegin', '<p class="chip" style="margin-bottom:10px">You already played today. Here is how it went.</p>');
}
async function replay() {
  if (reduced()) { drawChart(undefined, { ghost: true, full: true }); return; }
  for (let i = 1; i <= BARS; i++) { st.shown = i; drawChart(i - 1, { full: true, ghost: i === BARS }); await wait(70); }
}
function msToNextNY(): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date());
  const g = (t: string) => +(parts.find(x => x.type === t)?.value || 0) % 24;
  const secs = g('hour') * 3600 + +(parts.find(x => x.type === 'minute')?.value || 0) * 60 + +(parts.find(x => x.type === 'second')?.value || 0);
  return (86400 - secs) * 1000;
}
function tick() {
  const el = document.getElementById('count'); if (!el) return;
  const s = Math.floor(msToNextNY() / 1000), hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60;
  el.textContent = [hh, mm, ss].map(x => String(x).padStart(2, '0')).join(':');
  setTimeout(tick, 1000);
}
void roundStep;

// ---------- boot ----------
const prior = !practice ? savedGame(seed) : null;
if (prior && prior.state) {
  const s = prior.state as { map: BoardMap; you: Side; bot: Side | null };
  Object.assign(st, { map: s.map, you: s.you, bot: s.bot });
  finish(true);
} else {
  loadProgress();
  drawChart(reduced() ? undefined : 0); drawTiles(); renderPanel();
  if (st.phase === 'turn' && st.turnIdx > 0) live(`Welcome back. Turn ${st.turnIdx + 1} of 5.`);
}
