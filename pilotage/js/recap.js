/* recap.js — récap pour l'élève et ses parents (étape 6 du suivi des élèves) : contenu, noms de fichiers et archive .zip. Logique pure.
   Le contenu ne contient JAMAIS les notes disciplinaires, ni les oublis de matériel, les votes ou les tickets : contenu() ne lit que
   la présence, les préparations, la matière manquée et les interros. Mise en page : js/recap-pdf.js ; page : js/eleve-ui.js. */
(function (racine, fabrique) {
  var n = typeof require === "function";
  var m = fabrique(n ? require("./eleve.js") : racine.TypwebEleve);
  if (typeof module === "object" && module.exports) module.exports = m;
  else racine.TypwebRecap = m;
})(typeof window !== "undefined" ? window : globalThis, function (L) {
  "use strict";

  /* p : { eleve, classe, seances, interros (toutes : [{ fiche, objet }]), du, au, matiere(jour) → L.matiere(…), titre(uaa) }
     → { nom, prenom, classe, du, au, interros: [{ titre, jour, uaa, total | null, competences, acquis, non, nonMesures, ecrit }],
         manque: [{ jour, rattrape, matiere: [{ titre, lignes, devoirs }] }], presence, prepas, avis: [texte pour le prof] } */
  function contenu(p) {
    var id = p.eleve.id, b = L.bilan(p.seances, id), is = L.interros(p.interros, p.classe, id, p.du, p.au), avis = [];
    var mesures = {};                                             // « uaa|objectif » → interros où il est mesuré, la plus récente d'abord
    is.forEach(function (i) { i.objectifs.forEach(function (o) { if (o.acquis !== null) { var k = i.fiche.uaa + "|" + o.objectif; (mesures[k] = mesures[k] || []).push({ jour: i.fiche.jour, acquis: o.acquis }); } }); });
    var liste = is.map(function (i) {
      var lib = i.modele.libelles || {};
      function obj(o) {
        var r = { code: o.objectif, texte: lib[o.objectif] || "" }, m = mesures[i.fiche.uaa + "|" + o.objectif];
        if (o.acquis === false && m[0].acquis && m[0].jour > i.fiche.jour) r.depuis = m[0].jour;       // réussi dans une interro plus récente
        return r;
      }
      function garder(v) { return i.objectifs.filter(function (o) { return o.acquis === v; }).map(obj); }
      if (!i.total.complet) avis.push(i.fiche.titre + " : résultat incomplet");
      if (i.objectifs.some(function (o) { return !lib[o.objectif]; })) avis.push(i.fiche.titre + " : objectifs sans intitulé (recharger le paquet de l'interro)");
      return { titre: i.fiche.titre, jour: i.fiche.jour, uaa: p.titre(i.fiche.uaa), total: i.total, competences: i.competences,
               acquis: garder(true), non: garder(false), nonMesures: garder(null), ecrit: i.modele.qcm !== "eleve" };
    });
    p.interros.forEach(function (x) {                             // interro de la classe sans résultat pour cet élève
      var r = x.objet.resultats[p.classe] || {};
      if (x.fiche.jour < p.du || x.fiche.jour > p.au || r[id] || !Object.keys(r).length) return;
      liste.push({ titre: x.fiche.titre, jour: x.fiche.jour, uaa: p.titre(x.fiche.uaa), total: null });
      avis.push(x.fiche.titre + " : pas de résultat");
    });
    liste.sort(function (a, c) { return a.jour < c.jour ? 1 : a.jour > c.jour ? -1 : 0; });
    var manque = L.absences(p.seances, id).map(function (a) {
      var ma = p.matiere(a.jour), autres = ma.reduce(function (n, u) { return n + u.autres; }, 0);
      if (autres) avis.push("absence du " + a.jour.slice(8) + "/" + a.jour.slice(5, 7) + " : " + autres + " élément(s) du cours introuvable(s)");
      return { jour: a.jour, rattrape: a.rattrape, matiere: ma.filter(function (u) { return u.lignes.length || u.devoirs.length; }).map(function (u) { return { titre: p.titre(u.uaa), lignes: u.lignes, devoirs: u.devoirs }; }) };
    });
    if (!b.releves && !b.prepas) avis.push("aucun cours relevé");
    return { nom: p.eleve.nom, prenom: p.eleve.prenom, classe: p.classe, du: p.du, au: p.au, interros: liste, manque: manque,
             presence: { cours: b.releves, present: b.present + b.retard, absent: b.absent, retard: b.retard },
             prepas: { cours: b.prepas, faite: b.faite, partielle: b.partielle, non: b.non }, avis: avis };
  }

  /* ---------- noms de fichiers : lettres sans accent, chiffres, tirets ---------- */
  function simple(t) {
    return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/œ/g, "oe").replace(/Œ/g, "OE").replace(/æ/g, "ae").replace(/Æ/g, "AE").replace(/ß/g, "ss").replace(/ø/g, "o").replace(/Ø/g, "O").replace(/ł/g, "l").replace(/Ł/g, "L")
      .replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";
  }
  // eleves → noms uniques, dans le même ordre ; deux élèves de même nom : n° de carte ajouté.
  function noms(eleves, classe, jour) {
    var l = eleves.map(function (e) { return simple(e.nom) + "_" + simple(e.prenom); }), n = {};
    l.forEach(function (x) { var k = x.toLowerCase(); n[k] = (n[k] || 0) + 1; });
    return l.map(function (x, i) { return "recap-maths_" + simple(classe) + "_" + x + (n[x.toLowerCase()] > 1 ? "_carte" + simple(String(eleves[i].numero)) : "") + "_" + jour + ".pdf"; });
  }

  /* ---------- archive .zip sans compression (les PDF le sont déjà) ---------- */
  var TABLE = null;
  function crc32(o) {
    if (!TABLE) { TABLE = new Uint32Array(256); for (var i = 0; i < 256; i++) { var c = i; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TABLE[i] = c >>> 0; } }
    var r = 0xFFFFFFFF; for (var j = 0; j < o.length; j++) r = TABLE[(r ^ o[j]) & 255] ^ (r >>> 8);
    return (r ^ 0xFFFFFFFF) >>> 0;
  }
  // fichiers : [{ nom, octets }] ; date : { a, m, j, h, mi } → Uint8Array
  function zip(fichiers, date) {
    var parts = [], centre = [], pos = 0, enc = new TextEncoder();
    var heure = (date.h << 11) | (date.mi << 5), jour = ((date.a - 1980) << 9) | (date.m << 5) | date.j;
    function bloc(sig, champs) {                                   // champs : [[taille en octets, valeur]…]
      var t = champs.reduce(function (n, x) { return n + x[0]; }, 4), u = new Uint8Array(t), v = new DataView(u.buffer), i = 4;
      v.setUint32(0, sig, true);
      champs.forEach(function (x) { if (x[0] === 2) v.setUint16(i, x[1], true); else v.setUint32(i, x[1], true); i += x[0]; });
      return u;
    }
    function ajoute(l, u) { l.push(u); return u.length; }
    fichiers.forEach(function (f) {
      var n = enc.encode(f.nom), s = f.octets.length, commun = [[2, 20], [2, 0x800], [2, 0], [2, heure], [2, jour], [4, crc32(f.octets)], [4, s], [4, s], [2, n.length], [2, 0]];
      ajoute(centre, bloc(0x02014b50, [[2, 20]].concat(commun, [[2, 0], [2, 0], [2, 0], [4, 0], [4, pos]]))); ajoute(centre, n);
      pos += ajoute(parts, bloc(0x04034b50, commun)) + ajoute(parts, n) + ajoute(parts, f.octets);
    });
    var tc = centre.reduce(function (n, u) { return n + u.length; }, 0);
    var tout = parts.concat(centre, [bloc(0x06054b50, [[2, 0], [2, 0], [2, fichiers.length], [2, fichiers.length], [4, tc], [4, pos], [2, 0]])]);
    var r = new Uint8Array(pos + tc + 22), i = 0; tout.forEach(function (u) { r.set(u, i); i += u.length; });
    return r;
  }

  return { contenu: contenu, simple: simple, noms: noms, crc32: crc32, zip: zip };
});
