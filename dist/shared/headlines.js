// Shared by the homepage and /lab: analyst-rating headlines (upgrades, price targets, Buy/Sell ratings) read like
// advice, so neither page shows them next to the crew's reads. Plain script so /lab (no bundler) can load it too.
(function (g) {
  var RATING = /\b(maintains|reiterates|initiates|upgrades?|downgrades?|price target|raises (?:pt|target)|lowers (?:pt|target)|outperform|underperform|overweight|underweight|equal[- ]weight|strong buy|(?:buy|sell|hold|neutral) rating|rating)\b/i;
  var api = {
    isRating: function (title) { return RATING.test(String(title || '')); },
    clean: function (news) { var n = news || {}; var out = {}; for (var k in n) out[k] = n[k]; out.headlines = (n.headlines || []).filter(function (h) { return !RATING.test(String(h && h.title || '')); }); return out; },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else g.MeepleHeadlines = api;
})(this);
