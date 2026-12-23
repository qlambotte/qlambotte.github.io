/* ouverture.js — déverrouiller les données des élèves depuis n'importe quelle page du pilotage (Interros, Suivi, page élève, Plan de classe).
   La clé n'est gardée que de 8 h à 16 h (coffre.js › finScolaire) : hors de cette plage, chaque page la redemande ici.
   TypwebOuverture.coffre({ zone, coffre, prefixe, ouvert }) : boutons empreinte et phrase dans « zone » ; ouvert(session) ensuite.
   TypwebOuverture.jeton({ zone, sync, prefixe, ouvert }) : phrase du jeton de synchronisation chiffré.
   prefixe : classes CSS de la page (« in » → in-ligne, in-msg). Tout le texte passe par textContent. */
(function () {
  "use strict";
  var K = window.TypwebCoffre;
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; }
  function stock(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function bouton(txt, cls, id, f) { var b = el("button", cls, txt); b.type = "button"; b.id = id; b.addEventListener("click", f); return b; }
  function outils(o) {
    var m = el("div", o.prefixe + "-msg"); m.setAttribute("role", "status");
    return { m: m, dire: function (t, genre) { m.textContent = t || ""; m.className = o.prefixe + "-msg" + (genre ? " " + genre : ""); } };
  }
  function phrase(id, libelle, clic) {
    var i = el("input"); i.type = "password"; i.id = id; i.setAttribute("aria-label", libelle); i.placeholder = libelle;
    i.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); clic(); } });
    return i;
  }

  function coffre(o) {
    var u = outils(o), envs = o.coffre.enveloppes.filter(function (e) { return e.type === "empreinte"; }), cred = stock("pilotage.eleves.empreinte");
    async function ouvert(s) {
      K.oublierOctets(s);                                     // seule la page Élèves ajoute une empreinte : ici, les octets de la clé sont inutiles
      if (s.credId) { try { localStorage.setItem("pilotage.eleves.empreinte", s.credId); } catch (e) {} }
      var fin = stock("pilotage.eleves.rester") !== "0" ? K.finScolaire() : null;
      if (fin) await K.memoriser(s, fin);
      await o.ouvert(s);
    }
    if (envs.length && window.PublicKeyCredential) o.zone.appendChild(bouton("Déverrouiller par l'empreinte", "btn cu", "ouvrir-empreinte", async function () {
      u.dire("Empreinte demandée…");
      try { await ouvert(await K.ouvrirParEmpreinte(o.coffre, { credId: envs.some(function (e) { return e.credId === cred; }) ? cred : undefined })); }
      catch (e) { u.dire(e.message, "err"); }
    }));
    var i = phrase("phrase", "Phrase secrète", function () { b.click(); });
    i.autocomplete = "current-password";
    var b = bouton("Déverrouiller", "btn" + (envs.length ? " t" : " cu"), "ouvrir-phrase", async function () {
      b.disabled = true; u.dire("Vérification…");
      try { var s = await K.ouvrirParPhrase(o.coffre, i.value); i.value = ""; await ouvert(s); }
      catch (e) { u.dire(e.message, "err"); b.disabled = false; }
    });
    var l = el("div", o.prefixe + "-ligne"); l.appendChild(i); l.appendChild(b); o.zone.appendChild(l); o.zone.appendChild(u.m);
  }

  function jeton(o) {
    var u = outils(o), i = phrase("phrase-jeton", "Phrase du jeton de synchronisation", function () { b.click(); });
    i.autocomplete = "off";
    var b = bouton("Déverrouiller le jeton", "btn cu", "ouvrir-jeton", function () {
      o.sync.deverrouiller(i.value).then(o.ouvert, function (e) { u.dire(e.message, "err"); });
    });
    o.zone.appendChild(el("p", "", "Le jeton est chiffré : tape sa phrase pour lire le dépôt."));
    var l = el("div", o.prefixe + "-ligne"); l.appendChild(i); l.appendChild(b); o.zone.appendChild(l); o.zone.appendChild(u.m);
  }
  window.TypwebOuverture = { coffre: coffre, jeton: jeton };
})();
