// Shared by the homepage and /lab: analyst-rating headlines (upgrades, price targets, Buy/Sell ratings) read like
// advice, so neither page shows them next to the crew's reads. Plain script so /lab (no bundler) can load it too.
(function (g) {
  var RATING = /\b(maintains|reiterates|initiates|upgrades?|downgrades?|price target|raises (?:pt|target)|lowers (?:pt|target)|outperform|underperform|overweight|underweight|equal[- ]weight|strong buy|(?:buy|sell|hold|neutral) rating|rating)\b/i;
  // Some feeds send hex codes like &#x2019; for punctuation. Turn them back into characters before they're shown.
  var decode = function (t) { return String(t == null ? '' : t).replace(/&#x([0-9a-f]{1,6});/gi, function (m, hex) { var c = parseInt(hex, 16); return c <= 0x10ffff ? String.fromCodePoint(c) : m; }); };
  var api = {
    isRating: function (title) { return RATING.test(String(title || '')); },
    clean: function (news) {
      var n = news || {}; var out = {}; for (var k in n) out[k] = n[k];
      out.overview = (n.overview || []).map(decode);
      out.headlines = (n.headlines || []).filter(function (h) { return !RATING.test(String(h && h.title || '')); }).map(function (h) { var c = {}; for (var k in h) c[k] = h[k]; c.title = decode(h.title); return c; });
      return out;
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else g.MeepleHeadlines = api;
})(this);
