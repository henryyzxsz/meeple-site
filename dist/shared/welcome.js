// The welcome page: the Product menu and tabs, the scroll story, the six views lighting up, and blocks rising into view.
(function () {
  var root = document.documentElement;
  var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return [].slice.call((el || document).querySelectorAll(s)); };
  root.classList.add("w-js");

  // Header gets a hairline once the page scrolls.
  var top = $(".w-top");
  var onScroll = function () { top.classList.toggle("w-scrolled", scrollY > 8); story(); };
  addEventListener("scroll", onScroll, { passive: true });

  // Buttons that scroll to a part of this page.
  $$("[data-scroll]").forEach(function (b) {
    b.addEventListener("click", function () { var t = document.getElementById(b.getAttribute("data-scroll")); if (t) t.scrollIntoView({ behavior: calm ? "auto" : "smooth" }); });
  });

  // Product tabs.
  var tabs = $$('[role="tab"]'), ink = $(".w-tab-ink");
  function placeInk(tab) { ink.style.left = tab.offsetLeft + "px"; ink.style.width = tab.offsetWidth + "px"; }
  function select(name, focus) {
    tabs.forEach(function (t) {
      var on = t.getAttribute("data-tab") === name;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      if (on) { placeInk(t); if (focus) t.focus(); t.scrollIntoView({ block: "nearest", inline: "nearest" }); }
    });
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { select(t.getAttribute("data-tab")); });
    t.addEventListener("keydown", function (e) {
      var k = e.key, n = tabs.length, j = k === "ArrowRight" ? (i + 1) % n : k === "ArrowLeft" ? (i + n - 1) % n : k === "Home" ? 0 : k === "End" ? n - 1 : -1;
      if (j < 0) return;
      e.preventDefault(); select(tabs[j].getAttribute("data-tab"), true);
    });
  });
  addEventListener("resize", function () { var t = $('[role="tab"][aria-selected="true"]'); if (t) placeInk(t); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { var t = $('[role="tab"][aria-selected="true"]'); if (t) placeInk(t); });
  placeInk(tabs[0]);

  // The Product menu in the header opens a tab.
  var btn = $("#w-product-btn"), menu = $("#w-product-menu");
  function setMenu(open) { menu.hidden = !open; btn.setAttribute("aria-expanded", open ? "true" : "false"); }
  btn.addEventListener("click", function () { setMenu(menu.hidden); if (!menu.hidden) menu.querySelector("button").focus(); });
  document.addEventListener("click", function (e) { if (!menu.hidden && !e.target.closest(".w-menu")) setMenu(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !menu.hidden) { setMenu(false); btn.focus(); } });
  $$("button", menu).forEach(function (b) {
    b.addEventListener("click", function () {
      setMenu(false);
      select(b.getAttribute("data-tab"));
      $("#product").scrollIntoView({ behavior: calm ? "auto" : "smooth" });
      setTimeout(function () { $('[role="tab"][aria-selected="true"]').focus({ preventScroll: true }); }, calm ? 0 : 700);
    });
  });

  // Blocks rise into view as you scroll.
  if ("IntersectionObserver" in window) {
    var seen = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("w-shown"); seen.unobserve(e.target); } });
    }, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
    $$(".w-rv").forEach(function (n) { seen.observe(n); });
  } else $$(".w-rv").forEach(function (n) { n.classList.add("w-shown"); });

  // The story: one sentence at a time while the section scrolls past.
  var storyEl = $(".w-story"), lines = $$(".w-story-line"), dots = $$(".w-story-dots i");
  function story() {
    if (calm) return;
    var b = storyEl.getBoundingClientRect(), span = b.height - innerHeight;
    var p = Math.min(0.999, Math.max(0, -b.top / span)), k = Math.floor(p * lines.length);
    lines.forEach(function (l, i) { l.classList.toggle("on", i === k); l.classList.toggle("past", i < k); });
    dots.forEach(function (d, i) { d.classList.toggle("on", i === k); });
  }
  story();

  // The six views light up one by one, then Meeple decides.
  var views = $$(".w-view"), verdict = $("#w-verdict"), step = -1, timer = null;
  var says = ["Atlas: the trend is up.", "Echo: momentum is building.", "Shield: the risk is small.", "Nova: buyers are showing up.", "Orbit: the other markets agree.", "Sage: nothing big in the way."];
  function tick() {
    step = (step + 1) % (views.length + 2);
    if (step === 0) views.forEach(function (v) { v.classList.remove("on"); });
    if (step < views.length) { views[step].classList.add("on"); verdict.textContent = says[step]; }
    else if (step === views.length) verdict.textContent = "All six agree. Meeple acts, and writes down why.";
  }
  if (calm) { views.forEach(function (v) { v.classList.add("on"); }); verdict.textContent = "All six agree. Meeple acts, and writes down why."; }
  else if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting && !timer) { tick(); timer = setInterval(tick, 1300); }
        else if (!e.isIntersecting && timer) { clearInterval(timer); timer = null; }
      });
    }, { threshold: 0.35 }).observe($("#w-orbit"));
  }
})();
