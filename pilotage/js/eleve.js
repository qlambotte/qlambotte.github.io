/* eleve.js — page élève, face prof (étape 3 du suivi des élèves) : logique pure, sans réseau, ni stockage, ni chiffrement.
   Réunit, pour un élève (par son id) : les relevés de classe (js/suivi.js), les résultats d'interros (js/report.js), les tickets de
   sortie de l'autonomie (js/ticket.js) et la matière
   cochée ✓ dans le journal (js/ev.js, js/journal.js). Deux champs s'ajoutent aux relevés, dans eleves/suivi/AAAA-MM.json :
   - « cab » dans la valeur d'une note disciplinaire : jour où elle a été recopiée dans Cabanga ;
   - « r » d'un élève absent : true = matière de ce cours rattrapée. */
(function (racine, fabrique) {
  var n = typeof require === "function", P = n ? null : racine.Pilotage;
  var m = fabrique(n ? require("./outils.js") : P.outils, n ? require("./suivi.js") : racine.TypwebSuivi, n ? require("./report.js") : racine.TypwebReport,
                   n ? require("./ev.js") : P.ev, n ? require("./journal.js") : P.journal, n ? require("./ticket.js") : racine.TypwebTicket);
  if (typeof module === "object" && module.exports) module.exports = m;
  else racine.TypwebEleve = m;
})(typeof window !== "undefined" ? window : globalThis, function (O, V, R, Ev, J, T) {
  "use strict";

  /* ---------- période ---------- */
  function debutAnnee(jour) { var a = +jour.slice(0, 4); return (jour.slice(5, 7) >= "08" ? a : a - 1) + "-08-01"; }
  function moisEntre(du, au) {
    var r = [], a = +du.slice(0, 4), m = +du.slice(5, 7);
    for (var x = du.slice(0, 7); x <= au.slice(0, 7); x = a + "-" + O.p2(m)) { r.push(x); if (++m > 12) { m = 1; a++; } }
    return r;
  }

  /* ---------- relevés de classe ---------- */
  function rempli(s) {
    return Object.keys(s.q).some(function (q) { return s.q[q].v; }) ||
      Object.keys(s.e).some(function (id) { return Object.keys(s.e[id]).some(function (ch) { return s.e[id][ch].v !== null; }); });
  }
  // Cours relevés d'une classe (au moins une saisie ou un vote), du plus ancien au plus récent ; objets : fichiers des mois.
  function seances(objets, classe, du, au) {
    var r = [];
    objets.forEach(function (o) {
      var c = (o && o.classes[classe]) || {};
      Object.keys(c).forEach(function (j) { if (j >= du && j <= au && rempli(c[j])) r.push({ jour: j, s: c[j] }); });
    });
    return r.sort(function (a, b) { return a.jour < b.jour ? -1 : 1; });
  }
  function bilan(ses, id) {
    var b = { releves: 0, present: 0, retard: 0, absent: 0, prepas: 0, faite: 0, partielle: 0, non: 0, oublis: 0, objets: {}, notes: [], aRecopier: 0, bons: 0, votes: 0 };
    ses.forEach(function (x) {
      var p = V.valeur(x.s, id, "p"), d = V.valeur(x.s, id, "d"), m = V.valeur(x.s, id, "m"), q = V.qcm(x.s, id);
      if (p) { b.releves++; b[p]++; }
      if (d) { b.prepas++; b[d]++; }
      if (m && m.oubli) { b.oublis++; m.oubli.forEach(function (o) { b.objets[o] = (b.objets[o] || 0) + 1; }); }
      b.bons += q.bons; b.votes += q.votes;
      V.notes(x.s, id).forEach(function (n) { b.notes.unshift(Object.assign({ jour: x.jour }, n)); if (!n.cab) b.aRecopier++; });
    });
    return b;
  }
  function qcmClasse(ses, ids) {
    return ids.reduce(function (r, id) { var b = bilan(ses, id); return { bons: r.bons + b.bons, votes: r.votes + b.votes }; }, { bons: 0, votes: 0 });
  }
  function pourcent(n, d) { return d ? Math.round(100 * n / d) + " %" : "—"; }
  function absences(ses, id) {
    return ses.filter(function (x) { return V.valeur(x.s, id, "p") === "absent"; })
      .map(function (x) { return { jour: x.jour, rattrape: V.valeur(x.s, id, "r") === true }; }).reverse();
  }

  /* ---------- matière d'un cours, d'après les ✓ du journal ---------- */
  // État du journal à la fin de ce jour-là : un élément revu plus tard reste compté le jour de l'absence.
  // index : { <uaa>: Pilotage.indexcours.creer(…) } → [{ uaa, lignes, devoirs: ["2.1", …], autres }] ; autres : ✓ absents de l'index.
  function matiere(ev, classe, jour, fuseau, index) {
    var fin = J.finDeJour(jour, fuseau), vus = Ev.seance(Ev.etat(ev, classe, fuseau, fin), jour), dv = Ev.seance(Ev.devoirs(ev, classe, fuseau, fin), jour), par = {};
    function bloc(id) { var u = Ev.uaaDe(id); return par[u] || (par[u] = { vus: [], dv: [] }); }
    vus.forEach(function (id) { bloc(id).vus.push(id); }); dv.forEach(function (id) { bloc(id).dv.push(id); });
    return Object.keys(par).sort().map(function (u) {
      var idx = index[u], connu = function (id) { return idx && idx.parId[id]; };
      return { uaa: u, lignes: idx ? J.lignesMatiere({ index: idx }, par[u].vus) : [],
               devoirs: par[u].dv.filter(connu).sort(function (a, b) { return idx.pos[a] - idx.pos[b]; }).map(function (id) { return idx.parId[id].num || idx.parId[id].titre; }),
               autres: par[u].vus.concat(par[u].dv).filter(function (id) { return !connu(id); }).length };
    });
  }
  function uaasDuJour(ev, classe, jour, fuseau) { return matiere(ev, classe, jour, fuseau, {}).map(function (x) { return x.uaa; }); }

  /* ---------- interros ---------- */
  // interros : [{ fiche, objet }] (eleves/interros.json et eleves/interros/<id>.json) → celles de l'élève, la plus récente d'abord.
  function interros(liste, classe, id, du, au) {
    return liste.filter(function (i) { return i.fiche.jour >= du && i.fiche.jour <= au && (i.objet.resultats[classe] || {})[id]; }).map(function (i) {
      var r = i.objet.resultats[classe][id], mo = i.objet.modele;
      return { fiche: i.fiche, modele: mo, r: r, total: R.total(mo, r.valeurs), competences: R.competences(mo, r.valeurs), objectifs: R.objectifs(mo, r.valeurs) };
    }).sort(function (a, b) { return a.fiche.jour < b.fiche.jour ? 1 : a.fiche.jour > b.fiche.jour ? -1 : 0; });
  }
  // Objectifs non acquis, par UAA ; un objectif revu dans une interro plus récente compte d'après celle-ci.
  function remediation(is) {
    var vu = {}, par = {};
    is.forEach(function (i) {
      i.objectifs.forEach(function (o) {
        var u = i.fiche.uaa, k = u + "|" + o.objectif;
        if (o.acquis === null || vu[k]) return;
        vu[k] = 1; if (!o.acquis) (par[u] = par[u] || []).push(o.objectif);
      });
    });
    return Object.keys(par).sort().map(function (u) { return { uaa: u, objectifs: par[u] }; });
  }

  /* ---------- autonomie : tickets de sortie (js/ticket.js) ---------- */
  // tickets : du plus récent au plus ancien ({ jour, v }) → phrases du dernier état ; null s'il n'y en a pas.
  // Autoévaluations de la section où l'élève est arrivé, dans l'ordre des cours : « 3/4 puis 2/4 ».
  function autonomie(tickets) {
    var d = tickets[0];
    if (!d) return null;
    var meme = tickets.filter(function (x) { return d.v.s && x.v.s && x.v.uaa === d.v.uaa && x.v.s.num === d.v.s.num; });
    var ae = meme.map(function (x) { return x.v.ae; }).filter(function (a) { return typeof a === "number"; }).reverse().map(T.texteAe).join(" puis ");
    return { jour: d.jour, uaa: d.v.uaa, ch: d.v.ch, section: T.texteSection(d.v.s), fini: T.texteFini(d.v.fini), ae: ae || (d.v.ae === "non" ? "pas faite" : "—"),
             cours: meme.length, bloque: d.v.bt || (d.v.b ? null : ""), nonSignes: tickets.filter(function (x) { return !x.v.sig; }).length };
  }

  /* ---------- Cabanga ---------- */
  // Texte copié ; à adapter ici quand un exemple réel de ligne sera connu (la date et l'heure ne sont pas copiées).
  function ligneCabanga(n) { return V.ligneNote(n); }
  // Marque ou démarque la note dans l'objet du mois, en place → false si elle a été supprimée entre-temps (rien n'est ressuscité).
  // n.v : valeur affichée, utilisée quand la note n'est pas encore dans le dépôt (saisie en attente sur l'appareil).
  function recopier(o, classe, id, n, cab, t) {
    var s = V.seance(o, classe, n.jour), a = (s.e[id] || {})[n.ch], v = Object.assign({}, a ? a.v : { motif: n.motif, texte: n.texte, h: n.h });
    if (a && !a.v) return false;
    if (a && (a.v.motif !== n.motif || a.v.texte !== n.texte)) return false;      // modifiée ailleurs : ce n'est plus le texte copié
    if (cab) v.cab = cab; else delete v.cab;
    V.appliquer(o, { j: n.jour, c: classe, e: id, ch: n.ch, v: v, t: Math.max(t, a ? a.t + 1 : 0) });
    return true;
  }

  return { debutAnnee: debutAnnee, moisEntre: moisEntre, seances: seances, bilan: bilan, qcmClasse: qcmClasse, pourcent: pourcent, absences: absences,
           matiere: matiere, uaasDuJour: uaasDuJour, interros: interros, remediation: remediation, autonomie: autonomie, ligneCabanga: ligneCabanga, recopier: recopier };
});
