// Meeple's shared motion, on every page: page blocks rise into view as you scroll, and cards follow the pointer with a soft light.
// Only blocks that exist when the page loads are animated, so live numbers that refresh never flicker.
(function () {
  var root = document.documentElement;
  var reduce = function () { return matchMedia("(prefers-reduced-motion: reduce)").matches || root.getAttribute("data-motion") === "reduced"; };
  var picks = [].slice.call(document.querySelectorAll(".sechead,.sectitle,main section>.panel,.x-doc>*,.x-lost>div,.footgrid>div,body>main>.enter,body>main>.panel"))
    .filter(function (n) { return !n.closest(".m-home") && !n.classList.contains("reveal") && !n.classList.contains("enter") && !n.closest(".hidden.sec .reveal"); });
  if (!reduce() && "IntersectionObserver" in window && picks.length) {
    root.classList.add("cx-js");
    var seen = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("cx-in"); seen.unobserve(e.target); } });
    }, { threshold: 0.08 });
    picks.forEach(function (n, k) {
      // Anything already on screen at load shows at once, so the first paint is never empty.
      var b = n.getBoundingClientRect(); if (b.top < window.innerHeight && b.bottom > 0) return;
      n.classList.add("cx-rv"); seen.observe(n);
    });
  }
  document.addEventListener("pointermove", function (ev) {
    var card = ev.target.closest && ev.target.closest(".card,.nd-card"); if (!card) return;
    var b = card.getBoundingClientRect(); card.style.setProperty("--mx", ((ev.clientX - b.left) / b.width * 100) + "%"); card.style.setProperty("--my", ((ev.clientY - b.top) / b.height * 100) + "%");
  }, { passive: true });
})();
