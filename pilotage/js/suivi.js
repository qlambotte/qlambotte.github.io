/* suivi.js — suivi en classe (étape 2 du suivi des élèves) : logique pure, sans réseau, ni stockage, ni chiffrement.

   Données : un fichier par mois, toutes classes comprises, enregistré chiffré (js/coffre.js) : eleves/suivi/AAAA-MM.json
     { format: "typweb.suivi.v1", mois, classes: { <classe>: { <AAAA-MM-JJ>: { e: { <id élève>: { <champ>: { v, t } } }, q: { <clé>: { v, t } } } } } }
   - champs d'un élève : p (présence) "present" | "retard" | "absent" ; d (préparation) "faite" | "partielle" | "non" ;
     m (matériel) "ok" | { oubli: ["cahier", …] } ; n:<id> (note disciplinaire) { motif, texte, h, cab? } ;
     cab : jour où la note a été recopiée dans Cabanga ; r : true, matière rattrapée après une absence (page élève, js/eleve.js) ;
   - q : un QCM voté par cartes ; clé = session|question|manche ; v = { el, ty, m, b (bonne lettre), r: { <id élève>: lettre },
     x: { <n° de carte sans élève>: lettre } } ;
   - v = null : effacé (non relevé) ; t (ms) : la saisie la plus récente l'emporte, champ par champ. Deux appareils qui
     écrivent la même séance ne s'écrasent donc jamais en bloc.
   Opération (une saisie) : { j, c, e, ch, v, t } pour un élève, { j, c, q, v, t } pour un QCM. */
