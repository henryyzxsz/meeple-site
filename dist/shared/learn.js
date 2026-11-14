// The guided first trade. One made-up market, six small steps: see the jargon, read the chart with Meeple, choose,
// pay, watch it move, and find out why it ended the way it did. Prices come from learn-engine.js and are made up.
// Progress (which lessons are done, and a day streak) is kept in this browser only.
(function () {
  var L = window.MeepleLearn, app = document.getElementById("lesson");
  if (!L || !app) return;
  var root = document.documentElement;
  var reduce = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches || root.getAttribute("data-motion") === "reduced"; };
  var NS = "http://www.w3.org/2000/svg", MEEPLE = "M12 2a4 4 0 0 1 4 4c0 1.3-.6 2.4-1.5 3.1L21 11c1.4.4 1.6 2.3.3 3l-3.8 1.9 1.7 5.4c.2.8-.4 1.7-1.3 1.7h-3.4L12 18.5 9.5 23H6.1c-.9 0-1.5-.9-1.3-1.7l1.7-5.4L2.7 14c-1.3-.7-1.1-2.6.3-3l6.5-1.9A4 4 0 0 1 12 2z";
  var UP = "#1f8a68", DOWN = "#d0574b", YOU = "#2f62d6", BOT = "#a8620c";
  var STEPS = ["Decode", "Read", "Choose", "Watch", "Why"], NAMES = { call: "a call", put: "a put" };

  var money = function (n) { return "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var whole = function (n) { return "$" + Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 }); };
  var signed = function (n) { return (n > 0 ? "+" : n < 0 ? "−" : "") + (Math.abs(n) % 1 ? money(n) : whole(n)); };
  var tone = function (n) { return n > 0 ? "up" : n < 0 ? "down" : "flat"; };
  var plural = function (n, word) { return n + " " + word + (n === 1 ? "" : "s"); };

  // el("p", { class: "x", text: "…" }, [children]) builds one element. Text is always set as text, never as HTML.
  function el(tag, attrs, kids) {
    var n = document.createElement(tag), a = attrs || {};
    for (var k in a) { if (k === "text") n.textContent = a[k]; else if (k === "on") for (var ev in a.on) n.addEventListener(ev, a.on[ev]); else if (a[k] !== null && a[k] !== undefined && a[k] !== false) n.setAttribute(k, a[k] === true ? "" : a[k]); }
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function sv(tag, attrs, parent, text) { var n = document.createElementNS(NS, tag); for (var k in attrs) n.setAttribute(k, attrs[k]); if (text) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  var token = function (cls) { var s = sv("svg", { viewBox: "0 0 24 24", "class": cls || "lr-token", "aria-hidden": "true" }); sv("path", { d: MEEPLE }, s); return s; };
  var arrow = function () { return el("span", { "aria-hidden": "true", text: "→" }); };
  function button(label, cls, onClick, extra) { return el("button", Object.assign({ type: "button", "class": "lr-btn " + cls, "data-k": label.trim(), on: { click: onClick } }, extra || {}), [label]); }

  /* ---------- Progress, in this browser only ---------- */
  var KEY = "meeple-learn";
  function progress() { try { var p = JSON.parse(localStorage.getItem(KEY) || "{}"); return { done: Array.isArray(p.done) ? p.done : [], days: Array.isArray(p.days) ? p.days : [] }; } catch (e) { return { done: [], days: [] }; } }
  function finish(id, day) {
    var p = progress();
    if (p.done.indexOf(id) < 0) p.done.push(id);
    if (p.days.indexOf(day) < 0) p.days.push(day);
    p.days = p.days.sort(function (a, b) { return a - b; }).slice(-60);
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
    var streak = 0; for (var d = day; p.days.indexOf(d) >= 0; d--) streak++;
    return { done: p.done, streak: streak };
  }

  /* ---------- State ---------- */
  var now = L.today(), s, timer = null;
  function begin(index, seed) {
    clearInterval(timer);
    s = { lesson: L.build(index, seed), index: index, seed: seed, step: 0, decoded: false, choice: null, contracts: 1, minute: 0, sold: null, playing: false, played: false, saved: null };
    s.plan = L.meeple(s.lesson, 1);
    render(true);
  }
  var holding = function () { return s.choice === "call" || s.choice === "put"; };
  var mine = function (minute) { return L.result(s.lesson, s.choice || "wait", s.contracts, s.sold !== null ? s.sold : minute); };
  var meeples = function () { return L.meeple(s.lesson, holding() ? s.contracts : 1); };

  /* ---------- The chart ---------- */
  var plotW = 560;
  function fits() { var p = app.querySelector(".lr-plot"), w = p ? Math.round(p.clientWidth) : 0; if (w && Math.abs(w - plotW) > 6) { plotW = w; return false; } return true; }
  function chart(upto, marks, plan) {
    // Drawn at the size it's shown, so labels are never scaled down to nothing on a phone.
    var c = s.lesson.candles, W = Math.max(320, Math.min(680, plotW)), small = W < 480, PL = 10, PR = 58, T = 30, B = small ? 178 : 290, vh = small ? 20 : 30, base = B + 26 + vh, H = base + 26, n = c.length, slot = (W - PL - PR) / n;
    var x = function (i) { return PL + (i + 0.5) * slot; }, at = function (minute) { return L.LOOK - 1 + minute; }, shown = at(upto), lv = s.lesson.level;
    // The scale is centered on $100 and only grows with candles already on screen (and Meeple's plan, once shown),
    // so it gives nothing away about what comes next.
    var far = Math.abs(lv.price - L.STRIKE);
    for (var q = 0; q <= shown; q++) far = Math.max(far, Math.abs(c[q].high - L.STRIKE), Math.abs(c[q].low - L.STRIKE));
    if (plan && s.plan.choice !== "wait") far = Math.max(far, Math.abs(s.lesson.meeple.target - L.STRIKE), Math.abs(s.lesson.meeple.stop - L.STRIKE));
    var half = Math.max(0.8, far) + 0.22, lo = L.STRIKE - half, hi = L.STRIKE + half, y = function (v) { return B - (v - lo) / (hi - lo) * (B - T); };
    var svg = sv("svg", { viewBox: "0 0 " + W + " " + H, "class": "lr-svg", role: "img", "aria-label": "Practice Fund, last 30 minutes" + (upto ? " and the next " + upto + " minutes" : "") + ". Made-up prices." });
    for (var g = 0; g < 5; g++) { var p = lo + (hi - lo) * (g + 0.5) / 5; sv("line", { x1: PL, x2: W - PR, y1: y(p), y2: y(p), stroke: "#e4e8f0", "stroke-dasharray": "2 5" }, svg); sv("text", { x: W - PR + 8, y: y(p) + 4, "class": "lr-ax" }, svg, p.toFixed(2)); }
    var nowX = x(at(0)) + slot / 2;
    sv("rect", { x: PL, y: T - 6, width: nowX - PL, height: B - T + 6, fill: "#1b2030", "fill-opacity": ".035", rx: 6 }, svg);
    sv("text", { x: PL + 8, y: T - 12, "class": "lr-ax lr-ax-tag" }, svg, small ? "LAST 30 MIN" : "LAST 30 MINUTES");
    sv("line", { x1: nowX, x2: nowX, y1: T - 6, y2: B, stroke: YOU, "stroke-opacity": ".55", "stroke-dasharray": "3 4" }, svg);
    sv("text", { x: nowX + 6, y: T - 12, "class": "lr-ax lr-ax-now" }, svg, upto ? (small ? "YOUR CALL" : "YOU DECIDED HERE") : "NOW");
    if (upto < L.MINUTES) { var fx = x(at(upto)) + slot / 2 + 2; sv("rect", { x: fx, y: T - 6, width: W - PR - fx, height: B - T + 6, fill: YOU, "fill-opacity": ".05", rx: 6 }, svg); if (W - PR - fx > 130) sv("text", { x: W - PR - 8, y: T + 12, "text-anchor": "end", "class": "lr-ax lr-ax-tag" }, svg, upto ? "STILL TO COME" : "NEXT 15 MINUTES"); }
    sv("line", { x1: PL, x2: W - PR, y1: y(lv.price), y2: y(lv.price), stroke: "#985708", "stroke-opacity": ".6", "stroke-dasharray": "6 4" }, svg);
    // Meeple's plan, once it has been revealed.
    var lines = plan && s.plan.choice !== "wait" ? [[small ? "Target" : "Meeple's target", s.lesson.meeple.target], [small ? "Exit" : "Meeple's exit", s.lesson.meeple.stop]] : [];
    lines.forEach(function (r) { sv("line", { x1: nowX, x2: W - PR, y1: y(r[1]), y2: y(r[1]), stroke: BOT, "stroke-opacity": ".7", "stroke-dasharray": "2 4" }, svg); });
    var cw = Math.max(2.6, slot * 0.62), vmax = Math.max.apply(null, c.map(function (k) { return k.volume; }));
    for (var i = 0; i <= shown; i++) {
      var k = c[i], col = k.close >= k.open ? UP : DOWN, grp = sv("g", { "class": i === shown && upto ? "lr-candle lr-new" : "lr-candle" }, svg);
      sv("rect", { x: x(i) - cw / 2, y: base - k.volume / vmax * vh, width: cw, height: k.volume / vmax * vh, fill: "#1b2030", "fill-opacity": ".1", rx: 1 }, grp);
      sv("line", { x1: x(i), x2: x(i), y1: y(k.high), y2: y(k.low), stroke: col, "stroke-width": 1.2 }, grp);
      sv("rect", { x: x(i) - cw / 2, y: Math.min(y(k.open), y(k.close)), width: cw, height: Math.max(1.6, Math.abs(y(k.open) - y(k.close))), fill: col, rx: 1.2 }, grp);
    }
    // Labels go on last, each with a white halo, so candles passing behind them never hide the words.
    lines.forEach(function (r) { sv("text", { x: W - PR - 6, y: y(r[1]) - 5, "text-anchor": "end", "class": "lr-ax lr-ax-halo", fill: BOT }, svg, r[0] + " " + r[1].toFixed(2)); });
    [[x(0), "start", small ? "30 min" : "30 min ago"], [nowX, "middle", upto ? (small ? "you" : "you decided") : "now"], [W - PR, "end", "+15 min"]].forEach(function (a) { sv("text", { x: a[0], y: B + 15, "text-anchor": a[1], "class": "lr-ax" }, svg, a[2]); });
    sv("text", { x: PL + 8, y: base + 18, "class": "lr-ax" }, svg, "Trading volume");
    // The level's label sits on the side of the line the earlier candles weren't on, and is drawn last with a white halo.
    var early = 0; for (var e = 0; e < 20; e++) early += c[e].close / 20;
    sv("text", { x: PL + 8, y: y(lv.price) + (early > lv.price ? 15 : -7), "class": "lr-ax lr-ax-halo", fill: "#985708" }, svg, (small ? lv.short : lv.label) + " " + lv.price.toFixed(2));
    if (marks) {
      var dot = function (minute, who, side, label) {
        var cx = x(at(minute)), price = L.priceAt(s.lesson, minute), g2 = sv("g", { "class": "lr-mark" }, svg);
        if (who === "you") sv("path", { d: side === "in" ? "M" + cx + " " + (y(price) + 9) + "l-6 10h12z" : "M" + cx + " " + (y(price) - 9) + "l-6 -10h12z", fill: side === "in" ? YOU : "#1b2030", stroke: "#fff" }, g2);
        else sv("rect", { x: cx - 5, y: y(price) - 5, width: 10, height: 10, transform: "rotate(45 " + cx + " " + y(price) + ")", fill: BOT, stroke: "#fff" }, g2);
        sv("title", {}, g2, label);
      };
      if (holding()) { dot(0, "you", "in", "You bought here"); if (s.sold !== null && s.sold <= upto) dot(s.sold, "you", "out", "You sold here"); }
      if (s.plan.choice !== "wait") { dot(0, "meeple", "in", "Meeple bought here"); if (s.plan.minute <= upto) dot(s.plan.minute, "meeple", "out", "Meeple sold here"); }
    }
    return svg;
  }

  /* ---------- Small pieces ---------- */
  function viewsList(reveal) {
    var icon = { up: "▲", down: "▼", flat: "●" }, word = { up: "leans up", down: "leans down", flat: "no lean" }, l = s.lesson;
    var lean = l.up > l.down ? l.up + " of 6 lean up" : l.down > l.up ? l.down + " of 6 lean down" : "No clear lean";
    return el("div", { "class": "lr-views" + (reveal ? " lr-stagger" : "") }, [
      el("div", { "class": "lr-views-head" }, [el("h3", { text: "What Meeple sees" }), el("span", { "class": "lr-lean lr-lean-" + (l.up > l.down && l.up >= 3 ? "up" : l.down > l.up && l.down >= 3 ? "down" : "flat"), text: lean })]),
      el("div", { "class": "lr-meter", "aria-hidden": "true" }, l.views.map(function (v) { return el("i", { "class": "lr-m-" + v.lean }); })),
      el("ul", {}, l.views.map(function (v, i) { return el("li", { "class": "lr-view lr-v-" + v.lean, style: "--i:" + i }, [el("span", { "class": "lr-view-icon", "aria-hidden": "true", text: icon[v.lean] }), el("div", {}, [el("b", {}, [v.name + " ", el("small", { text: v.job }), el("span", { "class": "cx-vh", text: " " + word[v.lean] })]), el("p", { text: v.text })])]); }))
    ]);
  }
  function meepleCard() {
    var p = s.lesson.meeple, wait = p.action === "wait";
    return el("div", { "class": "lr-meeple" }, [
      el("div", { "class": "lr-meeple-head" }, [token(), el("b", { text: wait ? "Meeple's call: wait" : "Meeple's call: buy " + NAMES[p.action] })]),
      el("p", { text: p.why }),
      wait ? null : el("dl", {}, [el("div", {}, [el("dt", { text: "Take profit at" }), el("dd", { text: money(p.target) })]), el("div", {}, [el("dt", { text: "Get out at" }), el("dd", { text: money(p.stop) })])]),
      wait ? null : el("p", { "class": "lr-wrong" }, [el("b", { text: "What would prove it wrong: " }), p.wrong + "."])
    ]);
  }
  function say(text) { var box = app.querySelector(".lr-say p"); if (box && box.textContent !== text) { box.textContent = text; var wrap = box.parentNode; wrap.classList.remove("lr-pop"); void wrap.offsetWidth; wrap.classList.add("lr-pop"); } }
  function commentary(minute) {
    var l = s.lesson, plan = s.plan, line = "";
    if (plan.choice !== "wait" && minute >= plan.minute) {
      line = plan.reason === "target" ? "Target reached at " + money(L.priceAt(l, plan.minute)) + ". I'm selling for " + signed(plan.pnl) + " a contract." : plan.reason === "stop" ? "Price hit my exit at " + money(L.priceAt(l, plan.minute)) + ". I'm out: " + signed(plan.pnl) + " a contract, small and planned." : "Time's up. I'm closing at " + signed(plan.pnl) + " a contract.";
      if (minute >= plan.minute + 3 && l.after) line = l.after;
    } else l.story.forEach(function (t) { if (t.minute <= minute) line = t.text; });
    return line || (plan.choice === "wait" ? "I'm watching from the sidelines." : "I'm in. Now I follow the plan.");
  }

  /* ---------- Steps ---------- */
  // Heading first, then the chart with Meeple beside or under it, then your controls.
  function two(cls, top, left, right) { return el("div", { "class": "lr-step lr-two " + cls }, [el("div", { "class": "lr-top" }, top), el("div", { "class": "lr-left" }, left), el("div", { "class": "lr-right" }, right)]); }
  function chartBox(price, plot, extra) { return el("div", { "class": "lr-chart" }, [el("div", { "class": "lr-chart-head" }, [el("b", { text: "Practice Fund" }), el("span", { text: "Made-up prices · 1-minute candles" }), el("strong", { "class": "lr-price", text: money(price) })]), el("div", { "class": "lr-plot" }, [plot]), extra || null]); }
  function decode() {
    var chips = [["PRAC 100C", "A call on the Practice Fund at $100.", "You gain if the fund rises above $100."], ["1.50 × 1", "It costs $1.50 a share, and one contract covers 100 shares.", "So it costs $150. That's the most you can lose."], ["0DTE", "It ends today.", "If the price hasn't moved your way by then, it fades toward zero."], ["Δ .60  Θ −.18", "How fast it moves with the price, and what time costs.", "You'll watch both happen in a minute."]];
    return el("div", { "class": "lr-step lr-decode" + (s.decoded ? " lr-decoded" : "") }, [
      el("h2", { tabindex: "-1", text: s.decoded ? "Same thing, in plain English." : "First, the scary part." }),
      el("p", { "class": "lr-sub", text: s.decoded ? "That's the whole contract. Four short ideas, and you'll use every one in the next two minutes." : "This is how an option usually shows up on a trading screen. It looks like a code, and it scares most people off." }),
      el("div", { "class": "lr-ticket", "aria-label": s.decoded ? "The option, explained" : "An option written the way trading screens show it" }, chips.map(function (c, i) { return el("div", { "class": "lr-chip", style: "--i:" + i }, [el("code", { text: c[0] }), s.decoded ? el("p", {}, [el("b", { text: c[1] + " " }), c[2]]) : null]); })),
      el("div", { "class": "lr-actions" }, [s.decoded ? button("Show me the market ", "lr-primary", function () { go(1); }) : button("Make it make sense", "lr-primary lr-glow", function () { s.decoded = true; render(true); })])
    ]);
  }
  function read() {
    var pick = function (c) { return function () { s.choice = c; render(false); }; };
    var choice = function (c, icon, title, sub) { return el("button", { type: "button", role: "radio", "aria-checked": String(s.choice === c), "class": "lr-choice lr-choice-" + c, "data-k": "choice-" + c, on: { click: pick(c) } }, [el("b", { "aria-hidden": "true", text: icon }), el("span", {}, [el("strong", { text: title }), el("small", { text: sub })])]); };
    return two("lr-read",
      [el("h2", { tabindex: "-1", text: "Read the market with Meeple." }), el("p", { "class": "lr-sub", text: "Each candle is one minute of trading. Green closed higher, red closed lower. Meeple checks six things before every trade." })],
      [chartBox(L.STRIKE, chart(0, false, false)), viewsList(!s.choice)],
      [el("div", { "class": "lr-ask" }, [el("h3", { id: "lr-ask", text: "What happens in the next 15 minutes?" }), el("div", { "class": "lr-choices", role: "radiogroup", "aria-labelledby": "lr-ask" }, [choice("call", "▲", "It goes up", "Buy a call"), choice("put", "▼", "It goes down", "Buy a put"), choice("wait", "●", "Not sure", "Wait and watch")]), el("p", { "class": "lr-hint", text: s.choice ? "Meeple has made its call too. You'll see it next." : "There's no wrong answer here. It's practice money." })]),
        el("div", { "class": "lr-actions" }, [button("Back", "lr-ghost", function () { go(0); }), button("Lock it in ", "lr-primary", function () { go(2); }, { disabled: !s.choice })])]);
  }
  function size() {
    var hold = holding(), cost = L.PREMIUM * L.SHARES * s.contracts, set = function (n) { return function () { s.contracts = Math.max(1, Math.min(3, n)); render(false); }; };
    return two("lr-size",
      [el("h2", { tabindex: "-1", text: hold ? "You chose " + NAMES[s.choice] + ". Now pay for it." : "You chose to wait." }),
        hold ? el("p", { "class": "lr-sub" }, [s.choice === "call" ? "A call gains when the price rises above " : "A put gains when the price falls below ", el("b", { text: money(L.STRIKE) }), ". Its price is ", el("b", { text: money(L.PREMIUM) }), " a share, and one contract covers 100 shares."]) : el("p", { "class": "lr-sub", text: "Nothing spent. You keep all " + whole(L.CASH) + " of practice cash and watch what happens. Waiting is a real choice, and often the right one." })],
      [chartBox(L.STRIKE, chart(0, false, true)), meepleCard()],
      [hold ? el("div", { "class": "lr-pay" }, [
          el("div", { "class": "lr-math", "aria-hidden": "true" }, [el("span", { text: money(L.PREMIUM) }), el("i", { text: "×" }), el("span", { text: "100" }), el("i", { text: "×" }), el("span", { text: String(s.contracts) }), el("i", { text: "=" }), el("b", { text: whole(cost) })]),
          el("div", { "class": "lr-qty" }, [el("span", { id: "lr-qty", text: "Contracts" }), el("div", { role: "group", "aria-labelledby": "lr-qty" }, [el("button", { type: "button", "aria-label": "One fewer contract", "data-k": "fewer", disabled: s.contracts <= 1, on: { click: set(s.contracts - 1) } }, ["−"]), el("output", { "aria-live": "polite", text: String(s.contracts) }), el("button", { type: "button", "aria-label": "One more contract", "data-k": "more", disabled: s.contracts >= 3, on: { click: set(s.contracts + 1) } }, ["+"])])]),
          el("dl", { "class": "lr-rows" }, [el("div", {}, [el("dt", { text: "You pay" }), el("dd", { text: whole(cost) })]), el("div", { "class": "lr-row-key" }, [el("dt", { text: "Most you can lose" }), el("dd", { text: whole(cost) })]), el("div", {}, [el("dt", { text: "Practice cash left" }), el("dd", { text: whole(L.CASH - cost) })])])
        ]) : el("div", { "class": "lr-pay lr-pay-wait" }, [el("dl", { "class": "lr-rows" }, [el("div", {}, [el("dt", { text: "You pay" }), el("dd", { text: "$0" })]), el("div", { "class": "lr-row-key" }, [el("dt", { text: "Most you can lose" }), el("dd", { text: "$0" })]), el("div", {}, [el("dt", { text: "Practice cash left" }), el("dd", { text: whole(L.CASH) })])])]),
        el("p", { "class": "lr-hint", text: "The dotted lines on the chart are Meeple's plan: where it takes its profit, and where it gets out if it's wrong." + (s.lesson.meeple.action === "wait" ? " This time it has no plan, because it isn't trading." : "") }),
        el("div", { "class": "lr-actions" }, [button("Back", "lr-ghost", function () { go(1); }), button(hold ? "Buy and watch " : "Watch the 15 minutes ", "lr-primary", function () { go(3); })])]);
  }
  function readouts() {
    var price = L.priceAt(s.lesson, s.minute), r = mine(s.minute), hold = holding(), live = hold ? L.result(s.lesson, s.choice, s.contracts, s.minute) : null, plan = meeples();
    var bot = plan.choice === "wait" ? "Waiting" : s.minute >= plan.minute ? "Sold: " + signed(plan.pnl) : "Holding " + NAMES[plan.choice];
    var cell = function (cls, label, value, note) { return el("div", { "class": cls }, [el("dt", { text: label }), el("dd", {}, [el("b", { text: value }), el("small", { text: note })])]); };
    return el("dl", { "class": "lr-readouts" }, [
      cell("", "Fund price", money(price), "Minute " + s.minute + " of " + L.MINUTES),
      cell("", hold ? "One option is worth" : "You", hold ? money(s.sold !== null ? r.worth : live.worth) : "Watching", hold ? (s.sold !== null ? "Sold at minute " + s.sold : "You paid " + money(L.PREMIUM)) : "Nothing at risk"),
      cell("lr-pl lr-" + tone(r.pnl), hold ? "Your profit or loss" : "Your result", hold ? signed(r.pnl) : "$0", hold ? (r.pct > 0 ? "+" : "") + r.pct.toFixed(0) + "% of what you paid" : "Practice cash untouched"),
      cell("lr-bot", "Meeple", bot, plan.choice === "wait" ? "No trade this time" : "Target " + money(s.lesson.meeple.target) + " · exit " + money(s.lesson.meeple.stop))
    ]);
  }
  function watch() {
    var hold = holding(), over = s.played && !s.playing;
    var main = over ? button("See why ", "lr-primary lr-glow", function () { go(4); }) : s.playing ? (hold && s.sold === null ? button("Sell now", "lr-sell", sell) : el("span", { "class": "lr-running", text: s.sold !== null ? "Sold. Watching the rest…" : "Watching…" })) : button("Play the 15 minutes", "lr-primary lr-glow lr-play", play);
    return two("lr-watch",
      [el("h2", { tabindex: "-1", text: over ? "That's the 15 minutes." : hold ? "Now watch it move." : "Watch what you skipped." }),
        el("p", { "class": "lr-sub", text: hold ? "Two things change what your option is worth: where the price goes, and time passing. You can sell at any moment." : "See what would have happened. Sometimes not trading is the winning move." })],
      [chartBox(L.priceAt(s.lesson, s.minute), chart(s.minute, true, true)),
        el("div", { "class": "lr-say", role: "status", "aria-live": "polite" }, [token(), el("p", { text: s.played || s.playing ? commentary(s.minute) : "Press play when you're ready. I'll talk you through it." })])],
      [el("div", { "class": "lr-live" }, [readouts()]),
        el("div", { "class": "lr-actions" }, [!s.playing && !s.played ? button("Back", "lr-ghost", function () { go(2); }) : null, main])]);
  }
  function play() {
    if (s.playing) return;
    s.playing = true; s.played = true; s.minute = 0; render(false);
    // The Play button sits under the chart on a phone, so bring the chart back into view before the candles start.
    if (window.innerWidth <= 960) settle(true);
    timer = setInterval(advance, 650);
  }
  function advance() {
    if (s.minute >= L.MINUTES) { clearInterval(timer); s.playing = false; render(false); return; }
    s.minute++;
    var plot = app.querySelector(".lr-plot"), live = app.querySelector(".lr-live"), price = app.querySelector(".lr-price");
    if (plot) plot.replaceChildren(chart(s.minute, true, true));
    if (live) live.replaceChildren(readouts());
    if (price) price.textContent = money(L.priceAt(s.lesson, s.minute));
    say(commentary(s.minute));
    if (s.minute >= L.MINUTES) { clearInterval(timer); s.playing = false; render(false); }
  }
  function sell() {
    if (s.sold !== null || !s.playing) return;
    s.sold = s.minute;
    // The rest plays faster, so you still see what you avoided or missed.
    clearInterval(timer); render(false);
    timer = setInterval(advance, 260);
  }
  function why() {
    var hold = holding(), r = mine(L.MINUTES), plan = meeples(), l = s.lesson, same = !hold && plan.choice === "wait";
    var verdict = same ? "Same call as Meeple." : r.pnl > plan.pnl ? "You beat Meeple." : r.pnl === plan.pnl ? "A tie with Meeple." : "Meeple did better this time.";
    var bar = function (label, v, max) { return el("div", { "class": "lr-part lr-" + tone(v) }, [el("span", { text: label }), el("i", { style: "--w:" + Math.max(4, Math.round(Math.abs(v) / max * 100)) + "%" }), el("b", { text: signed(v) })]); };
    var max = Math.max(Math.abs(r.fromMove), Math.abs(r.fromTime), 1);
    var ifs = [["call", "Bought a call"], ["put", "Bought a put"], ["wait", "Waited"]].map(function (o) { var x = L.result(l, o[0], hold ? s.contracts : 1, L.MINUTES); return el("li", { "class": "lr-if lr-" + tone(x.pnl) + (o[0] === (s.choice || "wait") ? " lr-if-you" : "") }, [el("span", { text: o[1] + (o[0] === "wait" ? "" : ", held to the end") }), el("b", { text: o[0] === "wait" ? "$0" : signed(x.pnl) }), o[0] === (s.choice || "wait") ? el("em", { text: s.sold !== null && s.sold < L.MINUTES ? "Your pick (you sold early)" : "Your pick" }) : null]); });
    return two("lr-why",
      [el("p", { "class": "lr-verdict lr-verdict-" + (same || r.pnl >= plan.pnl ? "good" : "learn") }, [token("lr-token lr-bounce"), verdict]),
        el("h2", { tabindex: "-1", "class": "lr-result lr-" + tone(r.pnl) }, [hold ? signed(r.pnl) : "$0", el("small", { text: hold ? (r.pct > 0 ? "+" : "") + r.pct.toFixed(0) + "% on " + whole(r.cost) + (s.sold !== null && s.sold < L.MINUTES ? ", sold at minute " + s.sold : ", held to the end") : "You waited and kept your cash" })])],
      [chartBox(L.priceAt(l, L.MINUTES), chart(L.MINUTES, true, true), el("p", { "class": "lr-key" }, [el("i", { "class": "lr-k-you" }), "You", el("i", { "class": "lr-k-bot" }), "Meeple"])),
        el("div", { "class": "lr-ifs" }, [el("h3", { text: "What each choice would have done" }), el("ul", {}, ifs), el("p", { "class": "lr-hint", text: plan.choice === "wait" ? "Meeple waited and kept its cash." : "Meeple followed its plan and " + (plan.pnl >= 0 ? "made " + signed(plan.pnl) : "lost " + signed(plan.pnl).slice(1) + ", small and planned,") + " with " + plural(hold ? s.contracts : 1, "contract") + "." })])],
      [hold ? el("div", { "class": "lr-parts" }, [el("h3", { text: "Why your option changed" }), bar(r.fromMove >= 0 ? "The price moved your way" : "The price moved against you", r.fromMove, max), bar("Time passing", r.fromTime, max), el("p", { "class": "lr-hint", text: "Every option changes for these two reasons. Time always costs a little, so the price has to move your way by more than that." })]) : null,
        el("div", { "class": "lr-lesson" }, [el("p", { "class": "x-eyebrow", text: "Today's lesson" }), el("h3", { text: l.lesson.title }), el("p", { text: l.lesson.text })]),
        el("div", { "class": "lr-actions" }, [button("Finish ", "lr-primary", function () { go(5); })])]);
  }
  function done() {
    var r = mine(L.MINUTES), dots = [];
    for (var i = 0; i < L.COUNT; i++) dots.push(el("i", { "class": s.saved.done.indexOf(L.build(i, 1).id) >= 0 ? "on" : "" }));
    var learned = ["A call gains when the price rises. A put gains when it falls.", "An option's price × 100 is what you pay, and the most a buyer can lose.", "Time always costs a little, so waiting is sometimes the best trade.", s.lesson.lesson.title];
    var next = function () { begin((s.index + 1) % L.COUNT, s.seed + 31); };
    return el("div", { "class": "lr-step lr-done" }, [
      el("div", { "class": "lr-burst", "aria-hidden": "true" }, [0, 1, 2, 3, 4, 5, 6].map(function (i) { var t = token("lr-fly"); t.setAttribute("style", "--i:" + i); return t; })),
      el("p", { "class": "x-eyebrow", text: "Lesson " + (s.index + 1) + " of " + L.COUNT + " complete" }),
      el("h2", { tabindex: "-1", text: holding() ? "You just traded an option." : "You just made a trading decision." }),
      el("p", { "class": "lr-sub", text: "It took about two minutes, and you now know more than most people who think options are too complicated." }),
      el("ul", { "class": "lr-learned" }, learned.map(function (t, i) { return el("li", { style: "--i:" + i }, [el("span", { "aria-hidden": "true", text: "✓" }), t]); })),
      el("div", { "class": "lr-progress" }, [el("div", {}, [el("b", { text: s.saved.done.length + " of " + L.COUNT }), el("span", { text: "lessons finished" }), el("div", { "class": "lr-pdots", "aria-hidden": "true" }, dots)]), el("div", {}, [el("b", { text: plural(s.saved.streak, "day") }), el("span", { text: s.saved.streak > 1 ? "in a row. Keep it going." : "streak started. Come back tomorrow." })])]),
      el("div", { "class": "lr-cta" }, [
        el("div", {}, [el("h3", { text: "Ready for the real thing?" }), el("p", { text: "Trade a recorded hour of the real market with $10,000 of practice money, then see how Meeple played the same minutes. Sign in there to save your results." }), el("a", { "class": "lr-btn lr-primary lr-glow", href: "/challenge" }, ["Play a real market hour ", arrow()])]),
        el("div", {}, [el("h3", { text: "Want another go?" }), el("p", { text: "A new lesson lands here every day, and each market teaches a different idea. Or try the next one now." }), button("Try another market ", "lr-ghost", next)])
      ]),
      el("p", { "class": "lr-hint", text: r.pnl < 0 ? "You lost practice money on this one. That's exactly what practice is for." : "Practice results don't predict real ones. That's why this stays practice." })
    ]);
  }

  /* ---------- Frame ---------- */
  function go(step) {
    clearInterval(timer); s.playing = false;
    if (step === 3 && s.step !== 3) { s.minute = 0; s.sold = null; s.played = false; }
    if (step === 5 && !s.saved) s.saved = finish(s.lesson.id, now.day);
    s.step = step; render(true);
  }
  function render(moved) {
    var l = s.lesson, body = [decode, read, size, watch, why, done][s.step]();
    body.querySelectorAll(".lr-btn").forEach(function (b) { if (!b.querySelector("span") && /\s$/.test(b.textContent)) b.appendChild(arrow()); });
    var today = s.index === now.index && s.seed === now.seed;
    var card = el("section", { "class": "lr-card" + (moved ? " lr-enter" : ""), "aria-label": "Guided lesson" }, [
      el("div", { "class": "lr-bar" }, [
        el("p", { "class": "lr-tag" }, [el("b", { text: (today ? "Today's lesson" : "Lesson") + " · " + (s.index + 1) + " of " + L.COUNT }), s.step > 2 ? el("span", { text: l.title }) : el("span", { text: "A new one every day" })]),
        el("ol", { "class": "lr-dots", "aria-label": "Step " + Math.min(s.step + 1, 5) + " of 5" }, STEPS.map(function (name, i) { return el("li", { "class": i < s.step ? "done" : i === s.step ? "now" : "", "aria-current": i === s.step ? "step" : null }, [el("i", { "aria-hidden": "true", text: i < s.step ? "✓" : String(i + 1) }), el("span", { text: name })]); })),
        el("p", { "class": "lr-cash" }, ["Practice cash ", el("b", { text: whole(L.CASH) })])
      ]),
      body
    ]);
    var active = document.activeElement, had = app.contains(active), key = had && active.getAttribute("data-k");
    app.replaceChildren(card);
    if (!fits()) { var plot = card.querySelector(".lr-plot"); if (plot) plot.replaceChildren(chart(s.step === 3 ? s.minute : s.step === 4 ? L.MINUTES : 0, s.step >= 3, s.step >= 2)); }
    var again = key && card.querySelector('[data-k="' + key + '"]:not([disabled])'), h = card.querySelector("h2[tabindex]");
    if (again) again.focus({ preventScroll: true }); else if (had && h) h.focus({ preventScroll: true });
    // The first draw never moves the page. After that, a new step scrolls into place.
    if (moved && booted) settle(false);
    booted = true;
  }
  var booted = false;
  function settle(always) {
    var narrow = window.innerWidth <= 960, target = app.querySelector(narrow ? ".lr-step" : ".lr-card");
    if (target) {
      var top = target.getBoundingClientRect().top - (narrow ? 8 : 0);
      if (always || top < 0 || top > window.innerHeight * 0.6) window.scrollTo({ top: top + window.scrollY - 96, behavior: reduce() ? "auto" : "smooth" });
    }
  }
  var resizing = 0;
  window.addEventListener("resize", function () { clearTimeout(resizing); resizing = setTimeout(function () { if (!fits() && !s.playing) render(false); }, 150); });
  root.classList.add("lr-js");
  begin(now.index, now.seed);
})();
