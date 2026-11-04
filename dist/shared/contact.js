// The contact form: site-extras.js checks the name and email first, then this sends the message to /api/request.
(function () {
  var form = document.getElementById("contactform"), btn = document.getElementById("contactbtn"), msg = document.getElementById("contactmsg");
  if (!form) return;
  var say = function (text, bad) { msg.textContent = text; msg.className = bad ? "x-bad" : "x-good"; };
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var why = form.elements.why;
    if (!why.value.trim()) { why.setAttribute("aria-invalid", "true"); say("Please write a short message.", true); why.focus(); return; }
    why.removeAttribute("aria-invalid");
    var data = { kind: "contact" };
    ["name", "email", "experience", "why", "website", "elapsed"].forEach(function (k) { data[k] = form.elements[k] ? form.elements[k].value : ""; });
    btn.disabled = true; say("Sending…");
    fetch("/api/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .then(function (r) {
        if (r.ok) { form.reset(); say("Thanks! Your message is on its way. We'll reply by email."); }
        else say(r.error || "Something went wrong. Please try again.", true);
      })
      .catch(function () { say("You seem to be offline. Please try again.", true); })
      .then(function () { btn.disabled = false; });
  });
})();
