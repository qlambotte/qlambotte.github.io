/* eleve-ui.js — page élève, face prof (eleve.html), étapes 3 et 6 (récaps PDF) du suivi des élèves. Logique pure : js/eleve.js, js/recap.js.
   Adresse : #<classe> (tableau de la classe), #<classe>/recap (récaps pour les élèves et les parents), #<classe>/<id élève> (synthèse), #<classe>/<id élève>/<id interro> (détail). Jamais de nom.
   - Lit : eleves/classes.json, eleves/suivi/AAAA-MM.json (année scolaire), eleves/interros*.json, eleves/tickets/ (image à la demande), et le journal (✓) du dépôt et de l'appareil.
     Les saisies de la page Suivi encore en attente sur cet appareil sont ajoutées à l'affichage.
   - Écrit seulement, dans le fichier du mois : note « recopiée dans Cabanga » et cours « rattrapé ». Réseau obligatoire.
   - Le journal (aucun nom) est gardé sur l'appareil dans pilotage.eleve.journal ; les données d'élèves ne le sont pas. Texte par textContent. */
(function () {
  "use strict";
  var K = window.TypwebCoffre, E = window.TypwebEleves, V = window.TypwebSuivi, R = window.TypwebReport, L = window.TypwebEleve, T = window.TypwebTicket, RC = window.TypwebRecap, RP = window.TypwebRecapPdf, Pi = window.Pilotage, O = Pi.outils;
  var CLE_JOURNAL = "pilotage.eleve.journal", CLE_CLASSE = "pilotage.suivi.classe", CLE_ATTENTE = "pilotage.suivi.attente", COURS = 8;
  var etat = { session: null, classes: null, config: null, carte: null, mois: {}, attente: [], interros: null, tickets: null, images: {}, ouverts: {}, ev: null, index: {}, lectures: {}, exclus: {}, depuis: "", copie: {}, erreurs: {} };

  /* ---------- petits outils ---------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function bouton(txt, cls, f, id) { var b = el("button", cls || "btn", txt); b.type = "button"; if (id) b.id = id; b.addEventListener("click", f); return b; }
  function lien(txt, cls, href, id) { var a = el("a", cls, txt); a.href = href; if (id) a.id = id; return a; }
  function lire(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lireJson(k) { try { return JSON.parse(lire(k) || "null"); } catch (e) { return null; } }
  function garder(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* stockage plein : la page relira au prochain passage */ } }
  function fuseau() { return (etat.config && etat.config.fuseau) || O.FUSEAU; }
  function aujourdhui() { return O.jourDe(Date.now(), fuseau()); }
  function dateLongue(j) { return O.JOURS[O.jourSemaine(j)].slice(0, 3) + ". " + O.dateFr(j); }
  function dateAn(j) { return O.dateFr(j) + "/" + j.slice(0, 4); }
  function pluriel(n, mot) { return n + " " + mot + (n > 1 ? "s" : ""); }
  function dire(t, genre) { $("message").textContent = t || ""; $("message").className = "pe-msg" + (genre ? " " + genre : ""); $("message").hidden = !t; }

  /* ---------- synchronisation : le journal est lu pour cette page seule, sans toucher à l'état du pilotage (comme suivi-ui.js) ---------- */
  var recus = [], jl = null;
  function journalGarde() {
    var g = lireJson(CLE_JOURNAL), d = (lireJson("typweb.sync.v1") || {}).depot || "";
    return g && g.depot === d && Array.isArray(g.ev) ? g : { depot: d, lots: {}, etag: "", ev: [] };
  }
  var stockage = {
    getItem: function (k) {
      if (k === "typweb.sync.v1") {
        var r = lireJson(k) || {}; jl = jl || journalGarde();
        return JSON.stringify({ v: 1, appareil: r.appareil, depot: r.depot, branche: r.branche, intervalle: r.intervalle, lots: jl.lots, etag: jl.etag, ids: [] });
      }
      if (k === "typweb.prof.v1" || k === "typweb.sync.lot") return null;
      return lire(k === "typweb.sync.verrou" ? "pilotage.eleve.verrou" : k);
    },
    setItem: function (k, v) {
      if (k === "typweb.sync.v1") { var j = JSON.parse(v); jl = Object.assign({}, jl || journalGarde(), { lots: j.lots, etag: j.etag }); }
      else if (k === "typweb.sync.verrou") localStorage.setItem("pilotage.eleve.verrou", v);
      else if (k === "typweb.sync.config") localStorage.setItem(k, v);
    },
    removeItem: function (k) { if (k === "typweb.sync.verrou") localStorage.removeItem("pilotage.eleve.verrou"); }
  };
  var S = null;
  try {
    S = window.TypwebSync.creer({ stockage: stockage, P: { version: 2, evenements: function () { return []; },
      importer: function (o) { recus = recus.concat(o.ev); return { ok: true, ajoutes: o.ev.length, ignores: 0 }; } } });
  } catch (e) { S = null; }
  function utile(e) { return e && (e.a === "vu" || e.a === "annule" || e.a === "devoir"); }
  async function lireJournal() {
    delete etat.erreurs.journal;
    try { await S.recevoir(); } catch (e) { etat.erreurs.journal = e.message; }      // lecture partielle : les lots lus comptent
    jl = jl || journalGarde();
    var ids = {}; jl.ev.forEach(function (e) { ids[e.id] = 1; });
    function ajout(l) { return l.filter(function (e) { return utile(e) && !ids[e.id] && (ids[e.id] = 1); }); }
    jl.ev = jl.ev.concat(ajout(recus)); recus = [];
    garder(CLE_JOURNAL, JSON.stringify(jl));
    etat.ev = jl.ev.concat(ajout((lireJson("typweb.prof.v1") || {}).ev || []));      // ✓ de cet appareil pas encore envoyés
  }

  /* ---------- fichiers chiffrés ---------- */
  async function lireFichier(chemin) {
    var r = await S.lireFichierSha(chemin);
    return r ? { objet: await K.dechiffrer(etat.session, chemin, r.texte), sha: r.sha } : { objet: null, sha: null };
  }
  var vues = window.TypwebInterroVue.creer({ lire: lireFichier });
  async function lireMois(mo) {
    var l = await lireFichier(V.chemin(mo));
    etat.mois[mo] = { objet: l.objet ? V.valider(l.objet, mo) : null, sha: l.sha };
  }
  async function lireSuivi() {
    var t = lire(CLE_ATTENTE);
    etat.attente = [];
    if (t) { try { etat.attente = await K.dechiffrer(etat.session, "eleves/suivi/attente", t); } catch (e) { /* file d'une autre clé */ } }
    await Promise.all(L.moisEntre(L.debutAnnee(aujourdhui()), aujourdhui()).map(lireMois));
  }
  async function lireInterros() {
    delete etat.erreurs.interros;
    try {
      var i = (await lireFichier("eleves/interros.json")).objet;
      etat.interros = (await Promise.all(((i && i.interros) || []).map(async function (f) { return { fiche: f, objet: (await lireFichier("eleves/interros/" + f.id + ".json")).objet }; })))
        .filter(function (x) { return x.objet; });
    } catch (e) { etat.erreurs.interros = e.message; }
  }
  async function lireTickets() {
    delete etat.erreurs.tickets;
    try {
      etat.tickets = await Promise.all(L.moisEntre(L.debutAnnee(aujourdhui()), aujourdhui()).map(async function (mo) {
        var o = (await lireFichier(T.chemin(mo))).objet; return o && T.valider(o, mo);
      }));
    } catch (e) { etat.erreurs.tickets = e.message; }
  }
  // Objet affiché : le dépôt, plus les saisies en attente de cet appareil.
  function objets() {
    return Object.keys(etat.mois).sort().map(function (mo) {
      var ops = etat.attente.filter(function (op) { return V.mois(op.j) === mo; }), o = etat.mois[mo].objet;
      if (!ops.length) return o;
      o = o ? JSON.parse(JSON.stringify(o)) : V.vide(mo); V.appliquerTout(o, ops); return o;
    });
  }
  // modifier(objet) change l'objet en place, ou rend false pour renoncer ; refait après relecture si un autre appareil a écrit.
  async function ecrireMois(jour, modifier) {
    var mo = V.mois(jour);
    for (var essai = 0; ; essai++) {
      var m = etat.mois[mo], o = m.objet ? JSON.parse(JSON.stringify(m.objet)) : V.vide(mo);
      if (modifier(o) === false) return false;
      try {
        var r = await S.ecrireFichier(V.chemin(mo), await K.chiffrer(etat.session, V.chemin(mo), o), { sha: m.sha, message: "Données des élèves : suivi" });
        etat.mois[mo] = { objet: o, sha: r.sha };
        return true;
      } catch (e) {
        if (e.code !== "conflit" || essai >= 3) throw e;
        await lireMois(mo);
      }
    }
  }
  var file = Promise.resolve();                                    // une écriture à la fois
  function enregistrer(jour, modifier, perdu) {
    dire("Enregistrement…");
    file = file.then(async function () {
      try {
        if (await ecrireMois(jour, modifier)) dire(""); else dire(perdu, "err");
      } catch (e) { dire("Pas enregistré : " + e.message, "err"); }
      rendre(true);
    });
    return file;
  }

  /* ---------- configuration et index des cours ---------- */
  async function lireConfig() {
    var C = Pi.config, v = null;
    try { var t = S.configLocale() || (await S.configDepot()).texte; v = t && C.valider(t); } catch (e) { v = null; }
    try { if (!v || !v.ok) v = C.valider(await (await fetch("config.json", { cache: "no-cache" })).text()); } catch (e) { v = null; }
    etat.config = v && v.ok ? v.config : null;
    etat.carte = await C.chargerCarte();
  }
  function cours(uaa) {                                            // { titre, url de l'index }
    var c = etat.carte && etat.carte.carte.cours[uaa], k = null;
    if (c && c.chemin) return { titre: c.titre || uaa, index: new URL(c.chemin + "index.json", etat.carte.base).href };
    ((etat.config || {}).classes || []).forEach(function (x) { (x.cours || []).forEach(function (y) { if (y.uaa === uaa) k = k || y; }); });
    return k ? { titre: k.titre || uaa, index: Pi.config.adresse(k, k.index || "index.json") } : null;
  }
  function titreUaa(u) { var c = cours(u); return c ? c.titre : u; }
  function chargerIndex(uaas) {
    uaas.forEach(function (u) {
      if (etat.index[u] !== undefined) return;
      var c = cours(u); etat.index[u] = null;                      // null : demandé, pas (encore) là
      if (c) etat.lectures[u] = Pi.donnees.chargerJson(c.index).then(function (r) { etat.index[u] = Pi.indexcours.creer(r.json); }, function () {}).then(function () { delete etat.lectures[u]; rendre(true); });
    });
  }

  /* ---------- démarrage ---------- */
  function carte(titre, droite, id) {
    var c = el("section", "carte"), t = el("div", "pe-titre"); if (id) c.id = id;
    t.appendChild(el("h2", "", titre)); if (droite) t.appendChild(el("span", "pe-droite", droite)); c.appendChild(t); return c;
  }
  function arret(texte, l, href) {
    vider($("page")); $("choix").hidden = true; var c = carte("Page élève"); c.appendChild(el("p", "", texte)); if (l) c.appendChild(lien(l, "btn cu", href)); $("page").appendChild(c);
  }
  async function demarrer() {
    vider($("page")); $("choix").hidden = true;
    if (!S || !S.lireFichierSha || !S.estConfigure()) return arret("La synchronisation n'est pas configurée sur cet appareil.", "Ouvrir les réglages", "index.html#reglages");
    var c = carte("Déverrouiller les données");
    if (S.infos().verrouille) { $("page").appendChild(c); return window.TypwebOuverture.jeton({ zone: c, sync: S, prefixe: "pe", ouvert: demarrer }); }
    try {
      dire("Lecture…");
      var rc = await S.lireFichierSha(K.CHEMIN);
      if (!rc) { dire(""); return arret("La clé des données n'existe pas encore : crée-la sur la page Élèves, puis importe tes classes.", "Ouvrir la page Élèves", "eleves.html"); }
      if (!etat.session) etat.session = await K.reprendre(K.lire(rc.texte).id);
      if (!etat.session) {
        dire(""); $("page").appendChild(c);
        return window.TypwebOuverture.coffre({ zone: c, coffre: K.lire(rc.texte), prefixe: "pe", ouvert: function (s) { etat.session = s; return demarrer(); } });
      }
      var l = await lireFichier(E.CHEMIN);
      if (!l.objet || !Object.keys(l.objet.classes).length) { dire(""); return arret("Aucune classe importée.", "Ouvrir la page Élèves", "eleves.html"); }
      etat.classes = E.valider(l.objet);
      await Promise.all([lireSuivi(), lireConfig()]);
    } catch (e) { dire(""); return arret("Lecture impossible : " + e.message + " Cette page a besoin du réseau."); }
    dire(""); $("choix").hidden = false; $("depuis").min = L.debutAnnee(aujourdhui()); $("depuis").max = aujourdhui();
    rendre();
    lireInterros().then(function () { rendre(true); });
    lireTickets().then(function () { rendre(true); });
    lireJournal().then(function () { rendre(true); });
  }

  /* ---------- ce qui est affiché ---------- */
  function codes() { return Object.keys(etat.classes.classes).sort(); }
  function route() {
    var h = location.hash.slice(1).split("/").map(function (x) { try { return decodeURIComponent(x); } catch (e) { return ""; } }), cs = codes();
    var c = cs.indexOf(h[0]) >= 0 ? h[0] : cs.indexOf(lire(CLE_CLASSE)) >= 0 ? lire(CLE_CLASSE) : cs[0], e = h[0] === c ? fiche(c, h[1]) : null;
    return { classe: c, id: e ? e.id : null, interro: e && h[2] ? h[2] : null, recap: h[0] === c && h[1] === "recap" };
  }
  function vers(c, id, i) { return "#" + [c, id, i].filter(Boolean).map(encodeURIComponent).join("/"); }
  function fiche(c, id) { return etat.classes.classes[c].eleves.filter(function (e) { return e.id === id; })[0] || null; }
  function eleves(c) { return E.presents(etat.classes, c).slice().sort(function (a, b) { return complet(a).localeCompare(complet(b), "fr"); }); }
  function complet(e) { return e.nom + " " + e.prenom; }
  function du() { var d = L.debutAnnee(aujourdhui()); return etat.depuis > d ? etat.depuis : d; }
  function ses(c) { return L.seances(objets(), c, du(), aujourdhui()); }
  function ids(c) { return etat.classes.classes[c].eleves.map(function (e) { return e.id; }); }
  function resultats(c, id) { return L.interros(etat.interros || [], c, id, du(), aujourdhui()); }
  function periode() { return etat.depuis ? "depuis le " + dateAn(etat.depuis) : "année " + du().slice(0, 4) + "-" + (+du().slice(0, 4) + 1); }

  // enPlace : mêmes données relues ou complétées ; le détail d'une interro déjà affiché n'est pas refait (énoncé, copie ouverts).
  var affiche = "";
  function rendre(enPlace) {
    if (!etat.classes || $("choix").hidden) return;
    var r = route(), cle = JSON.stringify(r) + etat.depuis + (r.interro ? !!etat.interros + (etat.erreurs.interros || "") : "");
    if (enPlace && r.interro && cle === affiche) return;
    affiche = cle; garder(CLE_CLASSE, r.classe);
    commandes(r); vider($("page"));
    if (r.recap) vueRecap(r.classe); else if (!r.id) vueClasse(r.classe); else if (r.interro) vueInterro(r); else vueEleve(r);
    if (!enPlace) window.scrollTo(0, 0);
  }
  function options(s, l, v) { vider(s); l.forEach(function (x) { var o = el("option", "", x[1]); o.value = x[0]; s.appendChild(o); }); s.value = v; }
  function commandes(r) {
    var es = eleves(r.classe), e = r.id && fiche(r.classe, r.id), k = es.map(function (x) { return x.id; }).indexOf(r.id);
    options($("classe"), codes().map(function (c) { return [c, c]; }), r.classe);
    options($("eleve"), [["", "Toute la classe"]].concat(es.map(function (x) { return [x.id, complet(x)]; }), e && e.parti ? [[e.id, complet(e) + " (parti)"]] : []), r.id || "");
    [["avant", k - 1], ["apres", k < 0 ? 0 : k + 1]].forEach(function (x) { var v = es[x[1]], b = $(x[0]); b.disabled = !v; b.title = v ? complet(v) : ""; b.onclick = v ? function () { location.hash = vers(r.classe, v.id, r.interro); } : null; });
    $("depuis").value = etat.depuis; $("annee").hidden = !etat.depuis;
    $("nom").textContent = e ? e.prenom + " " + e.nom : "Classe " + r.classe;
    $("sous").textContent = e ? r.classe + " · carte " + e.numero + (e.parti ? " · parti le " + dateAn(e.parti) : "") + " · " + periode() : pluriel(es.length, "élève") + " · " + periode();
    $("fiche-pdf").textContent = e ? "Fiche conseil de classe (PDF)" : "Fiches de la classe (PDF)";
    $("fiche-pdf").disabled = !etat.interros; $("fiche-pdf").hidden = !!r.interro || r.recap;
    $("recap").hidden = !!r.interro || r.recap; $("recap").textContent = e ? "Récap élève et parents (PDF)" : "Récaps élèves et parents…"; $("recap").disabled = !!e && !recapPret(r.classe, [e]);
    $("recap").onclick = function () { if (e) telechargerRecaps(r.classe, [e], false); else location.hash = vers(r.classe, "recap"); };
    $("fiche-pdf").onclick = function () { imprimer(r.classe, e ? [e] : es); };
  }

  /* ---------- la classe ---------- */
  function vueClasse(c) {
    var s = ses(c), t = el("table", "pe-tab"), h = el("tr"), z = carte("Les élèves de " + c, "touche un élève"), d = el("div", "pe-defile"), reste = [];
    ["Élève", "Absences", "Retards", "Prépas", "Oublis", "Notes", "QCM", "Non acquis"].forEach(function (x, i) { h.appendChild(el("th", i && i < 7 ? "n" : "", x)); }); t.appendChild(h); t.id = "tableau";
    eleves(c).forEach(function (e) {
      var b = L.bilan(s, e.id), tr = el("tr"), n = el("td"), nac = L.remediation(resultats(c, e.id));
      n.appendChild(lien(complet(e), "", vers(c, e.id))); tr.appendChild(n);
      [b.absent, b.retard, b.prepas ? b.faite + "/" + b.prepas : "—", b.oublis, b.notes.length + (b.aRecopier ? " (" + b.aRecopier + " à recopier)" : ""), L.pourcent(b.bons, b.votes)].forEach(function (x) { tr.appendChild(el("td", "n", String(x))); });
      tr.appendChild(el("td", "", etat.interros ? nac.map(function (x) { return x.uaa + " : " + x.objectifs.join(", "); }).join(" · ") || "—" : "…"));
      t.appendChild(tr);
      b.notes.forEach(function (x) { if (!x.cab) reste.push([e, x]); });
    });
    d.appendChild(t); z.appendChild(d); if (etat.erreurs.interros) z.appendChild(el("p", "pe-msg err", "Interros non lues : " + etat.erreurs.interros)); $("page").appendChild(z);
    var q = carte("Notes à recopier dans Cabanga", pluriel(reste.length, "note"), "cabanga");
    if (!reste.length) q.appendChild(el("p", "doux", "Rien à recopier."));
    reste.sort(function (a, b) { return a[1].jour < b[1].jour ? -1 : a[1].jour > b[1].jour ? 1 : 0; }).forEach(function (x) { q.appendChild(ligneNote(c, x[0].id, x[1], complet(x[0]))); });
    $("page").appendChild(q);
  }

  /* ---------- notes disciplinaires ---------- */
  function presse(texte) {
    function repli() {
      var t = el("textarea"); t.value = texte; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; } t.remove(); if (!ok) throw new Error("copie refusée");
    }
    return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(texte).catch(repli) : Promise.resolve().then(repli);
  }
  function ligneNote(c, id, n, nom) {
    var l = el("div", "pe-note"), k = n.jour + id + n.ch, z = el("span", "pe-actions");
    l.appendChild(el("span", "pe-date", dateLongue(n.jour) + " " + O.heureFr(n.h)));
    var t = el("span", "pe-texte"); if (nom) t.appendChild(el("b", "", nom)); t.appendChild(el("span", "ligne", L.ligneCabanga(n))); l.appendChild(t);
    function marquer(v) {
      return function () {
        Array.prototype.forEach.call(z.children, function (b) { b.disabled = true; });
        enregistrer(n.jour, function (o) {                          // d'abord la saisie de cette note encore en attente sur l'appareil
          V.appliquerTout(o, etat.attente.filter(function (x) { return x.j === n.jour && x.c === c && x.e === id && x.ch === n.ch; }));
          return L.recopier(o, c, id, n, v ? aujourdhui() : null, Date.now());
        },
          "Cette note a été modifiée ou supprimée sur un autre appareil : vérifie-la avant de la recopier.");
      };
    }
    if (n.cab) { z.appendChild(el("span", "pe-fait", "dans Cabanga ✓")); z.appendChild(bouton("Annuler", "btn discret", marquer(false))); }
    else {
      var b = bouton(etat.copie[k] ? "Copié ✓" : "Copier", "btn " + (etat.copie[k] ? "t" : "p"), function () {
        presse(L.ligneCabanga(n)).then(function () { etat.copie[k] = 1; b.textContent = "Copié ✓"; b.className = "btn t"; f.className = "btn cu"; dire("Copié : colle dans Cabanga, puis touche « Recopié »."); },
          function () { dire("Copie refusée par le navigateur : sélectionne le texte à la main.", "err"); });
      });
      var f = bouton("Recopié", "btn " + (etat.copie[k] ? "cu" : "t"), marquer(true)); b.dataset.action = "copier"; f.dataset.action = "recopie";
      z.appendChild(b); z.appendChild(f);
    }
    l.appendChild(z); return l;
  }

  /* ---------- un élève ---------- */
  function chiffres(b, cl) {
    var o = Object.keys(b.objets).map(function (x) { return x + (b.objets[x] > 1 ? " ×" + b.objets[x] : ""); }).join(", ");
    return [
      ["Présence", b.releves ? (b.present + b.retard) + " / " + b.releves : "—", pluriel(b.absent, "absence") + ", " + pluriel(b.retard, "retard"), ""],
      ["Préparations", b.prepas ? b.faite + " / " + b.prepas : "—", b.non + " pas faite" + (b.non > 1 ? "s" : "") + ", " + b.partielle + " en partie", b.non + b.partielle ? "mi" : ""],
      ["Matériel", pluriel(b.oublis, "oubli"), o || (b.oublis ? "objet non précisé" : "rien à signaler"), b.oublis ? "mi" : ""],
      ["Discipline", pluriel(b.notes.length, "note"), b.aRecopier ? "dont " + b.aRecopier + " à recopier" : b.notes.length ? "tout est dans Cabanga" : "rien à signaler", b.notes.length ? "ko" : ""],
      ["QCM (1er vote)", L.pourcent(b.bons, b.votes), (b.votes ? b.bons + " sur " + b.votes + " · " : "") + "classe : " + L.pourcent(cl.bons, cl.votes), ""]
    ];
  }
  var MOTS = { present: ["présent", "ok"], retard: ["retard", "mi"], absent: ["absent", "ko"], faite: ["faite", "ok"], partielle: ["½", "mi"], non: ["pas faite", "ko"], ok: ["OK", "ok"], oubli: ["oubli", "mi"] };
  function puces(is) {
    var z = el("span", "pe-puces");
    is.forEach(function (o) { z.appendChild(el("span", "pe-puce " + (o.acquis === null ? "" : o.acquis ? "ok" : "ko"), o.objectif + (o.acquis === null ? " non mesuré" : o.acquis ? " ✓" : " ✗"))); });
    return z;
  }
  function vueEleve(r) {
    var s = ses(r.classe), b = L.bilan(s, r.id), e = fiche(r.classe, r.id), g = el("div", "pe-colonnes"), a = el("div", "pe-col"), d = el("div", "pe-col"), k = el("div", "pe-kpis");
    chiffres(b, L.qcmClasse(s, ids(r.classe))).forEach(function (x) { var c = el("div", "pe-kpi"); c.appendChild(el("span", "lab", x[0])); c.appendChild(el("span", "val " + x[3], x[1])); c.appendChild(el("span", "sub", x[2])); k.appendChild(c); });
    $("page").appendChild(k);
    a.appendChild(carteNotes(r, b)); a.appendChild(carteCours(r, s)); d.appendChild(carteInterros(r)); d.appendChild(carteManque(r, s, e)); d.appendChild(carteAutonomie(r));
    g.appendChild(a); g.appendChild(d); $("page").appendChild(g);
  }
  function carteNotes(r, b) {
    var c = carte("Notes disciplinaires · à recopier dans Cabanga", b.aRecopier ? b.aRecopier + " à recopier" : "", "cabanga");
    if (!b.notes.length) c.appendChild(el("p", "doux", "Aucune note."));
    b.notes.forEach(function (n) { c.appendChild(ligneNote(r.classe, r.id, n)); });
    return c;
  }
  function carteCours(r, s) {
    var c = carte("Les " + COURS + " derniers cours", "touche une date pour corriger", "derniers"), t = el("table", "pe-tab pe-cours"), h = el("tr");
    if (!s.length) { c.appendChild(el("p", "doux", "Aucun cours relevé.")); return c; }
    ["", "présence", "prépa", "matériel", "discipline", "QCM"].forEach(function (x) { h.appendChild(el("th", "", x)); }); t.appendChild(h);
    s.slice(-COURS).reverse().forEach(function (x) {
      var tr = el("tr"), td = el("td"), n = V.notes(x.s, r.id).length, q = V.qcm(x.s, r.id), m = V.valeur(x.s, r.id, "m");
      td.appendChild(lien(dateLongue(x.jour), "", "suivi.html?" + new URLSearchParams({ classe: r.classe, jour: x.jour }))); tr.appendChild(td);
      ["p", "d", "m"].forEach(function (ch) {
        var w = MOTS[V.etat(x.s, r.id, ch)] || ["—", ""], z = el("td"); z.appendChild(el("span", "pe-etat " + w[1], ch === "m" && m && m.oubli && m.oubli.length ? m.oubli.join(", ") : w[0])); tr.appendChild(z);
      });
      var z = el("td"); z.appendChild(el("span", "pe-etat" + (n ? " ko" : ""), n ? pluriel(n, "note") : "—")); tr.appendChild(z);
      tr.appendChild(el("td", "", q.votes ? q.bons + "/" + q.votes : "—")); t.appendChild(tr);
    });
    var f = el("div", "pe-defile"); f.appendChild(t); c.appendChild(f); return c;
  }
  function carteInterros(r) {
    var is = resultats(r.classe, r.id), c = carte("Interros" + (etat.interros ? " · " + is.length : ""), is.length ? "touche une interro pour le détail" : "", "interros");
    if (etat.erreurs.interros) c.appendChild(el("p", "pe-msg err", "Interros non lues : " + etat.erreurs.interros));
    else if (!etat.interros) c.appendChild(el("p", "doux", "Lecture…"));
    else if (!is.length) c.appendChild(el("p", "doux", "Aucun résultat enregistré."));
    is.forEach(function (i) {
      var a = lien("", "pe-interro", vers(r.classe, r.id, i.fiche.id)), h = el("span", "haut");
      h.appendChild(el("span", "pe-date", O.dateFr(i.fiche.jour))); h.appendChild(el("b", "", i.fiche.titre)); h.appendChild(el("b", "n", R.fr(i.total.points) + " / " + R.fr(i.total.max) + (i.total.complet ? "" : " (incomplet)"))); h.appendChild(el("span", "", "›"));
      a.appendChild(h); a.appendChild(puces(i.objectifs)); c.appendChild(a);
    });
    var m = L.remediation(is);
    if (m.length) { var p = el("p", "pe-remed", "→ À retravailler (remédiation de juin) : " + m.map(function (x) { return titreUaa(x.uaa) + " : " + x.objectifs.join(", "); }).join(" ; ")); p.id = "remediation"; c.appendChild(p); }
    return c;
  }
  function carteManque(r, s, e) {
    var l = L.absences(s, r.id), c = carte(e.prenom + " a manqué", l.length ? pluriel(l.length, "cours") : "", "manque");
    if (l.length) c.querySelector(".pe-droite").textContent = l.length + " cours";
    if (!l.length) c.appendChild(el("p", "doux", "Aucune absence relevée."));
    if (etat.erreurs.journal) c.appendChild(el("p", "pe-msg err", "Journal lu en partie : " + etat.erreurs.journal));
    if (etat.ev) chargerIndex([].concat.apply([], l.map(function (x) { return L.uaasDuJour(etat.ev, r.classe, x.jour, fuseau()); })));
    l.forEach(function (x) {
      var z = el("div", "pe-manque"), t = el("div", "pe-texte"), ma = etat.ev ? L.matiere(etat.ev, r.classe, x.jour, fuseau(), etat.index) : null;
      z.appendChild(el("span", "pe-date", dateLongue(x.jour)));
      if (!ma) t.appendChild(el("p", "doux", "Lecture du journal…"));
      else if (!ma.length) t.appendChild(el("p", "doux", "Aucun élément coché ✓ ce jour-là."));
      else ma.forEach(function (u) {
        t.appendChild(el("b", "", titreUaa(u.uaa))); u.lignes.forEach(function (w) { t.appendChild(el("p", "", w)); });
        if (u.devoirs.length) t.appendChild(el("p", "", "Devoirs : " + (u.devoirs.length > 1 ? "exos " : "exo ") + u.devoirs.join(", ")));
        if (u.autres) t.appendChild(el("p", "doux", u.autres + " élément(s) coché(s) introuvable(s) dans le cours (cours hors ligne ou modifié)."));
      });
      z.appendChild(t);
      var b = bouton(x.rattrape ? "rattrapé ✓" : "à rattraper", "btn " + (x.rattrape ? "pe-ok" : "t"), function () {
        b.disabled = true;
        enregistrer(x.jour, function (o) {
          var a = ((V.seance(o, r.classe, x.jour).e[r.id]) || {}).r;
          V.appliquer(o, { j: x.jour, c: r.classe, e: r.id, ch: "r", v: x.rattrape ? null : true, t: Math.max(Date.now(), a ? a.t + 1 : 0) });
        });
      });
      b.setAttribute("aria-pressed", String(x.rattrape)); b.dataset.rattrape = x.jour; z.appendChild(b); c.appendChild(z);
    });
    return c;
  }

  /* ---------- autonomie : tickets de sortie ---------- */
  function carteAutonomie(r) {
    var l = etat.tickets ? T.deLEleve(etat.tickets, r.classe, r.id, du(), aujourdhui()) : [], b = L.autonomie(l), c = carte("Autonomie", l.length ? pluriel(l.length, "ticket") + " de sortie" : "", "autonomie");
    if (etat.erreurs.tickets) c.appendChild(el("p", "pe-msg err", "Tickets non lus : " + etat.erreurs.tickets));
    else if (!etat.tickets) c.appendChild(el("p", "doux", "Lecture…"));
    else if (!b) c.appendChild(el("p", "doux", "Aucun ticket de sortie."));
    if (b) {
      var p = el("p", ""); p.id = "bilan-autonomie"; p.appendChild(el("b", "", (b.uaa ? titreUaa(b.uaa) + ", ch. " + b.ch : "Ch. " + b.ch) + " : arrivé(e) à " + b.section));
      p.appendChild(document.createTextNode(" · fini : " + b.fini + " · autoévaluation : " + b.ae + (b.cours > 1 ? " · " + b.cours + " cours dans cette section" : "") + (b.bloque === "" ? "" : b.bloque ? " · bloque sur «\u00a0" + b.bloque + "\u00a0»" : " · dit où ça bloque : voir le ticket"))); c.appendChild(p);
      if (b.nonSignes) c.appendChild(el("p", "pe-remed", pluriel(b.nonSignes, "ticket") + " sans signature"));
    }
    l.forEach(function (x) {
      var z = el("div", "pe-manque"), t = el("div", "pe-texte"), v = x.v; z.appendChild(el("span", "pe-date", dateLongue(x.jour)));
      t.appendChild(el("b", "", T.texteSection(v.s))); t.appendChild(el("span", "doux", "fini : " + T.texteFini(v.fini) + " · autoéval. " + T.texteAe(v.ae) + (v.sig ? "" : " · pas signé")));
      if (v.bt) t.appendChild(el("span", "", "bloque sur «\u00a0" + v.bt + "\u00a0»")); z.appendChild(t);
      var a = el("span", "pe-actions");
      if (v.img) { var k = x.jour + r.id, bt = bouton(etat.ouverts[k] ? "Fermer" : "Voir", "btn t", function () { etat.ouverts[k] = !etat.ouverts[k]; rendre(true); }); bt.dataset.ticket = x.jour; bt.setAttribute("aria-expanded", String(!!etat.ouverts[k])); a.appendChild(bt); }
      var co = lien("Corriger", "btn discret", "tickets.html" + vers(r.classe, x.jour, r.id)); co.dataset.corriger = x.jour; a.appendChild(co); z.appendChild(a); c.appendChild(z);
      if (v.img && etat.ouverts[k]) { var vue = el("div", "pe-vue"); c.appendChild(vue); voirTicket(vue, v.img, r.id); }
    });
    return c;
  }
  async function voirTicket(vue, img, id) {
    var m = el("p", "pe-msg", "Ticket…"); vue.appendChild(m);
    try {
      var o = await (etat.images[img] = etat.images[img] || lireFichier(T.cheminImages(img))), src = o.objet && o.objet.images[id];
      if (!src) throw new Error("Image introuvable dans le dépôt.");
      m.remove(); var i = el("img"); i.alt = "Ticket de sortie scanné"; i.src = src; vue.appendChild(i);
    } catch (e) { delete etat.images[img]; m.textContent = e.message; m.className = "pe-msg err"; }
  }

  /* ---------- détail d'une interro ---------- */
  function vueInterro(r) {
    var e = fiche(r.classe, r.id), p = $("page"), nav = el("div", "in-ligne"); p.appendChild(nav);
    nav.appendChild(lien("← " + e.prenom + " " + e.nom, "btn p", vers(r.classe, r.id), "retour-eleve"));
    if (etat.erreurs.interros) return p.appendChild(el("p", "pe-msg err", "Interros non lues : " + etat.erreurs.interros));
    if (!etat.interros) return p.appendChild(el("p", "doux", "Lecture…"));
    var f = etat.interros.filter(function (x) { return x.fiche.id === r.interro; })[0], i = f && L.interros([f], r.classe, r.id, "0000", "9999")[0];
    if (!f) return p.appendChild(el("p", "", "Interro introuvable."));
    nav.appendChild(lien(i ? "Corriger une valeur" : "Saisir le résultat", "btn t", "interros.html" + vers(r.interro, r.classe, r.id), "corriger"));
    var c = carte(f.fiche.titre, i ? "version " + (i.r.valeurs.version || "?") + " · " + dateAn(f.fiche.jour) + (i.r.source === "scan" ? " · scannée" : " · saisie à la main") : dateAn(f.fiche.jour), "bilan-interro");
    p.appendChild(c);
    if (!i) { c.appendChild(el("p", "", "Pas de résultat pour cet élève.")); return; }
    c.appendChild(el("p", "pe-total", R.fr(i.total.points) + " / " + R.fr(i.total.max) + (i.total.complet ? "" : " (incomplet)")));
    var g = el("div", "pe-colonnes"), a = el("div", "pe-col"), d = el("div", "pe-col"), o = f.objet;
    i.competences.forEach(function (x) {
      var l = el("div", "pe-comp"), b = el("span", "barre"), j = el("span"); j.style.width = Math.round(100 * x.points / x.max) + "%"; b.appendChild(j);
      l.appendChild(el("b", "", x.comp)); l.appendChild(b); l.appendChild(el("span", "n", R.fr(x.points) + " / " + R.fr(x.max))); c.appendChild(l);
    });
    var ob = el("div", "pe-puces");
    i.objectifs.forEach(function (x) { ob.appendChild(el("span", "pe-puce " + (x.acquis === null ? "" : x.acquis ? "ok" : "ko"), x.objectif + (x.acquis === null ? " non mesuré" : (x.acquis ? " acquis " : " non acquis ") + R.fr(x.points) + "/" + R.fr(x.max)))); });
    c.appendChild(ob);
    if (o.modele.qcm !== "eleve") c.appendChild(el("p", "doux", "Acquis : 60 % des points de l'objectif, sur les questions écrites seulement (le nombre de QCM justes ne dit pas lesquels le sont)."));
    var q = carte("Questions", "touche une question : son énoncé" + (i.r.copie ? " et la copie" : ""), "questions"), vue = el("div", "pe-vue"); vue.id = "vue";
    var cop = carte("Copie scannée", "", "copie"), ouverte = null;
    o.modele.lignes.forEach(function (l) {
      if (l.genre === "version") return;
      var b = bouton("", "pe-question", function () {
        if (ouverte) ouverte.setAttribute("aria-expanded", "false");
        if (ouverte === b) { ouverte = null; vue.remove(); return; }
        ouverte = b; b.setAttribute("aria-expanded", "true"); b.after(vue); vues.voirEnonce(vue, o, l, i.r.valeurs.version);
        if (i.r.copie) vues.voirCopie(zc, o, i.r, l);
      }), v = R.points(o.modele, l, i.r.valeurs);
      b.dataset.question = l.id; b.setAttribute("aria-expanded", "false");
      b.appendChild(el("b", "", l.nom)); b.appendChild(el("span", "", l.detail || "")); b.appendChild(el("b", "n", (v === null ? "—" : R.fr(v)) + " / " + R.fr(l.max))); q.appendChild(b);
    });
    var zc = el("div", "pe-vue"); zc.id = "vue-copie"; cop.appendChild(zc);
    if (i.r.copie) vues.voirCopie(zc, o, i.r, null); else zc.appendChild(el("p", "doux", "Pas de copie scannée pour cet élève."));
    a.appendChild(q); d.appendChild(cop); g.appendChild(a); g.appendChild(d); p.appendChild(g);
  }

  /* ---------- fiche pour le conseil de classe : une page A4 par élève, imprimée par le navigateur (« Enregistrer au format PDF ») ---------- */
  function tableau(titres, lignes) {
    var t = el("table"), h = el("tr"); titres.forEach(function (x) { h.appendChild(el("th", "", x)); }); t.appendChild(h);
    lignes.forEach(function (l) { var tr = el("tr"); l.forEach(function (x) { tr.appendChild(el("td", "", x)); }); t.appendChild(tr); }); return t;
  }
  function pageFiche(c, e, s, cl) {
    var f = el("section", "fi-page"), b = L.bilan(s, e.id), is = resultats(c, e.id), ab = L.absences(s, e.id), rem = L.remediation(is);
    f.appendChild(el("h1", "", complet(e))); f.appendChild(el("p", "fi-sous", c + " · mathématiques · " + periode() + " · fiche du " + dateAn(aujourdhui())));
    f.appendChild(el("h2", "", "Interros"));
    if (!is.length) f.appendChild(el("p", "", "Aucun résultat enregistré."));
    else {
      f.appendChild(tableau(["Date", "Interro", "Note", "Par compétence", "Objectifs acquis", "Non acquis"], is.map(function (i) {
        function l(v) { return i.objectifs.filter(function (o) { return o.acquis === v; }).map(function (o) { return o.objectif; }).join(", ") || "—"; }
        return [O.dateFr(i.fiche.jour), i.fiche.titre, R.fr(i.total.points) + " / " + R.fr(i.total.max) + (i.total.complet ? "" : " (incomplet)"),
                i.competences.map(function (x) { return x.comp + " " + R.fr(x.points) + "/" + R.fr(x.max); }).join(" · "), l(true), l(false)];
      })));
      if (rem.length) f.appendChild(el("p", "", "À retravailler : " + rem.map(function (x) { return titreUaa(x.uaa) + " (" + x.objectifs.join(", ") + ")"; }).join(" ; ") + "."));
      f.appendChild(el("p", "fi-note", "C : connaître, A : appliquer, T : transférer. Objectif acquis : au moins 60 % de ses points."));
    }
    f.appendChild(el("h2", "", "En classe"));
    f.appendChild(tableau(["", "", ""], chiffres(b, cl).map(function (x) { return [x[0], x[1], x[0] === "Discipline" ? "" : x[2]]; })));
    if (ab.length) f.appendChild(el("p", "", "Absent(e) le " + ab.slice().reverse().map(function (x) { return O.dateFr(x.jour); }).join(", ") + "."));
    if (b.notes.length) {
      f.appendChild(el("h2", "", "Notes disciplinaires")); var u = el("ul");
      b.notes.forEach(function (n) { u.appendChild(el("li", "", O.dateFr(n.jour) + " · " + V.ligneNote(n))); }); f.appendChild(u);
    }
    return f;
  }
  function imprimer(c, es) {
    var z = vider($("fiche")), s = ses(c), cl = L.qcmClasse(s, ids(c)), titre = document.title;
    es.forEach(function (e) { z.appendChild(pageFiche(c, e, s, cl)); });
    document.title = "Conseil de classe " + c + " " + aujourdhui();           // nom proposé pour le PDF ; pas de nom d'élève (historique du navigateur)
    window.addEventListener("afterprint", function () { document.title = titre; vider(z); }, { once: true });
    window.print();
  }

  /* ---------- récap pour l'élève et ses parents (étape 6) : un PDF par élève, jamais les notes disciplinaires (js/recap.js) ---------- */
  function joursManques(c, es) { var s = ses(c), j = {}; es.forEach(function (e) { L.absences(s, e.id).forEach(function (a) { j[a.jour] = 1; }); }); return Object.keys(j); }
  // Tout ce qu'il faut est-il lu ? (interros, journal, index des cours manqués). Une lecture en échec bloque : un récap incomplet ne doit pas partir.
  function recapPret(c, es) {
    if (!etat.interros || !etat.ev || etat.erreurs.interros || etat.erreurs.journal) return false;
    var u = {}; joursManques(c, es).forEach(function (j) { L.uaasDuJour(etat.ev, c, j, fuseau()).forEach(function (x) { u[x] = 1; }); });
    chargerIndex(Object.keys(u)); return !Object.keys(u).some(function (x) { return etat.lectures[x]; });
  }
  function recaps(c, es) {
    var s = ses(c), jours = {};
    function matiere(j) { return jours[j] || (jours[j] = L.matiere(etat.ev, c, j, fuseau(), etat.index)); }
    return es.map(function (e) { return RC.contenu({ eleve: e, classe: c, seances: s, interros: etat.interros, du: du(), au: aujourdhui(), matiere: matiere, titre: titreUaa }); });
  }
  function telecharger(octets, type, nom) {
    var a = el("a"); a.href = URL.createObjectURL(new Blob([octets], { type: type })); a.download = nom; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  }
  // ensemble : un seul PDF à imprimer ; sinon un élève → un PDF, plusieurs → une archive .zip d'un PDF par élève.
  function telechargerRecaps(c, es, ensemble) {
    try {
      var l = recaps(c, es), j = aujourdhui(), n = RC.noms(es, c, j), base = "recaps-maths_" + RC.simple(c) + "_" + j;
      if (ensemble) telecharger(RP.creer(l), "application/pdf", base + "_a-imprimer.pdf");
      else if (es.length === 1) telecharger(RP.creer(l), "application/pdf", n[0]);
      else {
        var h = new Date();
        telecharger(RC.zip(l.map(function (x, i) { return { nom: n[i], octets: RP.creer([x]) }; }), { a: +j.slice(0, 4), m: +j.slice(5, 7), j: +j.slice(8), h: h.getHours(), mi: h.getMinutes() }), "application/zip", base + ".zip");
      }
      dire(es.length === 1 ? "PDF téléchargé : il contient le nom de l'élève, en clair." : pluriel(es.length, "récap") + " dans le fichier téléchargé, avec les noms en clair.");
    } catch (x) { dire("PDF impossible : " + x.message, "err"); }
  }
  function vueRecap(c) {
    var es = eleves(c), z = carte("Récaps pour les élèves et les parents", periode(), "recaps"), pret = recapPret(c, es), er = etat.erreurs, nav = el("div", "in-ligne");
    nav.appendChild(lien("← " + c, "btn p", vers(c), "retour-classe")); $("page").appendChild(nav); $("page").appendChild(z);
    z.appendChild(el("p", "", "Interros (compétences et objectifs), matière manquée, présence et préparations. Jamais les notes disciplinaires."));
    if (!pret) {
      if (er.interros || er.journal) { z.appendChild(el("p", "pe-msg err", (er.interros ? "Interros non lues : " + er.interros : "Journal lu en partie : " + er.journal) + " Les récaps seraient incomplets.")); z.appendChild(bouton("Relire", "btn t", function () { etat.interros = null; etat.ev = null; delete er.interros; delete er.journal; rendre(true); lireInterros().then(function () { rendre(true); }); lireJournal().then(function () { rendre(true); }); }, "relire")); }
      else z.appendChild(el("p", "doux", "Lecture des interros et du journal…"));
      return;
    }
    var l = recaps(c, es), t = el("table", "pe-tab"), h = el("tr"), d = el("div", "pe-defile"), b = el("div", "pe-ligne"), tous = el("input");
    function choisis() { return es.filter(function (e) { return !etat.exclus[e.id]; }); }
    function maj() {
      var k = choisis().length; tous.checked = k === es.length; tous.indeterminate = k > 0 && k < es.length;
      bz.textContent = "Un PDF par élève" + (k > 1 ? " (.zip)" : "") + " · " + k; bz.disabled = bi.disabled = !k;
    }
    var bz = bouton("", "btn cu", function () { telechargerRecaps(c, choisis(), false); }, "recap-zip"), bi = bouton("Tout en un PDF, à imprimer", "btn t", function () { telechargerRecaps(c, choisis(), true); }, "recap-imprimer");
    b.appendChild(bz); b.appendChild(bi); z.appendChild(b);
    tous.type = "checkbox"; tous.id = "recap-tous"; tous.setAttribute("aria-label", "Tous les élèves"); tous.addEventListener("change", function () { es.forEach(function (e) { etat.exclus[e.id] = !tous.checked; }); rendre(true); });
    ["", "Élève", "Interros", "Cours manqués", "À vérifier avant d'envoyer", ""].forEach(function (x, i) { var th = el("th", i === 2 || i === 3 ? "n" : "", x); if (!i) th.appendChild(tous); h.appendChild(th); }); t.appendChild(h);
    es.forEach(function (e, i) {
      var tr = el("tr"), x = el("input"), td = el("td"), r = l[i], v = el("td");
      x.type = "checkbox"; x.checked = !etat.exclus[e.id]; x.dataset.eleve = e.id; x.setAttribute("aria-label", complet(e)); x.addEventListener("change", function () { etat.exclus[e.id] = !x.checked; maj(); });
      td.appendChild(x); tr.appendChild(td); td = el("td"); td.appendChild(lien(complet(e), "", vers(c, e.id))); tr.appendChild(td);
      tr.appendChild(el("td", "n", String(r.interros.filter(function (y) { return y.total; }).length))); tr.appendChild(el("td", "n", String(r.manque.length))); tr.appendChild(el("td", r.avis.length ? "pe-remed" : "doux", r.avis.join(" ; ") || "—"));
      v.appendChild(bouton("PDF", "btn t", function () { telechargerRecaps(c, [e], false); })); tr.appendChild(v); t.appendChild(tr);
    });
    d.appendChild(t); z.appendChild(d); maj();
    z.appendChild(el("p", "doux", "Les fichiers portent le nom de l'élève. Dans Google Classroom, donne à chacun le sien seulement : jamais dans le flux de la classe."));
  }

  /* ---------- commandes ---------- */
  $("classe").addEventListener("change", function (e) { location.hash = vers(e.target.value, route().recap ? "recap" : null); });
  $("eleve").addEventListener("change", function (e) { location.hash = vers($("classe").value, e.target.value); });
  $("depuis").addEventListener("change", function (e) { etat.depuis = O.dateValide(e.target.value) && e.target.value > L.debutAnnee(aujourdhui()) ? e.target.value : ""; rendre(); });
  $("annee").addEventListener("click", function () { etat.depuis = ""; rendre(); });
  window.addEventListener("hashchange", function () { dire(""); rendre(); });
  window.PilotageEleve = { etat: etat };                                      // pour les tests
  demarrer();
})();
