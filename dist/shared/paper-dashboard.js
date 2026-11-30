// The Dashboard reads the existing public, sanitized Alpaca paper snapshot.
// Own only #dashboard. The cinematic intro, navigation, brain and game remain independent.
(function () {
  "use strict";
  window.MEEPLE_PAPER_DASHBOARD = true;
  const byId = id => document.getElementById(id);
  const escape = value => String(value == null ? "—" : value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money = value => typeof value === "number" && Number.isFinite(value)
    ? "≈" + value.toLocaleString("en-US", {style:"currency", currency:"USD", maximumFractionDigits:0}) : "—";
  const color = value => value > 0 ? "win" : value < 0 ? "loss" : "";
  const stamp = value => {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime()) ? date.toLocaleString("en-US", {timeZone:"America/New_York", month:"short", day:"numeric", hour:"numeric", minute:"2-digit"}) + " ET" : "Time unavailable";
  };
  const card = (label, value, note, tone = "") => '<div class="card"><span class="eyebrow muted">' + escape(label) + '</span><div class="big ' + tone + '">' + escape(value) + '</div><p>' + escape(note) + '</p></div>';
  let snapshot = null, failed = false, pending = false, timer;

  function render() {
    const root = byId("dashboard");
    if (!root) return;
    const badge = byId("modetext");
    const onDashboard = ["#scoreboard", "#dashboard"].includes(location.hash);
    window.MEEPLE_PAPER_DASHBOARD_LABEL = onDashboard ? (snapshot ? "PAPER ACCOUNT" : failed ? "PAPER OFFLINE" : "CONNECTING") : null;
    if (badge) badge.textContent = window.MEEPLE_PAPER_DASHBOARD_LABEL || (window.GD?.mode === "live" ? "LIVE" : window.GD?.mode === "replay" ? "AFTER HOURS" : "DEMO MODE");
    const description = root.querySelector(".sechead p");
    const heading = root.querySelector(".panel .panelhead h2");
    if (heading) heading.textContent = "Closed trades";
    if (!snapshot) {
      description.textContent = failed ? "The paper feed is temporarily unavailable. This page retries automatically." : "Connecting to Meeple’s Alpaca paper account…";
      byId("dashcards").innerHTML = card("Alpaca paper", failed ? "Unavailable" : "Connecting…", "Practice money · read-only account view");
      byId("curvenote").textContent = "ALPACA PAPER";
      byId("curve").textContent = failed ? "Trade data is unavailable right now." : "Waiting for the paper snapshot…";
      byId("posnote").textContent = "—";
      byId("postable").textContent = "Positions appear when the paper feed is available.";
      return;
    }
    const f = snapshot, account = f.account || {};
    const age = Date.now() - new Date(f.updated_at).getTime();
    const stale = !Number.isFinite(age) || age > 5 * 60 * 1000;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(f.session_date || "") ? f.session_date : "Date unavailable";
    const positions = f.open_positions;
    // Never mix another session's results into the daily card.
    const closed = f.closed_today.filter(row => !row.date || row.date === f.session_date);
    const scored = closed.filter(row => ["gain", "loss", "flat"].includes(row.result) && row.exit_reason !== "trim");
    const wins = scored.filter(row => row.result === "gain").length;
    const losses = scored.filter(row => row.result === "loss").length;
    const flat = scored.length - wins - losses;
    description.textContent = "Alpaca paper account · session " + day + ". Latest snapshot: " + stamp(f.updated_at) + ". " +
      (failed ? "Refresh unavailable; showing the last received snapshot. " : stale ? "Showing the last published snapshot. " : "Refreshes every minute. ") + "Practice money; totals rounded to $100.";
    byId("dashcards").innerHTML = [
      card("Equity", money(account.equity), "Paper account value"),
      card("Day P&L", money(account.change_today), "Change for the published session", color(account.change_today)),
      card("Open positions", positions.length, "In the latest paper snapshot"),
      card("Session win rate", scored.length ? Math.round(wins / scored.length * 100) + "%" : "—", scored.length ? wins + " wins, " + losses + " losses, " + flat + " flat" : "No scored closed trades this session"),
      card("Realized P&L", money(f.realized_pnl_today), "Closed trades in this session", color(f.realized_pnl_today))
    ].join("");
    byId("curvenote").textContent = day + " · PAPER";
    byId("curve").innerHTML = closed.length ? '<div class="tblwrap"><table class="tbl"><thead><tr><th>Option</th><th>Size</th><th>Result</th><th>Exit</th></tr></thead><tbody>' + closed.map(row =>
      '<tr><td>' + escape(row.symbol) + ' ' + escape(row.kind) + '</td><td>' + escape(row.size) + '</td><td class="' + (row.result === "gain" ? "win" : row.result === "loss" ? "loss" : "") + '">' + escape(row.result) + '</td><td>' + escape(row.exit_reason) + '</td></tr>'
    ).join("") + '</tbody></table></div>' : '<p class="muted" style="margin:0">No closed paper trades in this session.</p>';
    byId("posnote").textContent = positions.length + " OPEN · SNAPSHOT";
    byId("postable").innerHTML = positions.length ? '<table class="tbl"><thead><tr><th>Option</th><th>Size</th><th>Status</th></tr></thead><tbody>' + positions.map(row =>
      '<tr><td>' + escape(row.symbol) + ' ' + escape(row.kind) + '</td><td>' + escape(row.size) + '</td><td class="' + (row.status === "up" ? "win" : row.status === "down" ? "loss" : "") + '">' + escape(row.status) + '</td></tr>'
    ).join("") + '</tbody></table>' : '<div class="empty muted" style="padding:28px">No open positions in the latest paper snapshot.</div>';
  }

  function active() {
    return !document.hidden && ["#scoreboard", "#dashboard"].includes(location.hash);
  }
  async function refresh() {
    clearTimeout(timer);
    render();
    if (pending || !active()) return;
    pending = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch("/api/paper-feed", {cache:"no-store", signal:controller.signal});
      if (!response.ok) throw new Error("Paper feed unavailable");
      const data = await response.json();
      if (data.schema !== 1 || data.paper !== true || !Array.isArray(data.open_positions) || !Array.isArray(data.closed_today) ||
          data.open_positions.some(row => !row || typeof row !== "object") || data.closed_today.some(row => !row || typeof row !== "object")) throw new Error("Invalid paper snapshot");
      snapshot = data;
      failed = false;
    } catch (_) {
      failed = true;
    } finally {
      clearTimeout(timeout);
      pending = false;
      render();
      if (active()) timer = setTimeout(refresh, 60000);
    }
  }
  function start() {
    if (!byId("dashboard")) return;
    render();
    refresh();
    window.addEventListener("hashchange", refresh);
    document.addEventListener("visibilitychange", refresh);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once:true});
  else start();
})();