(function (racine, fabrique) {
  var m = fabrique(typeof require === "function" ? require("./outils.js") : racine.Pilotage.outils);
  if (typeof module === "object" && module.exports) module.exports = m;
  else racine.TypwebSuivi = m;
})(typeof window !== "undefined" ? window : globalThis, function (O) {
  "use strict";
  var FORMAT = "typweb.suivi.v1";
  // Un toucher fait défiler les états ; depuis « non relevé », le premier est l'exception (les autres se remplissent d'un coup).
  var CYCLES = { p: ["absent", "retard", "present"], d: ["non", "partielle", "faite"], m: ["oubli", "ok"] };
  var NORMAL = { p: "present", d: "faite", m: "ok" };
  var OBJETS = ["cahier", "calculatrice", "notes", "latte", "autre"];
  var MOTIFS = ["Bavardage", "Téléphone", "Travail", "Comportement", "Autre"];

  function mois(jour) { return jour.slice(0, 7); }
  function chemin(mo) { return "eleves/suivi/" + mo + ".json"; }
  function vide(mo) { return { format: FORMAT, mois: mo, classes: {} }; }
  function valider(o, mo) {
    if (!o || o.format !== FORMAT || o.mois !== mo || !o.classes || typeof o.classes !== "object") throw new Error("Suivi de " + mo + " illisible (format inattendu).");
    return o;
  }
  function seance(o, classe, jour) {
    var s = o && o.classes[classe] && o.classes[classe][jour];
    return s || { e: {}, q: {} };
  }
  // Applique une opération en place → true si quelque chose a changé.
  function appliquer(o, op) {
    var c = o.classes[op.c] || {}, s = c[op.j] || { e: {}, q: {} };
    var bloc = op.q ? s.q : s.e[op.e] || {}, cle = op.q || op.ch, a = bloc[cle];
    if (a && (a.t > op.t || JSON.stringify(a.v) === JSON.stringify(op.v))) return false;
    if (!a && op.v === null) return false;
    bloc[cle] = { v: op.v, t: op.t };
    if (!op.q) s.e[op.e] = bloc;
    c[op.j] = s; o.classes[op.c] = c;
    return true;
  }
  function appliquerTout(o, ops) { return ops.reduce(function (r, op) { return appliquer(o, op) || r; }, false); }

  function valeur(s, id, champ) { var x = (s.e[id] || {})[champ]; return x ? x.v : null; }
  function etat(s, id, champ) {                                  // "oubli" pour { oubli: […] }
    var v = valeur(s, id, champ);
    return v && typeof v === "object" ? "oubli" : v;
  }
  function suivant(champ, actuel) {
    var c = CYCLES[champ], v = c[(c.indexOf(actuel) + 1) % c.length];
    return v === "oubli" ? { oubli: [] } : v;
  }
  function notes(s, id) {
    var e = s.e[id] || {};
    return Object.keys(e).filter(function (k) { return k.indexOf("n:") === 0 && e[k].v; })
      .map(function (k) { return { ch: k, motif: e[k].v.motif, texte: e[k].v.texte, h: e[k].v.h, cab: e[k].v.cab || null }; })
      .sort(function (a, b) { return a.h < b.h ? -1 : a.h > b.h ? 1 : 0; });
  }
  function ligneNote(n) { return n.texte ? n.motif + " : " + n.texte : n.motif; }
  // Élèves à compléter par « les autres » : non relevés ; pour la préparation et le matériel, pas les absents.
  function aCompleter(s, ids, champ) {
    return ids.filter(function (id) { return valeur(s, id, champ) === null && (champ === "p" || valeur(s, id, "p") !== "absent"); });
  }
  function presence(s, ids) {
    var r = { present: 0, retard: 0, absent: 0, non: 0 };
    ids.forEach(function (id) { r[valeur(s, id, "p") || "non"]++; });
    return r;
  }

  /* ---------- votes par carte → élèves ---------- */
  // Événements du journal (vote, echauffement) qui portent le détail par carte et une bonne réponse
  // → [{ c, j, q, t, el, ty, m, b, cartes }] ; le dernier enregistrement d'une même question l'emporte.
  function votes(ev, fuseau) {
    var par = {};
    function garder(e, x, ty, manche) {
      if (!x.cartes || !Object.keys(x.cartes).length || !/^[ABCD]$/.test(x.bonne || "")) return;
      var el = ty === "vote" ? e.el : x.id, q = [e.sid || e.id, el, manche].join("|"), k = e.c + "|" + q;
      if (par[k] && par[k].t > e.t) return;
      par[k] = { c: e.c, j: O.jourDe(e.t, fuseau), q: q, t: e.t, el: el, ty: ty, m: manche, b: x.bonne, cartes: x.cartes };
    }
    (ev || []).forEach(function (e) {
      if (!e || !e.c || !e.t) return;
      if (e.a === "vote") garder(e, e, "vote", e.manche || 1);
      else if (e.a === "echauffement" && Array.isArray(e.items)) e.items.forEach(function (it) { if (it && it.id) garder(e, it, "echauffement", 1); });
    });
    return Object.keys(par).map(function (k) { return par[k]; }).sort(function (a, b) { return a.t - b.t; });
  }
  // { n° de carte: id } de la classe ce jour-là ; un élève parti compte jusqu'à son départ, sauf si sa carte a été redonnée.
  function cartes(eleves, jour) {
    var r = {};
    eleves.filter(function (e) { return e.parti && e.parti > jour; }).forEach(function (e) { r[e.numero] = e.id; });
    eleves.filter(function (e) { return !e.parti; }).forEach(function (e) { r[e.numero] = e.id; });
    return r;
  }
  function repartir(lettres, table) {
    var r = {}, x = {};
    Object.keys(lettres).forEach(function (n) { var id = table[String(+n)]; if (id) r[id] = lettres[n]; else x[String(+n)] = lettres[n]; });
    return { r: r, x: x };
  }
  function opVote(v, eleves) {
    var d = repartir(v.cartes, cartes(eleves, v.j));
    return { j: v.j, c: v.c, q: v.q, t: v.t, v: { el: v.el, ty: v.ty, m: v.m, b: v.b, r: d.r, x: d.x } };
  }
  // Cartes restées sans élève dans une séance, dont le n° est maintenant attribué → opérations.
  function rattacher(s, classe, jour, eleves) {
    var table = cartes(eleves, jour), ops = [];
    Object.keys(s.q).forEach(function (q) {
      var a = s.q[q]; if (!a.v || !Object.keys(a.v.x || {}).length) return;
      var d = repartir(a.v.x, table), neufs = Object.keys(d.r).filter(function (id) { return !a.v.r[id]; });
      if (!neufs.length) return;
      ops.push({ j: jour, c: classe, q: q, t: a.t, v: Object.assign({}, a.v, { r: Object.assign({}, d.r, a.v.r), x: d.x }) });
    });
    return ops;
  }
  // QCM d'un élève : bonnes réponses / votes, au premier vote seulement ; « liste » les donne tous.
  function qcm(s, id) {
    var l = Object.keys(s.q).filter(function (q) { return s.q[q].v && s.q[q].v.r[id]; }).map(function (q) {
      var v = s.q[q].v; return { el: v.el, ty: v.ty, m: v.m, lettre: v.r[id], b: v.b, juste: v.r[id] === v.b, t: s.q[q].t };
    }).sort(function (a, b) { return a.t - b.t || a.m - b.m; });
    var un = l.filter(function (x) { return x.m === 1; });
    return { bons: un.filter(function (x) { return x.juste; }).length, votes: un.length, liste: l };
  }
  // À vérifier : cartes lues sans élève, élèves notés absents dont la carte a voté.
  function anomalies(s) {
    var x = {}, a = {};
    Object.keys(s.q).forEach(function (q) {
      var v = s.q[q].v; if (!v) return;
      Object.keys(v.x || {}).forEach(function (n) { x[n] = 1; });
      Object.keys(v.r).forEach(function (id) { if (valeur(s, id, "p") === "absent") a[id] = 1; });
    });
    return { sansEleve: Object.keys(x).map(Number).sort(function (m, n) { return m - n; }), absents: Object.keys(a) };
  }

  return { FORMAT: FORMAT, CYCLES: CYCLES, NORMAL: NORMAL, OBJETS: OBJETS, MOTIFS: MOTIFS, mois: mois, chemin: chemin, vide: vide, valider: valider,
           seance: seance, appliquer: appliquer, appliquerTout: appliquerTout, valeur: valeur, etat: etat, suivant: suivant, notes: notes,
           ligneNote: ligneNote, aCompleter: aCompleter, presence: presence, votes: votes, cartes: cartes, opVote: opVote,
           rattacher: rattacher, qcm: qcm, anomalies: anomalies };
});
