// The guided lesson's practice markets. Every price here is made up for teaching: six short stories about a pretend
// fund near $100, each built to show one idea about options. The lesson changes every day, and the small wiggles in
// each story change every six days, so a returning visitor never sees quite the same chart twice.
// Nothing here reads market data, and nothing here is a forecast.
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api; else root.MeepleLearn = api;
})(typeof self !== "undefined" ? self : this, function () {
  var STRIKE = 100, PREMIUM = 1.5, SHARES = 100, CASH = 1000, MINUTES = 15, LOOK = 30;
  // Simplified pricing, so the two things that move an option are easy to see:
  // it gains 60 cents for each dollar the fund moves its way, and loses 18 cents to time over the 15 minutes.
  var PER_DOLLAR = 0.6, TIME_COST = 0.18, FLOOR = 0.05;
  var cents = function (n) { return Math.round(n * 100) / 100; };
  function rng(seed) { seed = seed % 2147483647; if (seed <= 0) seed += 2147483646; return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

  // Each story is a few points to pass through (minute, dollars from $100). Minute 0 is the moment you decide.
  var LESSONS = [
    { id: "breakout", title: "The clean breakout", kicker: "Price pushes through a ceiling",
      past: [[-30, -0.55], [-22, -0.25], [-16, -0.6], [-8, -0.3], [-3, -0.18], [0, 0]], next: [[0, 0], [3, 0.28], [6, 0.2], [10, 0.7], [15, 1.25]],
      level: { at: -0.2, label: "This morning's high", short: "Morning high" }, loud: [-3, 0], wiggle: 0.05,
      views: [["Atlas", "Trend", "up", "Higher lows all morning. The trend points up."], ["Echo", "Momentum", "up", "The last few minutes are speeding up, not slowing down."], ["Shield", "Risk", "up", "A clear exit sits just under the old ceiling, so being wrong is cheap."], ["Nova", "Volume", "up", "More trading than usual as price broke through. Real buyers showed up."], ["Orbit", "Other markets", "up", "The other big funds are rising too."], ["Sage", "Big picture", "flat", "Nothing big in the news. No help, no harm."]],
      meeple: { action: "call", target: 1.0, stop: -0.35, why: "Price closed above this morning's high with buyers behind it, and five of my six views agree.", wrong: "price falling back under the old ceiling" },
      story: [[1, "Holding above the old ceiling. That's what a real breakout looks like."], [5, "A small pause. Normal. The floor under it is still holding."], [9, "Buyers are back. This is the push I was waiting for."]], after: "I'm out. I take profits at my target instead of hoping for more.",
      lesson: { title: "A call gains when the price rises.", text: "You paid for the right to benefit if the fund went up, and it did. The most you could lose was what you paid. The gain had no such limit." } },
    { id: "slide", title: "The slow slide", kicker: "Price keeps slipping lower",
      past: [[-30, 1.1], [-21, 0.7], [-13, 0.78], [-6, 0.3], [0, 0]], next: [[0, 0], [4, -0.32], [7, -0.22], [11, -0.75], [15, -1.2]],
      level: { at: 0.45, label: "Today's average price", short: "Average" }, loud: [-2, 0], wiggle: 0.05,
      views: [["Atlas", "Trend", "down", "Lower highs for half an hour. The trend points down."], ["Echo", "Momentum", "down", "Each bounce is weaker than the last."], ["Shield", "Risk", "down", "A clear exit sits just above the last bounce."], ["Nova", "Volume", "flat", "Trading is about normal. No rush either way."], ["Orbit", "Other markets", "down", "The other big funds are slipping too."], ["Sage", "Big picture", "down", "Price is below today's average, so sellers are in charge."]],
      meeple: { action: "put", target: -1.0, stop: 0.4, why: "Price is below today's average and every bounce is failing. Five of my six views lean down.", wrong: "price climbing back above the last bounce" },
      story: [[2, "Still sliding. Sellers haven't let up."], [6, "A small bounce. I'm watching whether it fails like the others."], [10, "It failed. Lower again."]], after: "Done. I don't chase the last few cents.",
      lesson: { title: "A put gains when the price falls.", text: "You don't need prices to rise to do well. A put is the mirror image of a call: it gains as the fund drops, and the most you can lose is still what you paid." } },
    { id: "fakeout", title: "The fake-out", kicker: "A breakout that doesn't hold",
      past: [[-30, -0.5], [-21, -0.2], [-13, -0.55], [-5, -0.22], [0, 0]], next: [[0, 0], [2, 0.3], [4, 0.1], [6, -0.38], [10, -0.8], [15, -1.0]],
      level: { at: -0.15, label: "This morning's high", short: "Morning high" }, loud: [], wiggle: 0.04,
      views: [["Atlas", "Trend", "up", "Higher lows this morning. The trend points up."], ["Echo", "Momentum", "up", "Price just pushed through the ceiling."], ["Shield", "Risk", "up", "A clear exit sits just under the old ceiling."], ["Nova", "Volume", "flat", "Trading is quiet. Few buyers came along for the push."], ["Orbit", "Other markets", "flat", "The other big funds aren't moving."], ["Sage", "Big picture", "up", "Price is above today's average."]],
      meeple: { action: "call", target: 1.0, stop: -0.3, why: "Price broke above this morning's high and four of my six views lean up. Volume is quiet, so I keep my exit close.", wrong: "price falling back under the old ceiling" },
      story: [[2, "Above the ceiling, but nobody is rushing in. I'm watching closely."], [5, "It's slipping back. If it falls to my exit, my idea is wrong."]], after: "Still falling. Glad the exit was decided before I bought.",
      lesson: { title: "Decide your exit before you buy.", text: "Good-looking setups fail all the time. Meeple was wrong here, but it had picked its way out before it bought, so the mistake stayed small. Holding and hoping would have cost much more." } },
    { id: "quiet", title: "The quiet lunch", kicker: "Price goes nowhere",
      past: [[-30, 0.1], [-24, -0.2], [-18, 0.15], [-12, -0.15], [-6, 0.1], [0, 0]], next: [[0, 0], [4, 0.15], [8, -0.12], [12, 0.1], [15, 0.02]],
      level: { at: 0, label: "Today's average price", short: "Average" }, loud: [], wiggle: 0.035,
      views: [["Atlas", "Trend", "flat", "Up a little, down a little. No trend at all."], ["Echo", "Momentum", "flat", "No push in either direction."], ["Shield", "Risk", "flat", "No clear place to exit, so no clear trade."], ["Nova", "Volume", "flat", "Very little trading. Most people are at lunch."], ["Orbit", "Other markets", "up", "One other fund is drifting up slightly."], ["Sage", "Big picture", "flat", "Price is sitting right on today's average."]],
      meeple: { action: "wait", target: 0, stop: 0, why: "Only one of my six views leans either way. With nothing to go on, the best trade is no trade.", wrong: "" },
      story: [[3, "A small move up. Not enough to mean anything."], [8, "And back down. This is what going nowhere looks like."], [12, "Options bought here are slowly losing value just from time passing."], [15, "Right back where it started."]], after: "",
      lesson: { title: "Time costs money. Waiting is a choice.", text: "An option loses a little value every minute, even if the price doesn't move. Here both the call and the put lost money while the fund went nowhere. Sitting out was the best trade." } },
    { id: "dip", title: "The dip that held", kicker: "A scare, then a climb",
      past: [[-30, -0.2], [-24, 0.1], [-15, -0.5], [-8, -0.42], [-3, -0.15], [0, 0]], next: [[0, 0], [3, -0.3], [6, -0.15], [10, 0.5], [15, 1.1]],
      level: { at: -0.5, label: "Where buyers stepped in", short: "The floor" }, loud: [-15, -14], wiggle: 0.04,
      views: [["Atlas", "Trend", "up", "Price bounced off a floor and is climbing."], ["Echo", "Momentum", "up", "The bounce is getting stronger."], ["Shield", "Risk", "up", "The exit sits under the floor, with room for a normal dip."], ["Nova", "Volume", "up", "Heavy buying showed up at the floor earlier."], ["Orbit", "Other markets", "flat", "The other big funds are mixed."], ["Sage", "Big picture", "up", "Price is back above today's average."]],
      meeple: { action: "call", target: 0.9, stop: -0.55, why: "Buyers defended the floor earlier and price is climbing again. Five of my six views lean up.", wrong: "price falling under the floor where buyers stepped in" },
      story: [[3, "A dip. It's uncomfortable, but it's still above the floor. My idea isn't wrong yet."], [6, "The floor held. Buyers are still there."], [10, "There's the climb."]], after: "Out with the gain. The dip never touched my exit.",
      lesson: { title: "Give a good idea room to work.", text: "The price dipped right after the buy, and selling in that moment locked in a loss. Meeple's exit sat below the floor, so the dip never touched it. A dip only matters if it breaks your plan." } },
    { id: "drop", title: "The heavy drop", kicker: "Price breaks its floor",
      past: [[-30, 0.42], [-21, 0.55], [-11, 0.38], [-4, 0.32], [0, 0]], next: [[0, 0], [3, -0.5], [6, -0.4], [10, -1.0], [15, -1.5]],
      level: { at: 0.25, label: "This morning's low", short: "Morning low" }, loud: [-3, 0], wiggle: 0.05,
      views: [["Atlas", "Trend", "down", "Price just fell through this morning's low."], ["Echo", "Momentum", "down", "The fall is picking up speed."], ["Shield", "Risk", "down", "A clear exit sits just above the broken floor."], ["Nova", "Volume", "down", "Much more trading than usual on the way down. Sellers mean it."], ["Orbit", "Other markets", "down", "The other big funds are dropping too."], ["Sage", "Big picture", "down", "Price is well below today's average."]],
      meeple: { action: "put", target: -1.2, stop: 0.35, why: "Price broke this morning's low on heavy selling, and all six of my views lean down.", wrong: "price climbing back above the broken floor" },
      story: [[2, "Heavy selling. The break is real."], [6, "A tiny bounce, and nobody is buying it."], [10, "Lower again. The crowd is following."]], after: "Out at my target. I don't need the very bottom.",
      lesson: { title: "Volume shows who means it.", text: "A move with lots of trading behind it is more likely to continue than a quiet one. Compare this with a quiet breakout: the chart can look the same, but the crowd tells you whether to trust it." } }
  ];

  var along = function (points, minute) {
    for (var i = 1; i < points.length; i++) if (minute <= points[i][0]) { var a = points[i - 1], b = points[i]; return a[1] + (b[1] - a[1]) * (minute - a[0]) / (b[0] - a[0]); }
    return points[points.length - 1][1];
  };

  /** One lesson, drawn fresh from a seed. Candles run from minute -29 to +15, and the candle at minute 0 closes at exactly $100. */
  function build(index, seed) {
    var spec = LESSONS[((index % LESSONS.length) + LESSONS.length) % LESSONS.length], r = rng(seed || 1), candles = [], prev = null;
    for (var m = -LOOK; m <= MINUTES; m++) {
      var base = m <= 0 ? along(spec.past, m) : along(spec.next, m);
      // Wiggles stay small next to the story, and vanish at the decision and at the end, so the outcome never depends on the seed.
      var close = cents(STRIKE + base + (m === 0 || m === MINUTES ? 0 : (r() - 0.5) * 2 * spec.wiggle));
      var wick = spec.wiggle * (0.6 + r()), loud = spec.loud.length && m >= spec.loud[0] && m <= spec.loud[1];
      if (prev !== null) candles.push({ minute: m, open: prev, close: close, high: cents(Math.max(prev, close) + wick * r()), low: cents(Math.min(prev, close) - wick * r()), volume: cents((loud ? 1.9 : 0.75) + r() * 0.5) });
      prev = close;
    }
    return {
      index: LESSONS.indexOf(spec), id: spec.id, title: spec.title, kicker: spec.kicker, candles: candles,
      level: { price: cents(STRIKE + spec.level.at), label: spec.level.label, short: spec.level.short },
      views: spec.views.map(function (v) { return { name: v[0], job: v[1], lean: v[2], text: v[3] }; }),
      up: spec.views.filter(function (v) { return v[2] === "up"; }).length, down: spec.views.filter(function (v) { return v[2] === "down"; }).length,
      meeple: { action: spec.meeple.action, target: cents(STRIKE + spec.meeple.target), stop: cents(STRIKE + spec.meeple.stop), why: spec.meeple.why, wrong: spec.meeple.wrong },
      story: spec.story.map(function (s) { return { minute: s[0], text: s[1] }; }), after: spec.after, lesson: spec.lesson
    };
  }
  var priceAt = function (lesson, minute) { return minute <= 0 ? STRIKE : lesson.candles[LOOK - 1 + Math.min(minute, MINUTES)].close; };

  /** What one option is worth, and where the change came from. choice is "call" or "put". */
  function value(choice, price, minute) {
    var way = choice === "call" ? 1 : -1, move = PER_DOLLAR * way * (price - STRIKE), time = -TIME_COST * minute / MINUTES;
    var worth = Math.max(FLOOR, cents(PREMIUM + move + time));
    return { worth: worth, move: move, time: time };
  }
  /** The result of buying at minute 0 and selling at the given minute. Waiting is a result too: nothing spent, nothing made. */
  function result(lesson, choice, contracts, minute) {
    if (choice === "wait") return { choice: "wait", contracts: 0, minute: minute, cost: 0, worth: 0, pnl: 0, pct: 0, fromMove: 0, fromTime: 0 };
    var v = value(choice, priceAt(lesson, minute), minute), each = cents((v.worth - PREMIUM) * SHARES), pnl = cents(each * contracts), fromTime = cents(v.time * SHARES * contracts);
    return { choice: choice, contracts: contracts, minute: minute, cost: cents(PREMIUM * SHARES * contracts), worth: v.worth, pnl: pnl, pct: cents(each / (PREMIUM * SHARES) * 100), fromMove: cents(pnl - fromTime), fromTime: fromTime };
  }
  /** Meeple follows its plan exactly: out at the target, out at the exit, or out when the 15 minutes end. */
  function meeple(lesson, contracts) {
    var plan = lesson.meeple;
    if (plan.action === "wait") { var none = result(lesson, "wait", 0, MINUTES); none.reason = "wait"; return none; }
    var way = plan.action === "call" ? 1 : -1, out = MINUTES, reason = "end";
    for (var m = 1; m <= MINUTES; m++) { var p = priceAt(lesson, m); if (way * (p - plan.target) >= 0) { out = m; reason = "target"; break; } if (way * (p - plan.stop) <= 0) { out = m; reason = "stop"; break; } }
    var res = result(lesson, plan.action, contracts, out); res.reason = reason; return res;
  }
  /** Which lesson a calendar day gets, and the seed for its wiggles. */
  function today(now) {
    var d = now || new Date(), day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
    return { day: day, index: day % LESSONS.length, seed: 1009 + (day % LESSONS.length) * 97 + Math.floor(day / LESSONS.length) * 13 };
  }
  return { STRIKE: STRIKE, PREMIUM: PREMIUM, SHARES: SHARES, CASH: CASH, MINUTES: MINUTES, LOOK: LOOK, PER_DOLLAR: PER_DOLLAR, TIME_COST: TIME_COST, COUNT: LESSONS.length,
    build: build, priceAt: priceAt, value: value, result: result, meeple: meeple, today: today };
});
