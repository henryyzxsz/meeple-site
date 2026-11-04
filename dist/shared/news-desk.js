// The News tab: live index cards, the VIX, year-to-date moves and third-party headlines.
// Plain script, like headlines.js. It only shows what /api/markets and /api/news return and never fills gaps with made-up numbers.
(function () {
  var REFRESH_MS = 60000, LIST_STEP = 12, LINE = { sp500: '#4b8aff', nasdaq: '#9181e0', dow: '#d0790f' };
  // Personal-finance letters and life advice share the same feeds, but they aren't market news.
  var NOT_MARKET = /\b(my|our) (husband|wife|spouse|son|daughter|kids|children|mother|father|mom|dad|parents|sister|brother|boyfriend|girlfriend|family|stepchildren)\b|\b(i|we)['’]m? ?(am|are|re)? ?in (my|our) \d0s\b|\bwe['’]re in our\b|\bi['’]m \d{2}\b|\bshould (i|we)\b|\bam i\b|\bwhere most people go wrong\b/i;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var reduced = function () { var m = document.documentElement.dataset.motion; return m === 'reduced' || (m !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches); };
  var num = function (v, d) { return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  var signed = function (v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), 2) + '%'; };
  var dir = function (v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'flat'; };
  var arrow = function (v) { return v > 0 ? '▲' : v < 0 ? '▼' : '■'; };
  var money = function (q) { return (q.unit === '$' ? '$' : '') + num(q.px, 2) + (q.unit === '%' ? '%' : ''); };
  var ago = function (at) { var m = Math.max(1, Math.round((Date.now() - new Date(at)) / 60000)); return m < 60 ? m + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago'; };
  var when = function (iso) { return new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET'; };
  var safeUrl = function (u) { return /^https?:\/\//i.test(u) ? u : '#'; };
  var state = { markets: '', news: '', theme: 'All', shown: LIST_STEP, headlines: [], timer: 0, started: false };

  /* ---------- the four cards ---------- */
  function countUp(root) {
    root.querySelectorAll('[data-to]').forEach(function (el) {
      var to = +el.dataset.to, d = +el.dataset.dp, show = function (v) { el.textContent = num(v, d); };
      if (reduced()) return show(to);
      var t0 = performance.now();
      (function run(t) { var k = Math.min((t - t0) / 800, 1); show(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(run); })(t0);
    });
  }
  // Today's line: one smooth curve from yesterday's close through the day's real 5-minute prices to the latest level,
  // so a down day starts high and ends low. It is scaled to the day's own range, so real moves look like moves, and the
  // day's high and low are always kept, so a spike stays a spike. Mid-session it stops where the day is. No data, no line.
  function daySpark(q) {
    var d = q.day;
    if (!d) return '<p class="nd-noday">Today’s chart is unavailable right now.</p>';
    var BUCKETS = 36, raw = d.pts, vals = raw.map(function (p) { return p[1]; });
    var top = Math.max.apply(null, vals), bottom = Math.min.apply(null, vals), picks = [];
    for (var b = 0; b < BUCKETS; b++) {
      var inB = raw.filter(function (p) { return p[0] >= b / BUCKETS && (p[0] < (b + 1) / BUCKETS || (b === BUCKETS - 1 && p[0] <= 1)); });
      if (!inB.length) continue;
      var peak = inB.filter(function (p) { return p[1] === top || p[1] === bottom; })[0];
      picks.push(peak || inB[inB.length - 1]);
    }
    var last = raw[raw.length - 1];
    if (picks[picks.length - 1] !== last) picks.push(last);
    // Yesterday's close sits just before the open, so the gap at 9:30 shows too.
    var pts = [[0, d.base]].concat(picks.map(function (p) { return [0.03 + p[0] * 0.97, p[1]]; }));
    var all = pts.map(function (p) { return p[1]; }), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), span = hi - lo || 1;
    var xy = pts.map(function (p) { return [p[0] * 200, 50 - (p[1] - lo) / span * 44]; });
    var f = function (n) { return n.toFixed(1); }, line = 'M' + f(xy[0][0]) + ' ' + f(xy[0][1]);
    for (var i = 0; i < xy.length - 1; i++) {
      var p0 = xy[i - 1] || xy[i], p1 = xy[i], p2 = xy[i + 1], p3 = xy[i + 2] || p2;
      var c1y = Math.min(53, Math.max(3, p1[1] + (p2[1] - p0[1]) / 6)), c2y = Math.min(53, Math.max(3, p2[1] - (p3[1] - p1[1]) / 6));
      line += 'C' + f(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + f(c1y) + ' ' + f(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + f(c2y) + ' ' + f(p2[0]) + ' ' + f(p2[1]);
    }
    var tone = q.chg_pct >= 0 ? 'up' : 'down', id = 'ndg-' + q.id, end = xy[xy.length - 1];
    return '<svg class="nd-wipe" viewBox="0 0 200 56" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--' + tone + ')" stop-opacity=".22"/><stop offset="1" stop-color="var(--' + tone + ')" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + line + 'L' + f(end[0]) + ' 56L0 56Z" fill="url(#' + id + ')"/>' +
      '<path vector-effect="non-scaling-stroke" d="' + line + '" fill="none" stroke="var(--' + tone + ')" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function indexCard(q, i) {
    var hilo = q.hi ? '<span class="nd-range">Day range ' + num(q.lo, 2) + ' to ' + num(q.hi, 2) + '</span>' : '';
    return '<article class="nd-card" style="--i:' + i + '"><div class="nd-cardtop"><h2>' + esc(q.name) + '</h2><span class="nd-pill ' + dir(q.chg_pct) + '">' + arrow(q.chg_pct) + ' ' + signed(q.chg_pct) + '</span></div>' +
      '<div class="nd-level" data-to="' + q.px + '" data-dp="2">' + num(q.px, 2) + '</div>' + hilo +
      '<div class="nd-spark">' + daySpark(q) + '</div><div class="nd-ytd"><span>Year to date</span><b class="' + dir(q.ytd_pct) + '">' + signed(q.ytd_pct) + '</b></div></article>';
  }
  function vixZone(v) { return v < 15 ? ['Calm', 'Traders expect a quiet market.'] : v < 20 ? ['Normal', 'Traders expect ordinary ups and downs.'] : v < 30 ? ['Nervous', 'Traders expect bigger swings than usual.'] : ['High fear', 'Traders expect very large swings.']; }
  function vixCard(q, i) {
    var z = vixZone(q.px), at = Math.min(100, Math.max(0, (q.px - 10) / 30 * 100));
    return '<article class="nd-card nd-vix" style="--i:' + i + '"><div class="nd-cardtop"><h2>VIX <small>Fear gauge</small></h2><span class="nd-pill ' + dir(-q.chg_pct) + '">' + arrow(q.chg_pct) + ' ' + signed(q.chg_pct) + '</span></div>' +
      '<div class="nd-level" data-to="' + q.px + '" data-dp="2">' + num(q.px, 2) + '</div><span class="nd-zone">' + z[0] + '</span>' +
      '<div class="nd-gauge" role="img" aria-label="VIX at ' + num(q.px, 2) + ', ' + z[0] + '"><i style="--at:' + at.toFixed(1) + '%"></i></div><div class="nd-gaugekey"><span>Calm</span><span>Normal</span><span>Nervous</span><span>Fear</span></div><p>' + z[1] + '</p></article>';
  }

  /* ---------- year to date chart ---------- */
  function ytdChart(rows) {
    var W = 320, H = 150, series = rows.map(function (q) { return { q: q, pct: q.spark.map(function (v) { return (v / q.spark[0] - 1) * 100; }) }; });
    var all = [0].concat.apply([0], series.map(function (s) { return s.pct; })), lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), span = hi - lo || 1;
    var y = function (v) { return (H - 8 - (v - lo) / span * (H - 16)).toFixed(1); };
    var lines = series.map(function (s) { return '<path class="nd-draw" pathLength="1" vector-effect="non-scaling-stroke" d="M' + s.pct.map(function (v, i) { return (i / (s.pct.length - 1) * W).toFixed(1) + ' ' + y(v); }).join('L') + '" fill="none" stroke="' + LINE[s.q.id] + '" stroke-width="2"/>'; }).join('');
    var key = series.slice().sort(function (a, b) { return b.q.ytd_pct - a.q.ytd_pct; }).map(function (s) { return '<li><i style="background:' + LINE[s.q.id] + '"></i>' + esc(s.q.name) + '<b class="' + dir(s.q.ytd_pct) + '">' + signed(s.q.ytd_pct) + '</b></li>'; }).join('');
    return '<svg class="nd-ytdchart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Year-to-date change for the S&amp;P 500, Nasdaq and Dow"><path d="M0 ' + y(0) + 'H' + W + '" stroke="#282b33" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>' + lines + '</svg><ul class="nd-key">' + key + '</ul>';
  }

  function renderMarkets(m) {
    var key = JSON.stringify([m.indexes, m.also, m.market_open]);
    if (key === state.markets) return;
    var first = !state.markets; state.markets = key;
    var cards = $('ndcards'), core = m.indexes.filter(function (q) { return q.id !== 'vix'; }), vix = m.indexes.filter(function (q) { return q.id === 'vix'; })[0];
    cards.innerHTML = core.map(indexCard).join('') + (vix ? vixCard(vix, core.length) : '');
    if (first) countUp(cards);
    $('ndytd').innerHTML = core.length ? ytdChart(core) : '<p class="nd-empty">Year-to-date numbers are unavailable right now.</p>';
    $('ndalso').innerHTML = m.also.length ? m.also.map(function (q) { return '<li><span><b>' + esc(q.name) + '</b><small>' + esc(q.note) + '</small></span><span class="nd-num"><b>' + money(q) + '</b><small class="' + dir(q.chg_pct) + '">' + signed(q.chg_pct) + ' today</small></span></li>'; }).join('') : '<li class="nd-empty">Unavailable right now.</li>';
    var lead = m.indexes[0], eod = m.indexes.some(function (q) { return /end of day/.test(q.source); });
    $('ndstatus').className = 'nd-status ' + (m.market_open ? 'open' : '');
    $('ndstatus').innerHTML = '<span class="nd-dot"></span>' + (m.market_open ? 'Market open' : 'Market closed');
    $('ndasof').textContent = (m.market_open ? 'As of ' : 'Last update ') + when(lead.as_of) + (eod ? ' · end-of-day numbers' : ' · may be delayed');
  }
  function marketsDown() {
    if (state.markets) return;
    $('ndcards').innerHTML = '<div class="nd-down"><p>Market numbers are unavailable right now.</p><button type="button" class="nd-retry" data-nd-retry>Try again</button></div>';
    $('ndytd').innerHTML = $('ndalso').innerHTML = '<p class="nd-empty">Unavailable right now.</p>';
    $('ndstatus').className = 'nd-status'; $('ndstatus').innerHTML = '<span class="nd-dot"></span>Offline'; $('ndasof').textContent = '';
  }

  /* ---------- headlines ---------- */
  function renderChips(themes) {
    $('ndchips').innerHTML = [{ name: 'All' }].concat(themes.slice(0, 7)).map(function (t) { return '<button type="button" class="nd-chip" data-nd-theme="' + esc(t.name) + '" aria-pressed="' + (t.name === state.theme) + '">' + esc(t.name) + '</button>'; }).join('');
  }
  function story(h, lead) {
    var tags = (h.themes || []).slice(0, 2).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    return '<a class="nd-story' + (lead ? ' lead' : '') + '" href="' + esc(safeUrl(h.url)) + '" target="_blank" rel="noopener noreferrer"><span class="nd-meta"><b>' + esc(h.source) + '</b> · ' + esc(ago(h.at)) + '</span><strong>' + esc(h.title) + '</strong>' + (tags ? '<span class="nd-tags">' + tags + '</span>' : '') + '</a>';
  }
  function renderList() {
    var list = state.headlines.filter(function (h) { return state.theme === 'All' || (h.themes || []).indexOf(state.theme) >= 0; }), show = list.slice(0, state.shown);
    $('ndlist').innerHTML = show.length ? show.map(function (h, i) { return story(h, i === 0 && state.theme === 'All'); }).join('') : '<p class="nd-empty">No headlines right now.</p>';
    $('ndmore').hidden = list.length <= state.shown;
  }
  function renderNews(raw) {
    var b = window.MeepleHeadlines ? window.MeepleHeadlines.clean(raw) : raw, key = JSON.stringify([b.overview, b.headlines.map(function (h) { return h.url; })]);
    if (key === state.news) return;
    state.news = key; state.headlines = b.headlines.filter(function (h) { return !NOT_MARKET.test(h.title); });
    $('ndbrief').innerHTML = b.overview.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    $('ndmood').textContent = b.mood ? 'Tone: ' + b.mood : '';
    $('ndsources').textContent = b.sources.length ? 'Sources: ' + b.sources.join(', ') + '.' : '';
    renderChips(b.themes || []); renderList();
  }
  function newsDown() {
    if (state.news) return;
    $('ndbrief').innerHTML = '<li class="nd-empty">The news briefing is unavailable right now.</li>';
    $('ndlist').innerHTML = '<p class="nd-empty">No headlines right now.</p>'; $('ndchips').innerHTML = ''; $('ndmore').hidden = true;
  }

  /* ---------- loading ---------- */
  function load() {
    fetch('/api/markets', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(renderMarkets).catch(marketsDown);
    fetch('/api/news', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(renderNews).catch(newsDown);
  }
  function visible() { return !$('news').classList.contains('hidden') && !document.hidden; }
  function tick() { clearTimeout(state.timer); if (visible()) { load(); state.timer = setTimeout(tick, REFRESH_MS); } }

  document.addEventListener('meeple:page', function (e) { if (e.detail === 'news') tick(); });
  document.addEventListener('visibilitychange', tick);
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-nd-theme],[data-nd-retry],#ndmore');
    if (!t) return;
    if (t.dataset.ndTheme) {
      state.theme = t.dataset.ndTheme; state.shown = LIST_STEP;
      document.querySelectorAll('[data-nd-theme]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === t)); });
      renderList();
    } else if (t.id === 'ndmore') { state.shown += LIST_STEP; renderList(); }
    else tick();
  });
  if (location.hash === '#news') tick();
})();
