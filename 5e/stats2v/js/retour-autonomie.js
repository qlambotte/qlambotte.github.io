/* retour-autonomie.js — page de cours ouverte depuis le mode autonomie : bouton « ← Mode autonomie », et figure visée
   (#anim-…) ramenée à l'écran une fois les figures dessinées (elles changent la hauteur de la page). */
(function () {
  "use strict";
  var url = null;
  try { url = sessionStorage.getItem("typweb.autonomie.retour"); } catch (e) {}
  if (url && url.indexOf(location.origin + "/") === 0) {
    var a = document.createElement("a");
    a.className = "tw-retour-autonomie"; a.href = url; a.textContent = "← Mode autonomie";
    document.body.appendChild(a);
  }
  var bouge = false;
  ["wheel", "touchstart", "keydown", "mousedown"].forEach(function (t) { window.addEventListener(t, function () { bouge = true; }, { passive: true }); });
  function viser() {
    var m = /^#(anim-[\w-]+)$/.exec(location.hash), e = m && document.getElementById(m[1]);
    if (e && !bouge) e.scrollIntoView({ block: "start" });
  }
  window.addEventListener("load", function () { [50, 500, 1500].forEach(function (t) { setTimeout(viser, t); }); });
})();
