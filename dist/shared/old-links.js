// Home moved from / to /home. Old links such as /#news still land on the right section.
(function () {
  if (/^#(home|scoreboard|news|about|disclosures|versions|dashboard|you|premarket|notebook|departments|how)$/.test(location.hash)) location.replace("/home" + location.hash);
})();
