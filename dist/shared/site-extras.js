// Shared by every page: the cookie choice, analytics that only load after a yes, and form checks.
(function () {
  var KEY = "meeple.consent", STARTED = Date.now(), MAX_WHY = 1000;
  var read = function () { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  var save = function (v) { try { localStorage.setItem(KEY, v); } catch (e) {} };
  var isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var analyticsOn = false;

  function startAnalytics() {
    if (analyticsOn || isLocal || location.pathname === '/challenge' || location.pathname === '/challenge.html') return;
    analyticsOn = true;
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    var s = document.createElement("script");
    s.src = "/_vercel/insights/script.js";
    s.defer = true;
    document.head.appendChild(s);
  }

  function closeBanner() {
    var b = document.getElementById("x-cookie");
    if (b) b.remove();
    document.body.classList.remove("x-has-cookie");
  }

  function choose(value) {
    var wasOn = analyticsOn;
    save(value);
    closeBanner();
    if (value === "accepted") startAnalytics();
    else if (wasOn) location.reload(); // The script can't be unloaded, so a reload turns it off.
  }

  function showBanner() {
    if (document.getElementById("x-cookie")) return;
    var b = document.createElement("section");
    b.id = "x-cookie";
    b.className = "x-cookie";
    b.setAttribute("aria-label", "Cookie choices");
    b.innerHTML = '<p class="x-cookie-title">Your privacy, your call</p><p>Guest demo trades are not saved. Signed-in game results are saved to your account. With your OK, we count visits on other pages with private analytics. <a href="/privacy#cookies">Privacy Policy</a></p>' +
      '<div class="x-cookie-btns"><button type="button" class="x-btn" data-choice="declined">Decline</button><button type="button" class="x-btn x-primary" data-choice="accepted">Accept</button></div>';
    b.addEventListener("click", function (e) {
      var v = e.target.getAttribute && e.target.getAttribute("data-choice");
      if (v) choose(v);
    });
    document.body.appendChild(b);
    document.body.classList.add("x-has-cookie");
  }

  var RULES = {
    name: function (v) { return v.trim().length >= 2 ? "" : "Please enter your name."; },
    email: function (v) {
      if (!v.trim()) return "Please enter your email.";
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? "" : "Check your email, it should look like name@example.com.";
    }
  };

  function setError(field, message) {
    var id = field.form.id + "-" + field.name + "-error", el = document.getElementById(id);
    if (!message) {
      if (el) el.remove();
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
      return;
    }
    if (!el) {
      el = document.createElement("span");
      el.id = id;
      el.className = "x-err";
      el.setAttribute("role", "alert");
      field.after(el);
    }
    el.textContent = message;
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", id);
  }

  function check(field) {
    var rule = RULES[field.name];
    if (rule) setError(field, rule(field.value));
    return !rule || !field.hasAttribute("aria-invalid");
  }

  function setupForm(form) {
    var hidden = document.createElement("input");
    hidden.type = "hidden";
    hidden.name = "elapsed";
    form.appendChild(hidden);
    Object.keys(RULES).forEach(function (name) {
      var field = form.elements[name];
      field.addEventListener("blur", function () { if (field.value) check(field); });
      field.addEventListener("input", function () { if (field.hasAttribute("aria-invalid")) check(field); });
    });
    var why = form.elements.why;
    if (why) {
      var count = document.createElement("span");
      count.className = "x-count";
      var update = function () { count.textContent = why.value.length + " / " + MAX_WHY; };
      why.after(count);
      why.addEventListener("input", update);
      form.addEventListener("reset", function () { setTimeout(update); });
      update();
    }
  }

  // Runs before the page's own submit handler, which only sends the form if this lets it through.
  document.addEventListener("submit", function (e) {
    var form = e.target;
    if (!form.elements || !form.elements.elapsed) return;
    var bad = Object.keys(RULES).map(function (n) { return form.elements[n]; }).filter(function (f) { return !check(f); });
    form.elements.elapsed.value = Date.now() - STARTED;
    if (!bad.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    bad[0].focus();
  }, true);

  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-cookie-settings]");
    if (t) { e.preventDefault(); showBanner(); }
  });

  function start() {
    document.querySelectorAll("form#reqform, form#wait, form#contactform").forEach(setupForm);
    var choice = read();
    if (choice === "accepted") startAnalytics();
    if (!choice) showBanner();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
