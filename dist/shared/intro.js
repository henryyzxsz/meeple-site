// The home page introduction: a live-looking chart in the hero, the game walkthrough, chapter dots and scroll-driven reveals.
// The hero chart is an illustration drawn from a seeded random walk, so it carries no prices or dates.
// The site switches sections with the address hash, so nothing here changes the hash: buttons scroll instead.
(function () {
  var home = document.querySelector(".m-home");
  if (!home) return;
  var root = document.documentElement, section = document.getElementById("home");
  var reduce = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches || root.getAttribute("data-motion") === "reduced"; };
  var shown = function () { return !section || !section.classList.contains("hidden"); };
  root.classList.add("m-js");
  var UP = "#489b80", DOWN = "#e86654", BLUE = "#4b8aff", AMBER = "#d0790f", LAV = "#9181e0";

  // Seeded, so the drawings look the same on every visit.
  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function nextCandle(prev, r, drift) {
    var o = prev ? prev.c : 100, c = o + (r() - 0.5 + drift) * 1.5;
    return { o: o, c: c, h: Math.max(o, c) + r() * 0.7, l: Math.min(o, c) - r() * 0.7, v: 0.4 + r() * 0.6 };
  }

  /* ---------- Hero: candles stream in, and every so often the six views vote and Meeple marks a trade. ---------- */
  var canvas = document.getElementById("m-hero-chart"), views = home.querySelectorAll(".m-views i"), verdict = document.getElementById("m-verdict");
  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext("2d"), r = rng(7), N = 54, candles = [], marks = [], lo = 0, hi = 0, step = 0, t0 = 0, running = false, visible = true, last = 0, drift = 0.08;
    for (var i = 0; i < N + 1; i++) { if (i % 18 === 0) drift = (r() - 0.45) * 0.35; candles.push(nextCandle(candles[i - 1], r, drift)); }
    var range = function () { var a = Infinity, b = -Infinity; candles.forEach(function (c) { a = Math.min(a, c.l); b = Math.max(b, c.h); }); return [a, b]; };
    var init = range(); lo = init[0]; hi = init[1];
    var size = function () { var d = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight; if (!w) return; canvas.width = w * d; canvas.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
    size(); window.addEventListener("resize", function () { size(); draw(1); });

    function vote() {
      // A trade only lands when enough views agree, the same rule the game uses.
      var n = 3 + Math.floor(r() * 4), order = [0, 1, 2, 3, 4, 5].sort(function () { return r() - 0.5; }).slice(0, n), up = candles[N].c >= candles[N - 6].c;
      views.forEach(function (v, k) { v.classList.toggle("on", order.indexOf(k) >= 0); });
      if (n >= 4) { marks.push({ at: N, up: up, born: performance.now() }); verdict.textContent = (up ? "Buy call" : "Buy put") + " · " + n + " of 6 agree"; }
      else verdict.textContent = "Only " + n + " of 6 agree · Meeple waits";
    }

    function draw(p) {
      var w = canvas.clientWidth, h = canvas.clientHeight, pad = 18, cw = (w - pad * 2) / (N - 1), now = performance.now();
      if (!w) return;
      var want = range(), m = (want[1] - want[0]) * 0.12; lo += (want[0] - m - lo) * 0.08; hi += (want[1] + m - hi) * 0.08;
      var y = function (v) { return pad + (1 - (v - lo) / (hi - lo)) * (h - pad * 2 - 26); }, x = function (k) { return pad + (k - p) * cw; };
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "#1c21300c"; ctx.lineWidth = 1;
      for (var g = 1; g < 5; g++) { var gy = Math.round(pad + g * (h - pad * 2) / 5) + 0.5; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }
      // A running average and a fast average, for texture.
      var avg = [], ema = [], sum = 0, e = candles[0].c;
      candles.forEach(function (c, k) { sum += (c.h + c.l + c.c) / 3; avg.push(sum / (k + 1)); e += (c.c - e) * 0.25; ema.push(e); });
      [[avg, LAV, 2], [ema, BLUE, 1.4]].forEach(function (s) { ctx.beginPath(); s[0].forEach(function (v, k) { k ? ctx.lineTo(x(k), y(v)) : ctx.moveTo(x(k), y(v)); }); ctx.strokeStyle = s[1]; ctx.globalAlpha = 0.75; ctx.lineWidth = s[2]; ctx.stroke(); ctx.globalAlpha = 1; });
      var bw = Math.max(3, cw * 0.56);
      candles.forEach(function (c, k) {
        var col = c.c >= c.o ? UP : DOWN, cx = x(k);
        ctx.globalAlpha = k === N ? Math.min(1, 1.2 - p) : 1; ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(cx, y(c.h)); ctx.lineTo(cx, y(c.l)); ctx.stroke();
        ctx.shadowColor = col; ctx.shadowBlur = k > N - 4 ? 14 : 0;
        ctx.fillRect(cx - bw / 2, Math.min(y(c.o), y(c.c)), bw, Math.max(1.5, Math.abs(y(c.o) - y(c.c))));
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#1c213010"; ctx.fillRect(cx - bw / 2, h - pad - c.v * 22, bw, c.v * 22);
        ctx.globalAlpha = 1;
      });
      marks = marks.filter(function (mk) { return x(mk.at) > -40; });
      marks.forEach(function (mk) {
        var c = candles[mk.at], mx = x(mk.at), my = y(c.c), age = (now - mk.born) / 1000, col = mk.up ? UP : DOWN, ring = (age % 1.6) / 1.6;
        ctx.strokeStyle = BLUE; ctx.globalAlpha = 1 - ring; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(mx, my, 6 + ring * 22, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
        ctx.fillStyle = BLUE; ctx.shadowColor = BLUE; ctx.shadowBlur = 18; ctx.beginPath(); ctx.arc(mx, my, 6, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
        var label = mk.up ? "BUY CALL" : "BUY PUT", ty = mk.up ? my + 30 : my - 22;
        ctx.font = "600 12px 'IBM Plex Mono', monospace"; var tw = ctx.measureText(label).width + 18;
        mx = Math.min(Math.max(mx, tw / 2 + 6), w - tw / 2 - 6); // keep the label inside the frame
        ctx.fillStyle = "#f2f3f5e6"; ctx.strokeStyle = col; ctx.lineWidth = 1;
        if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(mx - tw / 2, ty - 14, tw, 22, 6); ctx.fill(); ctx.stroke(); } else { ctx.fillRect(mx - tw / 2, ty - 14, tw, 22); }
        ctx.fillStyle = col; ctx.textAlign = "center"; ctx.fillText(label, mx, ty + 2);
      });
    }

    function frame(now) {
      if (!running) return;
      if (!t0) t0 = now;
      var p = Math.min(1, (now - t0) / 650);
      if (p >= 1) {
        t0 = now; p = 0;
        candles.shift(); marks.forEach(function (mk) { mk.at--; });
        step++; if (step % 20 === 0) drift = (r() - 0.45) * 0.35;
        candles.push(nextCandle(candles[candles.length - 1], r, drift));
        if (step % 9 === 0) vote();
      }
      if (now - last > 15) { draw(p); last = now; }
      requestAnimationFrame(frame);
    }
    var play = function () { if (running || reduce() || !visible || document.hidden || !shown()) return; size(); running = true; t0 = 0; requestAnimationFrame(frame); };
    var stop = function () { running = false; };
    // A still frame for anyone who prefers less motion, with one trade already marked.
    vote(); if (!marks.length) marks.push({ at: N - 8, up: true, born: performance.now() });
    draw(0);
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; visible ? play() : stop(); }).observe(canvas);
    document.addEventListener("visibilitychange", function () { document.hidden ? stop() : play(); });
    play();
  }

  /* ---------- The game frame: one chart, three layers that switch with the steps. ---------- */
  var svg = document.getElementById("m-frame-chart");
  if (svg) {
    var NS = "http://www.w3.org/2000/svg", rr = rng(42), list = [], dr = 0.12;
    for (var j = 0; j < 46; j++) { if (j === 18) dr = 0.22; if (j === 34) dr = -0.18; list.push(nextCandle(list[j - 1], rr, dr)); }
    var lo2 = Math.min.apply(null, list.map(function (c) { return c.l; })) - 1, hi2 = Math.max.apply(null, list.map(function (c) { return c.h; })) + 1;
    var X = function (k) { return 30 + k * (540 / 45); }, Y = function (v) { return 24 + (1 - (v - lo2) / (hi2 - lo2)) * 250; };
    var el = function (tag, attrs, parent) { var n = document.createElementNS(NS, tag); for (var a in attrs) n.setAttribute(a, attrs[a]); (parent || svg).appendChild(n); return n; };
    var text = function (s, attrs, parent) { var n = el("text", attrs, parent); n.textContent = s; return n; };
    var mono = "IBM Plex Mono, monospace", base = el("g", {});
    el("rect", { x: 26, y: 20, width: X(14) - 26, height: 258, fill: "#1f1f1f", "fill-opacity": ".03" }, base);
    text("LOOK BACK", { x: 32, y: 16, fill: "#666d79", "font-size": 10, "font-family": mono }, base);
    list.forEach(function (c, k) {
      var col = c.c >= c.o ? UP : DOWN, g = el("g", {}, base);
      el("line", { x1: X(k), x2: X(k), y1: Y(c.h), y2: Y(c.l), stroke: col }, g);
      el("rect", { x: X(k) - 4, y: Math.min(Y(c.o), Y(c.c)), width: 8, height: Math.max(1.5, Math.abs(Y(c.o) - Y(c.c))), fill: col }, g);
    });
    // Until step three, the candles after the hidden line are covered, as in the game.
    var cover = el("g", { "class": "hide" });
    el("rect", { x: X(30) + 6, y: 18, width: 600 - X(30), height: 264, fill: "#f5f6f8" }, cover);
    el("line", { x1: X(30) + 6, x2: X(30) + 6, y1: 22, y2: 280, stroke: BLUE, "stroke-dasharray": "4 5" }, cover);
    text("NEXT CANDLES HIDDEN", { x: X(30) + 16, y: 34, fill: "#666d79", "font-size": 10, "font-family": mono }, cover);
    var lay1 = el("g", { "class": "lay lay1" }), lay2 = el("g", { "class": "lay lay2" }), lay3 = el("g", { "class": "lay lay3" });
    [["Prior high", hi2 - 2.2], ["Today's open", list[14].o], ["Prior close", lo2 + 2.4]].forEach(function (lv) {
      el("line", { x1: 26, x2: 574, y1: Y(lv[1]), y2: Y(lv[1]), stroke: AMBER, "stroke-opacity": ".55" }, lay1);
      text(lv[0], { x: 570, y: Y(lv[1]) - 5, fill: AMBER, "font-size": 10, "text-anchor": "end", "font-family": mono }, lay1);
    });
    var tag = function (s, x0, y0, col, parent) { var w = s.length * 6.4 + 14; el("rect", { x: x0 - w / 2, y: y0 - 11, width: w, height: 17, rx: 4, fill: "#f2f3f5", stroke: col, "stroke-opacity": ".7" }, parent); text(s, { x: x0, y: y0 + 2, fill: col, "font-size": 10, "font-weight": 600, "text-anchor": "middle", "font-family": mono }, parent); };
    var mark = function (k, col, parent, square) { var c = list[k]; return square ? el("rect", { x: X(k) - 5, y: Y(c.c) - 5, width: 10, height: 10, fill: col, stroke: "#f2f3f5" }, parent) : el("circle", { cx: X(k), cy: Y(c.c), r: 6, fill: col, stroke: "#f2f3f5" }, parent); };
    el("line", { x1: X(19), x2: X(27), y1: Y(list[19].c), y2: Y(list[27].c), stroke: BLUE, "stroke-dasharray": "4 3" }, lay2);
    mark(19, BLUE, lay2); mark(27, UP, lay2, true);
    [[19, "BUY CALL", 0, BLUE], [27, "SOLD +", 1, UP]].forEach(function (t) { el("line", { x1: X(t[0]), x2: X(t[0]), y1: Y(list[t[0]].c) + 8, y2: t[2] ? 320 : 300, stroke: t[3], "stroke-opacity": ".35", "stroke-dasharray": "2 3" }, lay2); tag(t[1], X(t[0]), t[2] ? 330 : 308, t[3], lay2); });
    el("path", { d: "M" + X(22) + " " + (Y(list[22].c) + 20) + "l-7 12h14z", fill: AMBER }, lay3);
    el("line", { x1: X(22), x2: X(33), y1: Y(list[22].c), y2: Y(list[33].c), stroke: AMBER, "stroke-dasharray": "4 3" }, lay3);
    mark(33, AMBER, lay3, true);
    tag("MEEPLE", X(22), Y(list[22].c) + 48, AMBER, lay3);
  }

  /* ---------- Scroll: the hero screen rises, words light up, and the chapter dots follow along. ---------- */
  var hero = home.querySelector(".m-hero"), copy = home.querySelector(".m-hero-copy"), words = home.querySelector(".m-words"), spans = [];
  var rail = home.querySelector(".m-rail"), dots = rail ? [].slice.call(rail.querySelectorAll("button")) : [];
  var targets = dots.map(function (b) { return document.getElementById(b.getAttribute("data-go")); });
  if (words) { words.innerHTML = words.textContent.trim().split(/\s+/).map(function (w) { return "<span>" + w.replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }) + "</span>"; }).join(" "); spans = [].slice.call(words.children); }
  function go(id) {
    var t = document.getElementById(id); if (!t) return;
    window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - 90, behavior: reduce() ? "auto" : "smooth" });
  }
  home.addEventListener("click", function (e) {
    var b = e.target.closest("[data-go]"); if (b) { e.preventDefault(); go(b.getAttribute("data-go")); return; }
    // Jargon cards flip to show the plain-English meaning, and flip back on a second tap.
    var term = e.target.closest(".m-term"); if (term) { var open = term.classList.toggle("flip"); term.setAttribute("aria-expanded", String(open)); }
  });
  var ticking = false;
  function onScroll() {
    ticking = false;
    if (!shown()) { if (rail) rail.classList.remove("show"); return; }
    var vh = window.innerHeight;
    if (hero) {
      hero.style.setProperty("--hp", (reduce() ? 1 : Math.max(0, Math.min(1, window.scrollY / (hero.offsetHeight * 0.55)))).toFixed(3));
      copy.style.setProperty("--hp", (reduce() ? 0 : Math.min(1, window.scrollY / (vh * 0.9))).toFixed(3));
    }
    if (spans.length) {
      var b = words.getBoundingClientRect(), q = reduce() ? 1 : Math.max(0, Math.min(1, (vh * 0.85 - b.top) / (b.height + vh * 0.25)));
      var lit = Math.round(q * spans.length); spans.forEach(function (s, k) { s.classList.toggle("lit", k < lit); });
    }
    if (rail) {
      var on = 0; targets.forEach(function (t, k) { if (t && t.getBoundingClientRect().top < vh * 0.45) on = k; });
      dots.forEach(function (d, k) { d.classList.toggle("on", k === on); d.setAttribute("aria-current", k === on ? "true" : "false"); });
      rail.classList.toggle("show", window.scrollY > vh * 0.6 && home.getBoundingClientRect().bottom > vh * 0.5);
    }
  }
  var later = function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } };
  window.addEventListener("scroll", later, { passive: true });
  window.addEventListener("resize", later);
  // The site shows and hides Home without reloading, so update when that happens.
  if (section && "MutationObserver" in window) new MutationObserver(later).observe(section, { attributes: true, attributeFilter: ["class"] });
  onScroll();

  /* ---------- Reveals, the story steps, and the counting numbers. ---------- */
  var frameEl = home.querySelector(".m-frame"), steps = [].slice.call(home.querySelectorAll(".m-step"));
  function count(n) {
    var to = +n.getAttribute("data-to"), t = performance.now(), fmt = function (v) { return Math.round(v).toLocaleString("en-US"); };
    if (reduce() || !to) { n.textContent = fmt(to); return; }
    (function tick(now) { var k = Math.min(1, (now - t) / 1400), e = 1 - Math.pow(1 - k, 3); n.textContent = fmt(to * e); if (k < 1) requestAnimationFrame(tick); })(t);
  }
  if (!("IntersectionObserver" in window)) { home.querySelectorAll(".rv").forEach(function (n) { n.classList.add("in"); }); steps.forEach(function (s) { s.classList.add("on"); }); return; }
  var seen = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (!e.isIntersecting) return; e.target.classList.add("in"); e.target.querySelectorAll(".m-count").forEach(count); seen.unobserve(e.target); });
  }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
  home.querySelectorAll(".rv").forEach(function (n) { seen.observe(n); });
  // Wide screens: the screen stays in view and follows whichever step is in the middle.
  // Phones: every step stays readable, and the screen plays the three steps by itself while you can see it.
  var phone = matchMedia("(max-width: 800px)"), cycle = null, frameSeen = false;
  var stepper = new IntersectionObserver(function (es) {
    if (phone.matches) return;
    es.forEach(function (e) { if (!e.isIntersecting) return; steps.forEach(function (s) { s.classList.toggle("on", s === e.target); }); if (frameEl) frameEl.setAttribute("data-step", e.target.getAttribute("data-step")); });
  }, { rootMargin: "-45% 0px -45% 0px" });
  steps.forEach(function (s) { stepper.observe(s); });
  function layout() {
    clearInterval(cycle); cycle = null;
    if (phone.matches) {
      steps.forEach(function (s) { s.classList.add("on"); });
      if (frameEl && frameSeen && !reduce()) cycle = setInterval(function () { frameEl.setAttribute("data-step", String(+frameEl.getAttribute("data-step") % 3 + 1)); }, 2600);
      else if (frameEl && reduce()) frameEl.setAttribute("data-step", "3");
    } else steps.forEach(function (s, k) { s.classList.toggle("on", k === 0); });
  }
  if (frameEl) new IntersectionObserver(function (es) { frameSeen = es[0].isIntersecting; if (phone.matches) layout(); }, { threshold: 0.4 }).observe(frameEl);
  phone.addEventListener ? phone.addEventListener("change", layout) : phone.addListener(layout);
  layout();

  // The six cards follow the pointer with a soft light.
  home.querySelectorAll(".m-mind").forEach(function (card) {
    card.addEventListener("pointermove", function (ev) { var b = card.getBoundingClientRect(); card.style.setProperty("--mx", ((ev.clientX - b.left) / b.width * 100) + "%"); card.style.setProperty("--my", ((ev.clientY - b.top) / b.height * 100) + "%"); });
  });
})();
