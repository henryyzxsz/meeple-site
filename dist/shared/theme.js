// Light or dark. Loaded in the <head> before any stylesheet, so the saved choice is applied before the page paints
// and nothing flashes. The site is dark unless a visitor picks light; the choice is kept in this browser only.
// The dark colors themselves are generated into the stylesheets by scripts/make-dark.cjs.
(function () {
  var KEY = "meeple-theme", root = document.documentElement, PAGE = { light: "#f6f7fb", dark: "#10141c" };
  var saved = function () { try { return localStorage.getItem(KEY) === "light" ? "light" : "dark"; } catch (e) { return "dark"; } };
  var current = function () { return root.getAttribute("data-theme") === "dark" ? "dark" : "light"; };
  function apply(theme) {
    if (theme === "dark") root.setAttribute("data-theme", "dark"); else root.removeAttribute("data-theme");
    var meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute("content", PAGE[theme]);
    document.querySelectorAll("[data-theme-toggle]").forEach(label);
  }
  function label(button) {
    var dark = current() === "dark";
    button.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
    button.setAttribute("title", dark ? "Light mode" : "Dark mode");
    button.setAttribute("aria-pressed", String(dark));
  }
  var ICONS = '<svg class="x-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg><svg class="x-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2z"/></svg>';
  function ready() {
    // Pages carry the button in their header. A header built by a script (the paper bot page) gets one added here.
    if (!document.querySelector("[data-theme-toggle]")) {
      var header = document.querySelector("body > header, .x-top, .site-nav"), b = document.createElement("button");
      b.type = "button"; b.className = "x-theme"; b.setAttribute("data-theme-toggle", "");
      if (header) header.appendChild(b); else { b.className = "x-theme x-theme-float"; document.body.appendChild(b); }
    }
    document.querySelectorAll("[data-theme-toggle]").forEach(function (b) { if (!b.firstChild) b.innerHTML = ICONS; label(b); });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-theme-toggle]"); if (!b) return;
    var next = current() === "dark" ? "light" : "dark";
    try { localStorage.setItem(KEY, next); } catch (err) {}
    // Colors cross-fade for a moment on the switch itself, and never on page load.
    root.classList.add("x-theme-fade"); apply(next);
    setTimeout(function () { root.classList.remove("x-theme-fade"); }, 450);
    document.dispatchEvent(new CustomEvent("meeple:theme", { detail: next }));
  });
  // Another tab changed it: follow along.
  window.addEventListener("storage", function (e) { if (e.key === KEY) apply(saved()); });
  apply(saved());
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready); else ready();
})();
