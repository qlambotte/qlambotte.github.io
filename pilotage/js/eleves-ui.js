/* eleves-ui.js — page « Élèves » (eleves.html) : clé des données (coffre) et liste des élèves par classe.
   - Dépôt privé (via sync.js, dossier eleves/ seulement) : eleves/coffre.json (enveloppes de la clé, rien de lisible)
     et eleves/classes.json (liste chiffrée). Copie des deux fichiers, chiffrés, dans le stockage local : la page
     s'ouvre hors ligne.
   - Écritures conditionnelles : si un autre appareil a écrit entre-temps, on relit, on fusionne, on réessaie.
   - Les noms ne sont affichés qu'une fois le coffre ouvert, et jamais écrits en clair hors de la mémoire de la page.
   Tout le texte est inséré avec textContent. */
(function () {
  "use strict";
  var K = window.TypwebCoffre, E = window.TypwebEleves;
  var CLE_CACHE = "pilotage.eleves.cache", CLE_CRED = "pilotage.eleves.empreinte", CLE_RESTER = "pilotage.eleves.rester";
  var S = null;
  try { S = window.TypwebSync ? window.TypwebSync.creer({}) : null; } catch (e) { S = null; }

  var etat = { coffre: null, coffreSha: undefined, classes: null, classesSha: undefined, session: null, hors: false, import: null };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function bouton(txt, cls, f, id) { var b = el("button", cls || "btn", txt); b.type = "button"; if (id) b.id = id; b.addEventListener("click", f); return b; }
  function champ(libelle, attrs) {
    var l = el("label"), i = el("input");
    l.appendChild(el("span", "", libelle));
    Object.keys(attrs).forEach(function (k) { i.setAttribute(k, attrs[k]); });
    l.appendChild(i);
    return { label: l, input: i };
  }
  function msg(zone, texte, genre) { zone.textContent = texte || ""; zone.className = "el-msg" + (genre ? " " + genre : ""); }
  function stock(f) { try { return f(localStorage); } catch (e) { return null; } }
  function dateFr(iso) { var d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString("fr-BE", { day: "numeric", month: "long", year: "numeric" }); }
  function heureFr(ms) { return new Date(ms).toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit" }); }
  function lireCache() { return stock(function (s) { return JSON.parse(s.getItem(CLE_CACHE) || "null"); }) || {}; }
  function ecrireCache() {
    stock(function (s) { s.setItem(CLE_CACHE, JSON.stringify({ coffre: etat.coffre ? K.texte(etat.coffre) : null, classes: etat.classesTexte || null })); });
  }
  function appareil() { var i = S && S.infos ? S.infos() : {}; return i.appareil || "appareil"; }

  /* ---------- lecture du dépôt (ou de la copie locale) ---------- */
  async function charger() {
    var c = lireCache();
    etat.hors = false;
    try {
      var rc = await S.lireFichierSha(K.CHEMIN), rl = await S.lireFichierSha(E.CHEMIN);
      etat.coffre = rc ? K.lire(rc.texte) : null; etat.coffreSha = rc ? rc.sha : null;
      etat.classesTexte = rl ? rl.texte : null; etat.classesSha = rl ? rl.sha : null;
      ecrireCache();
    } catch (e) {
      if (e && e.code === "conflit") throw e;
      etat.hors = true;
      etat.erreurLecture = e && e.message ? e.message : String(e);
      etat.coffre = c.coffre ? K.lire(c.coffre) : null; etat.coffreSha = undefined;
      etat.classesTexte = c.classes || null; etat.classesSha = undefined;
    }
  }
  async function lireClasses() {
    etat.classes = etat.classesTexte ? E.valider(await K.dechiffrer(etat.session, E.CHEMIN, etat.classesTexte)) : E.vide();
  }

  /* ---------- écriture avec reprise sur conflit ---------- */
  // modifier(coffreDuDepot) → nouveau coffre ; relu et refait une fois si un autre appareil a écrit entre-temps.
  async function ecrireCoffre(modifier, message) {
    for (var essai = 0; essai < 2; essai++) {
      var nouveau = await modifier(etat.coffre);
      try {
        var r = await S.ecrireFichier(K.CHEMIN, K.texte(nouveau), { sha: etat.coffreSha || null, message: message });
        etat.coffre = nouveau; etat.coffreSha = r.sha; ecrireCache();
        return;
      } catch (e) {
        if (e.code !== "conflit" || essai) throw e;
        var rc = await S.lireFichierSha(K.CHEMIN);
        etat.coffre = rc ? K.lire(rc.texte) : null; etat.coffreSha = rc ? rc.sha : null;
      }
    }
  }

  /* ---------- session ---------- */
  async function ouvert(s) {
    etat.session = s;
    if (s.credId) stock(function (st) { st.setItem(CLE_CRED, s.credId); });
    if ($("rester") ? $("rester").checked : stock(function (st) { return st.getItem(CLE_RESTER) !== "0"; })) {
      var fin = K.finScolaire();
      if (fin) { s.jusque = fin; await K.memoriser(s, s.jusque); }
    }
    try { await lireClasses(); } catch (e) { etat.session = null; throw e; }
    rendre();
  }
  async function verrouiller() {
    var s = etat.session;
    etat.session = null; etat.classes = null; etat.import = null;
    if (s) { K.oublierOctets(s); await K.oublier(s.coffre); }
    rendre();
    document.documentElement.setAttribute("data-verrouille", "1");
  }

  /* ---------- rendu : clé des données ---------- */
  function rendre() {
    var p = $("etat-coffre"), s = etat.session;
    p.textContent = s ? "Ouvert" + (s.jusque ? " jusqu'à " + heureFr(s.jusque).replace(":00", " h") : "") : "Verrouillé";
    p.className = "el-pastille" + (s ? " ouvert" : "");
    $("verrouiller").hidden = !s;
    rendreCle();
    rendreClasses();
  }

  function rendreCle() {
    var z = $("zone-cle"); vider(z);
    var m = el("div", "el-msg"); m.setAttribute("role", "status");
    if (!S || !S.lireFichierSha) { z.appendChild(el("p", "el-msg err", "Synchronisation indisponible sur cette page.")); return; }
    var st = S.statut();
    if (st.etat === "inactif") {
      z.appendChild(el("p", "", "La synchronisation n'est pas configurée sur cet appareil : configure-la (ou charge ta clé de synchronisation) dans les réglages du pilotage."));
      var a = el("a", "btn cu", "Ouvrir les réglages"); a.href = "index.html#reglages"; z.appendChild(a);
      return;
    }
    if (S.infos().verrouille) {
      z.appendChild(el("p", "", "Le jeton de synchronisation est chiffré : tape sa phrase pour lire le dépôt."));
      var fj = champ("Phrase du jeton de synchronisation", { type: "password", autocomplete: "off", id: "phrase-jeton" });
      z.appendChild(fj.label);
      z.appendChild(bouton("Déverrouiller le jeton", "btn cu", function () {
        msg(m, "Déverrouillage…");
        S.deverrouiller(fj.input.value).then(function () { fj.input.value = ""; demarrer(); }, function (e) { msg(m, e.message, "err"); });
      }, "deverrouiller-jeton"));
      z.appendChild(m);
      return;
    }
    if (etat.hors) z.appendChild(el("p", "el-msg", "Dépôt injoignable (" + etat.erreurLecture + ") : copie gardée sur cet appareil, lecture seule."));

    if (!etat.coffre) { rendreCreation(z, m); return; }
    if (!etat.session) { rendreOuverture(z, m); return; }
    rendreEnveloppes(z, m);
  }

  function rendreCreation(z, m) {
    if (etat.hors) { z.appendChild(el("p", "", "Aucun coffre connu sur cet appareil : connecte-toi pour le lire ou le créer.")); return; }
    z.appendChild(el("h3", "", "Créer la clé des données"));
    z.appendChild(el("p", "", "Une seule fois, sur le PC. Choisis une phrase longue que tu n'utilises nulle part ailleurs (" + K.MIN_PHRASE + " caractères au moins) ; " +
      "écris-la sur papier et range-la. Sans elle (et sans empreinte enregistrée), les données des élèves sont perdues : personne ne peut les récupérer."));
    var f1 = champ("Phrase secrète", { type: "password", autocomplete: "new-password", spellcheck: "false", id: "phrase-nouvelle" });
    var f2 = champ("Confirme la phrase secrète", { type: "password", autocomplete: "new-password", spellcheck: "false", id: "phrase-nouvelle2" });
    z.appendChild(f1.label); z.appendChild(f2.label);
    var b = bouton("Créer la clé et l'enregistrer dans le dépôt", "btn cu", async function () {
      if (f1.input.value !== f2.input.value) { msg(m, "Les deux phrases sont différentes.", "err"); return; }
      b.disabled = true; msg(m, "Création (quelques secondes)…");
      try {
        var r = await K.creer(f1.input.value);
        var w = await S.ecrireFichier(K.CHEMIN, K.texte(r.coffre), { sha: null, message: "Données des élèves : création de la clé" });
        etat.coffre = r.coffre; etat.coffreSha = w.sha; etat.classesTexte = null; ecrireCache();
        f1.input.value = f2.input.value = "";
        await ouvert(r.session);
      } catch (e) {
        msg(m, e.code === "conflit" ? "Un coffre existe déjà dans le dépôt : recharge la page pour l'ouvrir." : e.message, "err");
        b.disabled = false;
      }
    }, "creer-coffre");
    z.appendChild(b); z.appendChild(m);
  }

  function caseRester() {
    var l = el("label", "case"), cb = el("input"); cb.type = "checkbox"; cb.id = "rester";
    cb.checked = stock(function (s) { return s.getItem(CLE_RESTER) !== "0"; }) !== false;
    cb.addEventListener("change", function () { stock(function (s) { s.setItem(CLE_RESTER, cb.checked ? "1" : "0"); }); });
    l.appendChild(cb); l.appendChild(el("span", "", "Rester déverrouillé sur cet appareil jusqu'à 16 h (temps scolaire, de 8 h à 16 h : plan de classe et autres pages du pilotage)"));
    return l;
  }

  function rendreOuverture(z, m) {
    var empreintes = etat.coffre.enveloppes.filter(function (e) { return e.type === "empreinte"; });
    var credLocal = stock(function (s) { return s.getItem(CLE_CRED); });
    var ici = empreintes.filter(function (e) { return e.credId === credLocal; })[0];
    z.appendChild(caseRester());
    if (empreintes.length && window.PublicKeyCredential) {
      z.appendChild(el("h3", "", "Par l'empreinte"));
      z.appendChild(bouton(ici ? "Déverrouiller par l'empreinte (" + ici.appareil + ")" : "Déverrouiller par l'empreinte", "btn cu", async function () {
        msg(m, "Empreinte demandée…");
        try { await ouvert(await K.ouvrirParEmpreinte(etat.coffre, { credId: ici ? ici.credId : undefined })); }
        catch (e) { msg(m, e.message, "err"); }
      }, "ouvrir-empreinte"));
    }
    z.appendChild(el("h3", "", "Par la phrase secrète"));
    var f = champ("Phrase secrète", { type: "password", autocomplete: "current-password", spellcheck: "false", id: "phrase" });
    z.appendChild(f.label);
    var b = bouton("Déverrouiller", "btn" + (empreintes.length ? " t" : " cu"), async function () {
      b.disabled = true; msg(m, "Vérification…");
      try { var s = await K.ouvrirParPhrase(etat.coffre, f.input.value); f.input.value = ""; await ouvert(s); }
      catch (e) { msg(m, e.message, "err"); b.disabled = false; }
    }, "ouvrir-phrase");
    f.input.addEventListener("keydown", function (e) { if (e.key === "Enter") b.click(); });
    z.appendChild(b); z.appendChild(m);
  }

  function rendreEnveloppes(z, m) {
    var credLocal = stock(function (s) { return s.getItem(CLE_CRED); });
    z.appendChild(el("h3", "", "Ce qui ouvre la clé"));
    var ul = el("ul", "el-env");
    etat.coffre.enveloppes.forEach(function (e) {
      var li = el("li"), t = el("span", "", e.type === "phrase" ? "Phrase secrète" : "Empreinte · " + e.appareil + (e.credId === credLocal ? " (cet appareil)" : ""));
      t.appendChild(el("span", "doux", " · " + dateFr(e.cree)));
      li.appendChild(t);
      if (e.type === "empreinte" && !etat.hors) li.appendChild(bouton("Retirer", "btn discret", async function () {
        if (!confirm("Retirer l'empreinte « " + e.appareil + " » ? Cet appareil devra utiliser la phrase secrète.")) return;
        try {
          await ecrireCoffre(function (c) { return K.retirerEnveloppe(c, e.id); }, "Données des élèves : empreinte retirée (" + e.appareil + ")");
          if (e.credId === credLocal) stock(function (s) { s.removeItem(CLE_CRED); });
          rendre();
        } catch (err) { msg(m, err.message, "err"); }
      }));
      ul.appendChild(li);
    });
    z.appendChild(ul);
    if (etat.hors) { z.appendChild(m); return; }

    z.appendChild(el("h3", "", "Ajouter l'empreinte de cet appareil"));
    if (!window.PublicKeyCredential) z.appendChild(el("p", "doux", "Ce navigateur ne gère pas les passkeys : garde la phrase secrète ici."));
    else {
      var fa = champ("Nom de cet appareil", { type: "text", autocomplete: "off", spellcheck: "false", id: "nom-appareil", value: appareil() });
      z.appendChild(fa.label);
      z.appendChild(bouton("Enregistrer mon empreinte", "btn cu", async function () {
        if (!etat.session.brut) { msg(m, "Déverrouille d'abord par la phrase secrète (Verrouiller, puis phrase) pour ajouter une empreinte.", "err"); return; }
        msg(m, "Le navigateur demande ton empreinte (peut-être deux fois)…");
        try {
          var cred = null;
          await ecrireCoffre(async function (c) {
            if (!cred) { var r = await K.ajouterEmpreinte(c, etat.session, { appareil: fa.input.value.trim() || appareil() }); cred = r; return r.coffre; }
            return K.fusionner(c, cred.coffre);          // conflit : coffre relu + l'enveloppe déjà créée (pas de 2e passkey)
          }, "Données des élèves : empreinte ajoutée (" + (fa.input.value.trim() || appareil()) + ")");
          stock(function (s) { s.setItem(CLE_CRED, cred.credId); });
          rendre();
          msg($("zone-cle").querySelector(".el-msg") || m, "Empreinte enregistrée : la prochaine fois, déverrouille par l'empreinte.", "ok");
        } catch (e) { msg(m, e.message, "err"); }
      }, "ajouter-empreinte"));
    }

    z.appendChild(el("h3", "", "Changer la phrase secrète"));
    var f1 = champ("Nouvelle phrase", { type: "password", autocomplete: "new-password", spellcheck: "false", id: "phrase-changer" });
    var f2 = champ("Confirme la nouvelle phrase", { type: "password", autocomplete: "new-password", spellcheck: "false", id: "phrase-changer2" });
    var det = el("details"); det.appendChild(el("summary", "", "Changer…")); det.appendChild(f1.label); det.appendChild(f2.label);
    det.appendChild(bouton("Changer la phrase", "btn t", async function () {
      if (f1.input.value !== f2.input.value) { msg(m, "Les deux phrases sont différentes.", "err"); return; }
      if (!etat.session.brut) { msg(m, "Déverrouille d'abord à nouveau (Verrouiller, puis phrase ou empreinte).", "err"); return; }
      try {
        var p = f1.input.value;
        await ecrireCoffre(function (c) { return K.changerPhrase(c, etat.session, p); }, "Données des élèves : phrase secrète changée");
        f1.input.value = f2.input.value = ""; msg(m, "Phrase changée : l'ancienne n'ouvre plus la clé.", "ok");
      } catch (e) { msg(m, e.message, "err"); }
    }, "changer-phrase"));
    z.appendChild(det);
    z.appendChild(m);
  }

  /* ---------- rendu : classes ---------- */
  function rendreClasses() {
    var z = $("zone-classes"); vider(z);
    if (!etat.session || !etat.classes) { z.appendChild(el("p", "el-cache", "Déverrouille la clé des données pour voir les élèves.")); return; }
    var m = el("div", "el-msg"); m.setAttribute("role", "status");
    var codes = Object.keys(etat.classes.classes).sort();

    if (!etat.hors) {
      z.appendChild(el("h3", "", "Importer la liste"));
      z.appendChild(el("p", "doux", "Le fichier des cartes de vote (commun/prive/cartes-eleves/eleves-<classe>.csv : numero;nom;prenom;classe). " +
        "Il est lu ici, chiffré, puis enregistré dans le dépôt ; seules les classes du fichier changent."));
      var fichier = el("input"); fichier.type = "file"; fichier.accept = ".csv,text/csv,text/plain"; fichier.hidden = true; fichier.id = "fichier-eleves";
      fichier.addEventListener("change", function () {
        var f = fichier.files[0]; if (!f) return;
        var r = new FileReader();
        r.onload = function () { fichier.value = ""; preparer(String(r.result), f.name); };
        r.readAsText(f, "utf-8");
      });
      z.appendChild(fichier);
      z.appendChild(bouton("Choisir le fichier…", "btn cu", function () { fichier.click(); }, "choisir-eleves"));
      var zi = el("div"); zi.id = "apercu-import"; z.appendChild(zi);
      if (etat.import) rendreImport(zi, m);
    }

    z.appendChild(el("h3", "", codes.length ? "Listes enregistrées" : "Aucune liste enregistrée"));
    if (codes.length) {
      var sel = el("select"); sel.id = "classe-vue";
      codes.forEach(function (c) { var o = el("option", "", c + " · " + E.presents(etat.classes, c).length + " élèves"); o.value = c; sel.appendChild(o); });
      if (etat.vue && codes.indexOf(etat.vue) >= 0) sel.value = etat.vue;
      var zt = el("div");
      sel.addEventListener("change", function () { etat.vue = sel.value; tableau(zt, sel.value); });
      z.appendChild(sel); z.appendChild(zt);
      tableau(zt, sel.value);
      if (etat.classes.maj) z.appendChild(el("p", "doux", "Mise à jour : " + dateFr(etat.classes.maj)));
    }
    z.appendChild(m);
  }

  function tableau(zt, c) {
    vider(zt);
    var el_ = etat.classes.classes[c].eleves, courts = E.courts(E.presents(etat.classes, c));
    var t = el("table", "el-tab"), h = el("tr");
    ["Carte", "Prénom", "Nom", "Affiché"].forEach(function (x) { h.appendChild(el("th", "", x)); });
    t.appendChild(h);
    el_.forEach(function (e) {
      var tr = el("tr", e.parti ? "parti" : "");
      [e.numero, e.prenom, e.nom, e.parti ? "parti le " + dateFr(e.parti) : courts[e.id]].forEach(function (x, i) {
        var td = el("td", "", i === 3 ? undefined : x);
        if (i === 3) { var a = el("a", "", x); a.href = "eleve.html#" + [c, e.id].map(encodeURIComponent).join("/"); td.appendChild(a); }
        tr.appendChild(td);
      });
      t.appendChild(tr);
    });
    var pages = el("a", "btn cu", "Pages des élèves de " + c); pages.id = "pages-eleves"; pages.href = "eleve.html#" + encodeURIComponent(c);
    var lp = el("p"); lp.appendChild(pages); zt.appendChild(lp);
    zt.appendChild(t);
  }

  function preparer(texte, nom) {
    var r = E.lireCSV(texte);
    var f = r.lignes.length ? E.fusionner(etat.classes, r.lignes) : null;
    etat.import = { nom: nom, lecture: r, fusion: f, lignes: r.lignes };
    rendreClasses();
  }

  function rendreImport(zi, m) {
    var im = etat.import;
    zi.appendChild(el("p", "", "Fichier « " + im.nom + " » : " + im.lecture.lignes.length + " élève(s), classe(s) " + (im.lecture.classes.join(", ") || "aucune") + "."));
    if (im.lecture.erreurs.length) {
      var ue = el("ul", "el-bilan");
      im.lecture.erreurs.forEach(function (t) { ue.appendChild(el("li", "el-msg err", t)); });
      zi.appendChild(ue);
      zi.appendChild(el("p", "el-msg err", "Corrige le fichier puis choisis-le à nouveau : rien n'est enregistré tant qu'il reste une erreur."));
      zi.appendChild(bouton("Annuler", "btn", function () { etat.import = null; rendreClasses(); }));
      return;
    }
    var ub = el("ul", "el-bilan");
    Object.keys(im.fusion.bilan).forEach(function (c) {
      var b = im.fusion.bilan[c], t = c + " : ";
      var parts = [];
      if (b.ajoutes.length) parts.push(b.ajoutes.length + " ajouté(s)");
      if (b.modifies.length) parts.push(b.modifies.length + " modifié(s) (" + b.modifies.map(function (x) { return x.changements.join(", "); }).join(" ; ") + ")");
      if (b.partis.length) parts.push(b.partis.length + " absent(s) du fichier, marqué(s) « parti » (" + b.partis.map(function (x) { return x.prenom + " " + x.nom; }).join(", ") + ")");
      if (b.revenus.length) parts.push(b.revenus.length + " revenu(s)");
      if (b.inchanges) parts.push(b.inchanges + " inchangé(s)");
      ub.appendChild(el("li", "", t + parts.join(" · ")));
    });
    zi.appendChild(ub);
    if (!E.changements(im.fusion.bilan)) {
      zi.appendChild(el("p", "el-msg ok", "Rien de nouveau : la liste enregistrée est déjà à jour."));
      zi.appendChild(bouton("Fermer", "btn", function () { etat.import = null; rendreClasses(); }));
      return;
    }
    var b = bouton("Enregistrer (chiffré)", "btn cu", async function () {
      b.disabled = true; msg(m, "Chiffrement et envoi…");
      try { await enregistrerImport(); etat.import = null; rendreClasses(); msg($("zone-classes").querySelector(".el-msg"), "Liste enregistrée, chiffrée, dans le dépôt.", "ok"); }
      catch (e) { msg(m, e.message, "err"); b.disabled = false; }
    }, "enregistrer-eleves");
    var l = el("div", "el-ligne"); l.appendChild(b); l.appendChild(bouton("Annuler", "btn", function () { etat.import = null; rendreClasses(); }));
    zi.appendChild(l);
  }

  async function enregistrerImport() {
    for (var essai = 0; essai < 2; essai++) {
      var f = E.fusionner(etat.classes, etat.import.lignes);
      var texte = await K.chiffrer(etat.session, E.CHEMIN, f.donnees);
      try {
        var r = await S.ecrireFichier(E.CHEMIN, texte, { sha: etat.classesSha || null, message: "Données des élèves : liste mise à jour" });
        etat.classes = f.donnees; etat.classesTexte = texte; etat.classesSha = r.sha; ecrireCache();
        return;
      } catch (e) {
        if (e.code !== "conflit" || essai) throw e;
        var rl = await S.lireFichierSha(E.CHEMIN);           // un autre appareil a écrit : on repart de sa version
        etat.classesTexte = rl ? rl.texte : null; etat.classesSha = rl ? rl.sha : null;
        await lireClasses();
      }
    }
  }

  /* ---------- démarrage ---------- */
  async function demarrer() {
    if (!S) { rendre(); return; }
    var st = S.statut();
    if (st.etat === "inactif" || S.infos().verrouille) { rendre(); return; }
    try { await charger(); } catch (e) { etat.hors = true; etat.erreurLecture = e.message; }
    if (etat.coffre && !etat.session) {
      var s = await K.reprendre(etat.coffre.id);
      if (s) { try { etat.session = s; await lireClasses(); } catch (e) { etat.session = null; } }
    }
    rendre();
  }
  $("verrouiller").addEventListener("click", verrouiller);
  window.Pilotage = window.Pilotage || {};
  window.Pilotage.eleves = { etat: etat, recharger: demarrer };
  demarrer();
})();
