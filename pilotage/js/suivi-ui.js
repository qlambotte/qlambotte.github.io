/* suivi-ui.js — page « Suivi en classe » (suivi.html), étape 2 du suivi des élèves. Logique pure : js/suivi.js.
   - Chaque saisie est gardée aussitôt sur l'appareil, chiffrée (pilotage.suivi.attente), puis envoyée au dépôt privé, chiffrée
     elle aussi (eleves/suivi/AAAA-MM.json) : 12 s après la dernière saisie, en quittant la page, ou en touchant l'état. Sans réseau,
     rien n'est perdu : la file part à la prochaine occasion, même après rechargement.
   - Les votes par carte sont lus dans le journal du dépôt (et dans celui de l'appareil), puis rangés par id d'élève. La page a sa
     propre liste des lots déjà lus : elle ne touche ni au journal ni à l'état de synchronisation du reste du pilotage.
   - Aucun nom hors de la mémoire de la page. Tout le texte passe par textContent. */
(function () {
  "use strict";
  var K = window.TypwebCoffre, E = window.TypwebEleves, V = window.TypwebSuivi, O = window.Pilotage.outils, H = window.Pilotage.horaire;
  var CLE_ELEVES = "pilotage.eleves.cache", CLE_ATTENTE = "pilotage.suivi.attente", CLE_CACHE = "pilotage.suivi.cache", CLE_LOTS = "pilotage.suivi.lots",
      CLE_CLASSE = "pilotage.suivi.classe", CHEMIN_ATTENTE = "eleves/suivi/attente", DELAI_ENVOI = 12000, PERIODE_VOTES = 60000;
  var etat = { session: null, coffre: null, classes: null, config: null, classe: null, jour: null, mois: {}, attente: [], hors: false, erreur: "", envoi: false };

  /* ---------- petits outils ---------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function bouton(txt, cls, f, id) { var b = el("button", cls || "btn", txt); b.type = "button"; if (id) b.id = id; b.addEventListener("click", f); return b; }
  function lire(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lireJson(k) { try { return JSON.parse(lire(k) || "null"); } catch (e) { return null; } }
  function garder(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function copie(o) { return JSON.parse(JSON.stringify(o)); }
  function fuseau() { return (etat.config && etat.config.fuseau) || O.FUSEAU; }
  function aujourdhui() { return O.jourDe(Date.now(), fuseau()); }
  var SVG = {
    p: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c.8-3.6 3.8-5.5 7.500-5.500s6.700 1.900 7.500 5.500",
    d: "M4 5.500c3-1 6-.6 8 1 2-1.600 5-2 8-1V18c-3-1-6-.6-8 1-2-1.600-5-2-8-1zM12 6.500V19",
    m: "M6 9a6 6 0 0 1 12 0v10a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 6 19zM9.500 4V3h5v1M9 14h6v6.500H9z",
    n: "M4 5h16v11H11l-4.500 4v-4H4z"
  };
  function icone(k) {
    var ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), p = document.createElementNS(ns, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", SVG[k]); s.appendChild(p); return s;
  }

  /* ---------- synchronisation : état propre à cette page ---------- */
  // sync.js garde sous « typweb.sync.v1 » les lots du journal déjà lus. Cette page lit les lots pour elle seule : elle présente donc
  // à sync.js la configuration de l'appareil, mais SA liste de lots, enregistrée seulement quand les votes tirés de ces lots
  // sont à l'abri (validerLots). Le jeton et la configuration restent ceux de l'appareil.
  var recus = [], enMemoire = null;
  function lots() {
    var g = lireJson(CLE_LOTS) || {}, d = (lireJson("typweb.sync.v1") || {}).depot || "";
    return g.depot === d && g.classes === codes().join(",") ? g : { depot: d, classes: codes().join(","), lots: {}, etag: "", faits: [] };
  }
  function codes() { return etat.classes ? Object.keys(etat.classes.classes).sort() : []; }
  var stockage = {
    getItem: function (k) {
      if (k === "typweb.sync.v1") {
        var r = lireJson(k) || {}, l = enMemoire || lots();
        return JSON.stringify({ v: 1, appareil: r.appareil, depot: r.depot, branche: r.branche, intervalle: r.intervalle, lots: l.lots, etag: l.etag, ids: [] });
      }
      if (k === "typweb.prof.v1" || k === "typweb.sync.lot") return null;
      return lire(k === "typweb.sync.verrou" ? "pilotage.suivi.verrou" : k);
    },
    setItem: function (k, v) {
      if (k === "typweb.sync.v1") { var j = JSON.parse(v); enMemoire = Object.assign({}, enMemoire || lots(), { lots: j.lots, etag: j.etag }); }
      else if (k === "typweb.sync.verrou") localStorage.setItem("pilotage.suivi.verrou", v);
      else if (k === "typweb.sync.config") localStorage.setItem(k, v);
    },
    removeItem: function (k) { if (k === "typweb.sync.verrou") localStorage.removeItem("pilotage.suivi.verrou"); }
  };
  var S = null;
  try {
    S = window.TypwebSync.creer({ stockage: stockage, P: { version: 2, evenements: function () { return []; },
      importer: function (o) { recus = recus.concat(o.ev); return { ok: true, ajoutes: o.ev.length, ignores: 0 }; } } });
  } catch (e) { S = null; }

  /* ---------- fichiers des mois ---------- */
  function mois(mo) { return etat.mois[mo] || (etat.mois[mo] = { objet: null, sha: undefined, vue: V.vide(mo) }); }
  function refaireVue(mo) {
    var m = mois(mo);
    m.vue = m.objet ? copie(m.objet) : V.vide(mo);
    V.appliquerTout(m.vue, etat.attente.filter(function (op) { return V.mois(op.j) === mo; }));
  }
  function garderCache(mo, texte) {                              // les deux derniers mois lus, chiffrés : consultation hors ligne
    var c = lireJson(CLE_CACHE) || []; c = c.filter(function (x) { return x.mois !== mo; });
    if (texte) c.unshift({ mois: mo, texte: texte });
    garder(CLE_CACHE, JSON.stringify(c.slice(0, 2)));
  }
  async function lireMois(mo) {
    var ch = V.chemin(mo), r = await S.lireFichierSha(ch), m = mois(mo);
    m.objet = r ? V.valider(await K.dechiffrer(etat.session, ch, r.texte), mo) : null; m.sha = r ? r.sha : null;
    garderCache(mo, r && r.texte); refaireVue(mo);
  }
  // Lecture d'un mois et envoi, jamais en même temps : une lecture commencée avant un envoi ferait disparaître la saisie envoyée.
  var tour = Promise.resolve();
  function chacunSonTour(f) { var p = tour.then(f); tour = p.catch(function () {}); return p; }
  async function moisEnCache(mo) {
    var c = (lireJson(CLE_CACHE) || []).filter(function (x) { return x.mois === mo; })[0], m = mois(mo);
    if (m.objet || !c) return;
    try { m.objet = V.valider(await K.dechiffrer(etat.session, V.chemin(mo), c.texte), mo); } catch (e) { m.objet = null; }
    refaireVue(mo);
  }

  /* ---------- file d'attente ---------- */
  var ecriture = Promise.resolve(), minuteur = null;
  function garderAttente() {
    ecriture = ecriture.then(async function () {
      if (!etat.session) return true;
      if (etat.attente.length ? garder(CLE_ATTENTE, await K.chiffrer(etat.session, CHEMIN_ATTENTE, etat.attente)) : garder(CLE_ATTENTE, null)) return true;
      etat.erreur = "Stockage de l'appareil plein : envoie avant de quitter la page"; afficherEtat();
      return false;
    });
    return ecriture;
  }
  async function reprendreAttente() {
    var t = lire(CLE_ATTENTE); if (!t) return;
    var ops = await K.dechiffrer(etat.session, CHEMIN_ATTENTE, t);
    etat.attente = ops.concat(etat.attente);
  }
  function ajouter(ops) {
    ops = ops.filter(function (op) { return V.appliquer(mois(V.mois(op.j)).vue, op); });
    if (!ops.length) return Promise.resolve(true);
    etat.attente = etat.attente.concat(ops); etat.erreur = "";
    afficherEtat(); clearTimeout(minuteur); minuteur = setTimeout(envoyer, DELAI_ENVOI);
    return garderAttente();
  }
  var enCours = null;
  function envoyer() {
    clearTimeout(minuteur);
    if (enCours) return enCours.then(function () { return etat.attente.length && !etat.erreur && !etat.hors ? envoyer() : null; });
    if (!etat.session || !etat.attente.length) return Promise.resolve();
    etat.envoi = true; afficherEtat();
    enCours = chacunSonTour(envoyerTout).then(function () { etat.erreur = ""; etat.hors = false; }, function (e) {
      etat.hors = e.code === "reseau"; etat.erreur = etat.hors ? "" : e.message;
      minuteur = setTimeout(envoyer, 30000);
    }).then(function () { enCours = null; etat.envoi = false; afficherEtat(); });
    return enCours;
  }
  async function envoyerTout() {
    var ops = etat.attente.slice(), parMois = {};
    ops.forEach(function (op) { (parMois[V.mois(op.j)] = parMois[V.mois(op.j)] || []).push(op); });
    for (var mo of Object.keys(parMois).sort()) {
      if (mois(mo).sha === undefined) await lireMois(mo);
      for (var essai = 0; ; essai++) {
        var m = mois(mo), sha = m.sha, o = m.objet ? copie(m.objet) : V.vide(mo);
        if (!V.appliquerTout(o, parMois[mo])) break;              // déjà dans le dépôt (autre appareil, envoi interrompu)
        try {
          var texte = await K.chiffrer(etat.session, V.chemin(mo), o);
          var r = await S.ecrireFichier(V.chemin(mo), texte, { sha: sha, message: "Données des élèves : suivi" });
          m.objet = o; m.sha = r.sha; garderCache(mo, texte);
          break;
        } catch (e) {
          if (e.code !== "conflit" || essai >= 3) { m.sha = undefined; throw e; }
          await lireMois(mo);                                     // un autre appareil a écrit : ses saisies sont gardées, les nôtres s'y ajoutent
        }
      }
      etat.attente = etat.attente.filter(function (op) { return parMois[mo].indexOf(op) < 0; });
      refaireVue(mo); await garderAttente();
    }
    if (etat.classe) majTout();
  }

  /* ---------- votes par carte ---------- */
  var votesEnCours = null;
  function recevoirVotes() {
    if (!etat.session || !etat.classes) return Promise.resolve();
    return votesEnCours || (votesEnCours = recevoir().catch(function () {}).then(function () { votesEnCours = null; }));
  }
  async function recevoir() {
    enMemoire = enMemoire || lots();
    var faits = {}; (enMemoire.faits || []).forEach(function (i) { faits[i] = 1; });
    try { await S.recevoir(); } catch (e) { /* hors ligne ou lecture partielle : les lots lus comptent, les autres seront relus */ }
    var locaux = ((lireJson("typweb.prof.v1") || {}).ev || []).filter(function (e) { return e && (e.a === "vote" || e.a === "echauffement") && !faits[e.id]; });
    var evs = recus.concat(locaux); recus = [];
    var ops = V.votes(evs, fuseau()).filter(function (v) { return etat.classes.classes[v.c]; }).map(function (v) { return V.opVote(v, etat.classes.classes[v.c].eleves); });
    if (await ajouter(ops)) {                                     // votes gardés sur l'appareil : ces lots ne seront plus relus
      enMemoire.faits = (enMemoire.faits || []).concat(locaux.map(function (e) { return e.id; })).slice(-3000);
      garder(CLE_LOTS, JSON.stringify(enMemoire));
    } else enMemoire = null;
    if (ops.length && etat.classe) majTout();
  }

  /* ---------- démarrage ---------- */
  function carte(titre) { var c = el("section", "carte"); c.appendChild(el("h2", "", titre)); $("page").appendChild(c); return c; }
  function arret(texte, lien, href) {
    vider($("page")); var c = carte("Suivi en classe"); c.appendChild(el("p", "", texte));
    if (lien) { var a = el("a", "btn cu", lien); a.href = href; c.appendChild(a); }
  }
  async function demarrer() {
    vider($("page")); $("seance").hidden = true;
    if (!S || !S.lireFichierSha || !S.estConfigure()) return arret("La synchronisation n'est pas configurée sur cet appareil.", "Ouvrir les réglages", "index.html#reglages");
    if (S.infos().verrouille) return window.TypwebOuverture.jeton({ zone: carte("Jeton de synchronisation"), sync: S, prefixe: "su", ouvert: demarrer });
    var c = lireJson(CLE_ELEVES) || {};
    try {
      if (c.coffre && c.classes && !etat.session) {                // clé gardée (8 h - 16 h) : les tuiles tout de suite, le réseau ensuite
        etat.session = await K.reprendre(K.lire(c.coffre).id);
        if (etat.session) return await ouvrir(c, true);
      }
      c = await relire(c);
      if (!c.coffre) return arret("La clé des données n'existe pas encore : crée-la sur la page Élèves, puis importe tes classes.", "Ouvrir la page Élèves", "eleves.html");
      if (!etat.session) etat.session = await K.reprendre(K.lire(c.coffre).id);
      if (etat.session) return await ouvrir(c);
      $("etat").textContent = "Verrouillé";
      window.TypwebOuverture.coffre({ zone: carte("Déverrouiller les données"), coffre: K.lire(c.coffre), prefixe: "su",
        ouvert: function (s) { etat.session = s; return ouvrir(c); } });
    } catch (e) { arret("Lecture impossible : " + e.message); }
  }
  // Coffre et liste des élèves du dépôt ; sans réseau, la copie chiffrée de l'appareil (la même que celle de la page Élèves).
  async function relire(c) {
    try {
      var rc = await S.lireFichierSha(K.CHEMIN), rl = await S.lireFichierSha(E.CHEMIN);
      c = { coffre: rc ? rc.texte : null, classes: rl ? rl.texte : null };
      garder(CLE_ELEVES, JSON.stringify(c)); etat.hors = false;
    } catch (e) { if (!c.coffre) throw e; etat.hors = true; }
    return c;
  }
  async function ouvrir(c, enCache) {
    if (!c.classes) return arret("Aucune classe importée.", "Ouvrir la page Élèves", "eleves.html");
    etat.classes = E.valider(await K.dechiffrer(etat.session, E.CHEMIN, c.classes));
    if (!codes().length) return arret("Aucune classe importée.", "Ouvrir la page Élèves", "eleves.html");
    await reprendreAttente();
    await lireConfig(false);
    var p = new URLSearchParams(location.search), j = p.get("jour");
    etat.jour = j && O.dateValide(j) && j <= aujourdhui() ? j : aujourdhui();
    etat.classe = codes().indexOf(p.get("classe")) >= 0 ? p.get("classe") : classeDuMoment();
    $("seance").hidden = false; remplirClasses();
    await montrer();
    if (enCache) relire(c).then(async function (n) {
      if (n.classes && n.classes !== c.classes) { etat.classes = E.valider(await K.dechiffrer(etat.session, E.CHEMIN, n.classes)); enMemoire = null; remplirClasses(); rendre(); }
    }).catch(function (e) { etat.erreur = e.message; }).then(afficherEtat);
    if (!etat.config || !etat.config.creneaux.length) await lireConfig(true);
    recevoirVotes(); if (etat.attente.length) envoyer();
  }
  async function lireConfig(depot) {
    try {
      var t = S.configLocale();
      if (!t && depot) t = (await S.configDepot()).texte;
      var v = t && window.Pilotage.config.valider(t);
      if (v && v.ok) etat.config = v.config;
    } catch (e) { /* sans horaire : la date et la classe se choisissent à la main */ }
  }
  function classeDuMoment() {
    var cs = codes(), c = null;
    if (etat.config) {
      var s = H.detecter(etat.config, Date.now()) || H.seancesDuJour(etat.config, aujourdhui()).filter(function (x) { return cs.indexOf(x.classe) >= 0; })[0];
      c = s && s.classe;
    }
    if (cs.indexOf(c) < 0) c = lire(CLE_CLASSE);
    return cs.indexOf(c) >= 0 ? c : cs[0];
  }
  function remplirClasses() {
    if (codes().indexOf(etat.classe) < 0) etat.classe = codes()[0];
    var s = vider($("classe"));
    codes().forEach(function (c) { var o = el("option", "", c); o.value = c; s.appendChild(o); }); s.value = etat.classe;
  }

  /* ---------- séance affichée ---------- */
  function vue() { return V.seance(mois(V.mois(etat.jour)).vue, etat.classe, etat.jour); }
  function eleves() {
    var l = etat.classes.classes[etat.classe].eleves.filter(function (e) { return !e.parti || e.parti > etat.jour; });
    return l.sort(function (a, b) { return (a.prenom + " " + a.nom).localeCompare(b.prenom + " " + b.nom, "fr"); });
  }
  function ids() { return eleves().map(function (e) { return e.id; }); }
  function nom(id) { return noms[id] || "?"; }
  var noms = {};
  async function montrer() {
    var mo = V.mois(etat.jour), cle = etat.classe + etat.jour;
    garder(CLE_CLASSE, etat.classe); cacherToast();
    await moisEnCache(mo); refaireVue(mo); rendre();
    try { await chacunSonTour(function () { return lireMois(mo); }); etat.hors = false; } catch (e) { etat.hors = e.code === "reseau"; if (!etat.hors) etat.erreur = e.message; }
    await ajouter(V.rattacher(vue(), etat.classe, etat.jour, etat.classes.classes[etat.classe].eleves));
    if (cle === etat.classe + etat.jour) majTout();
  }
  function rendre() {
    var es = eleves(), auj = aujourdhui(), g = el("div", "su-grille"), p = vider($("page")); g.id = "grille";
    noms = E.courts(es);
    $("jour").value = etat.jour; $("jour").max = auj; $("classe").value = etat.classe; $("apres").disabled = etat.jour >= auj;
    var a = el("p", "su-avis"); a.id = "avis"; a.setAttribute("role", "status"); p.appendChild(a);
    var b = el("p", "su-bilan"); b.id = "bilan"; p.appendChild(b);
    var r = el("div", "su-reste");
    [["p", "Les autres : présents"], ["d", "Les autres : prépa faite"], ["m", "Les autres : matériel OK"]].forEach(function (x) {
      r.appendChild(bouton(x[1], "btn t", function () { completer(x[0]); }, "reste-" + x[0]));
    });
    p.appendChild(r);
    es.forEach(function (e) {
      var t = el("article", "su-tuile"), tete = el("div", "su-tete"), cs = el("div", "su-cases"), q = el("span", "su-qcm");
      t.dataset.id = e.id; tete.appendChild(bouton(nom(e.id), "su-nom", function () { fiche(e.id); })); tete.appendChild(q); t.appendChild(tete);
      ["p", "d", "m", "n"].forEach(function (ch) {
        var c = bouton("", "su-case", function () { if (ch === "n") note(e.id); else toucher(e.id, ch); }); c.dataset.champ = ch;
        c.appendChild(icone(ch)); c.appendChild(el("span")); cs.appendChild(c);
      });
      t.appendChild(cs); g.appendChild(t);
    });
    p.appendChild(g); majTout();
  }
  var MOTS = { present: ["présent", "ok"], retard: ["retard", "mi"], absent: ["absent", "ko"], faite: ["faite", "ok"], partielle: ["½", "mi", "en partie"], non: ["pas faite", "ko"], ok: ["OK", "ok"], oubli: ["oubli", "mi"] };
  var CHAMPS = { p: "présence", d: "préparation", m: "matériel", n: "discipline" };
  function majTuile(id) {
    var t = document.querySelector(".su-tuile[data-id='" + id + "']"), s = vue(); if (!t) return;
    t.classList.toggle("absent", V.valeur(s, id, "p") === "absent");
    ["p", "d", "m"].forEach(function (ch) {
      var c = t.querySelector("[data-champ=" + ch + "]"), x = MOTS[V.etat(s, id, ch)] || ["—", ""];
      c.className = "su-case " + x[1]; c.lastChild.textContent = x[0];
      c.setAttribute("aria-label", nom(id) + ", " + CHAMPS[ch] + " : " + (x[1] ? x[2] || x[0] : "non relevé"));
    });
    var n = V.notes(s, id).length, d = t.querySelector("[data-champ=n]");
    d.className = "su-case" + (n ? " ko" : ""); d.lastChild.textContent = n ? n + (n > 1 ? " notes" : " note") : "—";
    d.setAttribute("aria-label", nom(id) + ", discipline : " + (n ? n + " note(s), en ajouter une" : "ajouter une note"));
    var q = V.qcm(s, id), z = t.querySelector(".su-qcm");
    z.textContent = q.votes ? q.bons + "/" + q.votes : "–"; z.className = "su-qcm" + (q.votes ? q.bons / q.votes >= 0.6 ? " ok" : " mi" : "");
    z.setAttribute("aria-label", q.votes ? "QCM : " + q.bons + " bonne(s) réponse(s) sur " + q.votes + " vote(s)" : "QCM : aucun vote");
  }
  function majTout() {
    if (!$("grille")) return;
    var s = vue(), l = ids(), p = V.presence(s, l), b = vider($("bilan")), a = V.anomalies(s), av = [];
    l.forEach(majTuile);
    b.appendChild(el("b", "", (p.present + p.retard) + " présent(s)"));
    b.appendChild(document.createTextNode((p.retard ? " dont " + p.retard + " en retard" : "") + " · " + p.absent + " absent(s)" + (p.non ? " · " + p.non + " non relevé(s)" : "") +
      " · " + Object.keys(s.q).length + " QCM · "));
    var sc = el("a", "", "Scanner les cartes"); sc.href = "scan.html"; b.appendChild(sc);
    ["p", "d", "m"].forEach(function (ch) { $("reste-" + ch).disabled = !V.aCompleter(s, l, ch).length; });
    if (etat.jour !== aujourdhui()) av.push("Tu regardes le cours du " + O.JOURS[O.jourSemaine(etat.jour)] + " " + O.dateFr(etat.jour) + ".");
    if (etat.config && etat.config.creneaux.length && !H.seancesDuJour(etat.config, etat.jour, etat.classe).length) av.push("Pas de cours prévu ce jour-là pour " + etat.classe + ".");
    if (a.sansEleve.length) av.push("Carte(s) sans élève : " + a.sansEleve.join(", ") + ".");
    if (a.absents.length) av.push("Noté(s) absent(s), mais la carte a voté : " + a.absents.map(nom).join(", ").replace(/\.$/, "") + ".");
    $("avis").textContent = av.join(" "); $("avis").hidden = !av.length;
    // page Scanner : le nombre de présents est repris, il n'est plus à taper
    if (!p.non && etat.jour === aujourdhui()) { var d = new Date(); garder("pilotage.scan.presents", JSON.stringify({ jour: d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(), n: p.present + p.retard })); }
  }
  function afficherEtat() {
    var z = $("etat"), n = etat.attente.length;
    z.textContent = !etat.session ? "Verrouillé" : etat.envoi ? "Envoi…" : etat.erreur ? "À réessayer" : etat.hors ? "Hors ligne" + (n ? " · " + n : "") : n ? "À envoyer · " + n : "Enregistré";
    z.className = "su-etat" + (etat.erreur || etat.hors ? " att" : ""); z.title = etat.erreur || "Envoyer maintenant et relire les votes";
    z.dataset.etat = etat.envoi ? "envoi" : etat.erreur ? "erreur" : etat.hors ? "hors" : n ? "attente" : "ok";
  }

  /* ---------- saisies ---------- */
  // t : après la valeur affichée, même si l'horloge de cet appareil retarde sur celle de l'autre (sinon la saisie serait ignorée).
  function op(id, ch, v) { var a = (vue().e[id] || {})[ch]; return { j: etat.jour, c: etat.classe, e: id, ch: ch, v: v, t: Math.max(Date.now(), a ? a.t + 1 : 0) }; }
  // Enregistre puis propose « Annuler » (les valeurs d'avant, séance comprise, même si l'affichage a changé entre-temps).
  function saisir(ops, texte, plus) {
    var s = vue(), inverse = ops.map(function (o) { return Object.assign({}, o, { v: V.valeur(s, o.e, o.ch), t: o.t + 1 }); });
    ajouter(ops); majTout();
    toast(texte, function () { ajouter(inverse); majTout(); }, plus);
  }
  function toucher(id, ch) {
    var v = V.suivant(ch, V.etat(vue(), id, ch)), t = typeof v === "object" ? "oubli" : v;
    saisir([op(id, ch, v)], nom(id) + " : " + (MOTS[t][2] || MOTS[t][0]) + (ch === "p" ? "" : " (" + CHAMPS[ch] + ")"), t === "oubli" ? id : null);
  }
  function completer(ch) {
    var l = V.aCompleter(vue(), ids(), ch);
    saisir(l.map(function (id) { return op(id, ch, V.NORMAL[ch]); }), l.length + " élève(s) : " + CHAMPS[ch] + " " + MOTS[V.NORMAL[ch]][0]);
  }
  function objets(id, zone) {                                     // ce qui a été oublié : un toucher suffit, facultatif
    var v = V.valeur(vue(), id, "m") || {};
    V.OBJETS.forEach(function (o) {
      var b = bouton(o, "", function () {
        var a = (V.valeur(vue(), id, "m") || {}).oubli || [], k = a.indexOf(o) >= 0;
        ajouter([op(id, "m", { oubli: k ? a.filter(function (x) { return x !== o; }) : a.concat([o]) })]); majTuile(id);
        b.setAttribute("aria-pressed", String(!k)); if (finToast) { clearTimeout(finToast); finToast = setTimeout(cacherToast, 6000); }
      });
      b.dataset.objet = o; b.setAttribute("aria-pressed", String((v.oubli || []).indexOf(o) >= 0)); zone.appendChild(b);
    });
  }
  var finToast = null;
  function cacherToast() { clearTimeout(finToast); finToast = null; $("toast").hidden = true; }
  function toast(texte, annuler, oubli) {
    var z = vider($("toast")); clearTimeout(finToast);
    z.appendChild(el("span", "", texte));
    z.appendChild(bouton("Annuler", "", function () { cacherToast(); annuler(); }, "annuler"));
    if (oubli) objets(oubli, z);
    z.hidden = false; finToast = setTimeout(cacherToast, oubli ? 9000 : 6000);
  }

  /* ---------- fenêtres ---------- */
  var brouillon = null;                                           // texte d'une note pas encore enregistrée
  function feuille(titre) { cacherToast(); brouillon = null; var f = vider($("feuille")); f.appendChild(el("h2", "", titre)); if (!f.open) f.showModal(); return f; }
  function fermer() { brouillon = null; $("feuille").close(); }
  $("feuille").addEventListener("cancel", function (e) { if (brouillon && brouillon() && !confirm("Quitter sans enregistrer la note ?")) e.preventDefault(); });
  function heure() { var l = O.local(Date.now(), fuseau()); return O.p2(l.h) + ":" + O.p2(l.min); }

  // Note disciplinaire ; n : note existante à modifier.
  function note(id, n) {
    var f = feuille(nom(id)), motif = n ? n.motif : null, ch = n ? n.ch : "n:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var c = el("div", "su-choix"), t = el("textarea"), m = el("p", "su-msg"), pied = el("div", "su-pied");
    f.appendChild(el("h3", "", "Note disciplinaire"));
    V.MOTIFS.forEach(function (x) {
      var b = bouton(x, "", function () { motif = x; m.textContent = ""; Array.prototype.forEach.call(c.children, function (k) { k.setAttribute("aria-pressed", String(k === b)); }); });
      b.setAttribute("aria-pressed", String(x === motif)); c.appendChild(b);
    });
    t.id = "note-texte"; t.maxLength = 400; t.value = n ? n.texte : ""; t.placeholder = "Ce qui s'est passé (facultatif si le motif suffit)"; t.setAttribute("aria-label", "Message");
    f.appendChild(c); f.appendChild(t); f.appendChild(m);
    pied.appendChild(bouton("Annuler", "btn discret", fermer));
    pied.appendChild(bouton("Enregistrer", "btn cu", function () {
      var x = t.value.replace(/\s+/g, " ").trim();
      if (!motif && !x) { m.textContent = "Choisis un motif ou écris un message."; m.className = "su-msg err"; return; }
      var v = { motif: motif || "Autre", texte: x, h: n ? n.h : heure() };
      if (n && n.cab && v.motif === n.motif && v.texte === n.texte) v.cab = n.cab;      // texte modifié : à recopier de nouveau
      fermer(); saisir([op(id, ch, v)], nom(id) + " : note enregistrée");
    }, "note-enregistrer"));
    f.appendChild(pied);
    brouillon = function () { return t.value.trim() !== (n ? n.texte : ""); };
  }
  // Tout le relevé d'un élève pour ce cours, avec « non relevé » pour effacer.
  function fiche(id) {
    var f = feuille(nom(id)), s = vue();
    [["p", ["present", "retard", "absent"]], ["d", ["faite", "partielle", "non"]], ["m", ["ok", "oubli"]]].forEach(function (x) {
      var ch = x[0], c = el("div", "su-choix"); f.appendChild(el("h3", "", CHAMPS[ch].charAt(0).toUpperCase() + CHAMPS[ch].slice(1)));
      x[1].concat([null]).forEach(function (v) {
        var b = bouton(v ? MOTS[v][2] || MOTS[v][0] : "non relevé", "", function () {
          ajouter([op(id, ch, v === "oubli" ? { oubli: [] } : v)]); majTout(); fiche(id);
        });
        b.dataset.valeur = ch + ":" + v; b.setAttribute("aria-pressed", String(V.etat(s, id, ch) === v)); c.appendChild(b);
      });
      f.appendChild(c);
      if (ch === "m" && V.etat(s, id, "m") === "oubli") { var o = el("div", "su-choix"); o.style.marginTop = "6px"; objets(id, o); f.appendChild(o); }
    });
    f.appendChild(el("h3", "", "Discipline"));
    var u = el("ul");
    V.notes(s, id).forEach(function (n) {
      var li = el("li", "note"); li.appendChild(el("span", "", O.heureFr(n.h) + " · " + V.ligneNote(n) + (n.cab ? " (dans Cabanga)" : "")));
      li.appendChild(bouton("Modifier", "btn discret", function () { note(id, n); }));
      li.appendChild(bouton("Supprimer", "btn discret", function () { fermer(); saisir([op(id, n.ch, null)], nom(id) + " : note supprimée"); }));
      u.appendChild(li);
    });
    f.appendChild(u); f.appendChild(bouton("Ajouter une note", "btn t", function () { note(id); }));
    var q = V.qcm(s, id);
    f.appendChild(el("h3", "", "QCM votés" + (q.votes ? " · " + q.bons + " / " + q.votes + " au premier vote" : "")));
    if (!q.liste.length) f.appendChild(el("p", "doux", "Aucun vote reçu pour cet élève."));
    var w = el("ul");
    q.liste.forEach(function (x) {
      var li = el("li"); li.appendChild(el("span", "", x.el + (x.ty === "echauffement" ? " (échauffement)" : x.m > 1 ? " (vote " + x.m + ")" : "")));
      li.appendChild(el("span", "su-qcm " + (x.juste ? "ok" : "mi"), x.lettre + (x.juste ? " ✓" : " · bonne réponse " + x.b))); li.lastChild.style.flex = "none"; w.appendChild(li);
    });
    f.appendChild(w);
    var pied = el("div", "su-pied"), pe = el("a", "btn t", "Page de l'élève"); pe.id = "page-eleve"; pe.href = "eleve.html#" + [etat.classe, id].map(encodeURIComponent).join("/");
    pied.appendChild(pe); pied.appendChild(bouton("Fermer", "btn p", fermer, "fermer")); f.appendChild(pied);
  }

  /* ---------- commandes ---------- */
  function aller(jour) { if (!O.dateValide(jour) || jour > aujourdhui()) { $("jour").value = etat.jour; return; } etat.jour = jour; montrer(); }
  function voisin(sens) {
    var c = etat.config, j = c && c.creneaux.length ? H.jourDeCours(c, etat.classe, etat.jour, sens) : null;
    j = j || O.ajouterJours(etat.jour, sens);
    aller(j > aujourdhui() ? aujourdhui() : j);
  }
  $("classe").addEventListener("change", function (e) { etat.classe = e.target.value; montrer(); });
  $("jour").addEventListener("change", function (e) { aller(e.target.value); });
  $("avant").addEventListener("click", function () { voisin(-1); });
  $("apres").addEventListener("click", function () { voisin(1); });
  $("etat").addEventListener("click", function () { etat.erreur = ""; if (etat.session) recevoirVotes().then(envoyer); });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") envoyer();
    else if (etat.session && etat.classe) { recevoirVotes(); if (etat.attente.length) envoyer(); }
  });
  window.addEventListener("online", function () { if (etat.session) { etat.hors = false; envoyer(); recevoirVotes(); } });
  setInterval(function () { if (document.visibilityState === "visible") recevoirVotes(); }, PERIODE_VOTES);
  window.PilotageSuivi = { etat: etat, envoyer: envoyer, recevoirVotes: recevoirVotes };      // pour les tests
  demarrer().then(afficherEtat);
})();
