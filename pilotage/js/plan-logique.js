/* plan-logique.js — logique pure du plan de classe (sans DOM, testée par tests/plan.test.js).

   Un local se décrit comme on le dessine, vu du fond de la classe (tableaux en bas) :
     "xx" = un banc de deux places, "pp" = bureau du prof, "TT" = tableau à craie,
     "TB" = tableau blanc, "PP" = tableau blanc de projection.
   Chaque élément occupe 2 caractères ; une colonne de bancs = 3 caractères ("xx" + une espace).

   Données d'élèves : rien ici ne quitte l'appareil (la page garde tout dans le stockage local).
*/
(function (racine, fabrique) {
  var m = fabrique();
  if (typeof module === "object" && module.exports) module.exports = m;
  else racine.PlanLogique = m;
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  // Dispositions données par Quentin le 20/12/2026 (dessinées du fond vers l'avant).
  var SALLES = {
    "1211": ["xx xx xx",
             "xx xx xx",
             "xx xx xx",
             "xx xx xx",
             "      pp",
             "PP TT TT"],
    "2407": ["xx xx",
             "xx xx",
             "xx xx",
             "xx xx",
             "   xx",
             "xx xx",
             "pp",
             "TB PP"],
    "1213": ["xx xx xx xx",
             "xx xx xx xx",
             "xx xx xx xx",
             "      pp",
             "PP TT TT TT"]
  };
  var MEUBLES = { pp: "Bureau", TT: "Tableau", TB: "Tableau blanc", PP: "Projection" };

  /* ---------- lecture d'un dessin ---------- */
  function lire(lignes) {
    var places = [], meubles = [], devant = -1, nbCol = 0;
    lignes.forEach(function (l, y) {
      var re = /\S\S/g, m;
      while ((m = re.exec(l))) {
        var col = Math.round(m.index / 3);
        nbCol = Math.max(nbCol, col + 1);
        if (m[0] === "xx") {
          [0, 1].forEach(function (s) {
            places.push({ id: y + "-" + col + "-" + s, y: y, col: col, s: s, sx: col * 2 + s, banc: y + "-" + col });
          });
        } else {
          meubles.push({ type: m[0], nom: MEUBLES[m[0]] || m[0], y: y, col: col });
          if (/^(TT|TB|PP)$/.test(m[0])) devant = Math.max(devant, y);
        }
      }
    });
    if (devant < 0) devant = lignes.length;
    places.forEach(function (p) { p.rang = devant - p.y; });         // 1 = premier rang devant le tableau
    var rangs = places.map(function (p) { return p.y; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    return { lignes: lignes.length, colonnes: nbCol, places: places, meubles: meubles, rangs: rangs };
  }
  function salle(code) { return SALLES[code] ? lire(SALLES[code]) : null; }

  /* ---------- noms : « Prénom N. » ---------- */
  function court(nom) {
    var m = String(nom || "").trim().split(/\s+/);
    if (m.length < 2) return m[0] || "";
    return m[0] + " " + m[m.length - 1].charAt(0).toUpperCase() + ".";
  }
  // Prénoms identiques : on allonge l'initiale jusqu'à ce que tout le monde soit distinct.
  function courts(noms) {
    var base = noms.map(court);
    return noms.map(function (n, i) {
      var p = String(n).trim().split(/\s+/);
      var doubles = base.filter(function (r) { return r === base[i]; }).length;
      return doubles > 1 && p.length > 1 ? p.join(" ") : base[i];
    });
  }
  function lireListe(texte) {
    var vus = {};
    return String(texte || "").split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, " ").trim(); })
      .filter(function (l) { if (!l || vus[l]) return false; vus[l] = 1; return true; });
  }

  /* ---------- voisinage ---------- */
  // 3 : même banc ; 1 : côte à côte (banc voisin), devant ou derrière.
  function proximite(a, b) {
    if (a.id === b.id) return 0;
    if (a.banc === b.banc) return 3;
    if (a.y === b.y && Math.abs(a.sx - b.sx) === 1) return 1;
    if (a.sx === b.sx && Math.abs(a.y - b.y) === 1) return 1;
    return 0;
  }
  // plan : { idPlace: nom } ; separer : [[nomA, nomB]] → [{a, b, poids}]
  function conflits(plan, sal, separer) {
    var ou = {}, res = [];
    Object.keys(plan).forEach(function (id) { ou[plan[id]] = id; });
    var parId = {};
    sal.places.forEach(function (p) { parId[p.id] = p; });
    (separer || []).forEach(function (c) {
      var pa = parId[ou[c[0]]], pb = parId[ou[c[1]]];
      if (!pa || !pb) return;
      var w = proximite(pa, pb);
      if (w) res.push({ a: c[0], b: c[1], poids: w, places: [pa.id, pb.id] });
    });
    return res;
  }

  /* ---------- tirage ---------- */
  function hasard(graine) {                          // mulberry32
    var a = graine >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function melanger(t, r) {
    t = t.slice();
    for (var i = t.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), x = t[i]; t[i] = t[j]; t[j] = x; }
    return t;
  }
  // Ordre de remplissage : de l'avant vers le fond, un banc après l'autre (les places vides restent au fond).
  function ordreAvant(sal) {
    return sal.places.slice().sort(function (a, b) { return a.rang - b.rang || a.sx - b.sx; });
  }
  // fixes : { idPlace: nom } gardés tels quels ; renvoie { plan, conflits, restants }
  function tirer(noms, sal, opts) {
    opts = opts || {};
    var r = hasard(opts.graine == null ? Date.now() : opts.graine);
    var fixes = opts.fixes || {}, separer = opts.separer || [];
    var dejaPlaces = {};
    Object.keys(fixes).forEach(function (id) { dejaPlaces[fixes[id]] = 1; });
    var libres = ordreAvant(sal).filter(function (p) { return !fixes[p.id]; });
    var aPlacer = noms.filter(function (n) { return !dejaPlaces[n]; });
    var meilleur = null, essais = opts.essais || 400;
    for (var k = 0; k < essais; k++) {
      var tire = melanger(aPlacer, r), plan = Object.assign({}, fixes);
      libres.slice(0, tire.length).forEach(function (p, i) { plan[p.id] = tire[i]; });
      var c = conflits(plan, sal, separer), score = c.reduce(function (s, x) { return s + x.poids; }, 0);
      if (!meilleur || score < meilleur.score) meilleur = { plan: plan, conflits: c, score: score };
      if (score === 0) break;
    }
    var restants = aPlacer.slice(libres.length);
    return { plan: meilleur ? meilleur.plan : Object.assign({}, fixes), conflits: meilleur ? meilleur.conflits : [], restants: restants };
  }

  /* ---------- transposer un plan d'un local à l'autre ---------- */
  // Même rang de proximité du tableau : le 1er élève placé devant reste devant, etc.
  // Les voisins de banc restent voisins tant que les bancs se suivent dans l'ordre.
  function transposer(plan, salA, salB) {
    var a = ordreAvant(salA), b = ordreAvant(salB), res = {}, restants = [];
    var occupes = a.filter(function (p) { return plan[p.id]; });
    occupes.forEach(function (p, i) {
      if (i < b.length) res[b[i].id] = plan[p.id]; else restants.push(plan[p.id]);
    });
    return { plan: res, restants: restants };
  }

  /* ---------- placer, échanger, retirer ---------- */
  function placer(plan, idPlace, nom) {
    var p = Object.assign({}, plan), avant = null;
    Object.keys(p).forEach(function (id) { if (p[id] === nom) avant = id; });
    var occupant = p[idPlace];
    if (avant) delete p[avant];
    if (occupant && avant) p[avant] = occupant;        // échange
    p[idPlace] = nom;
    return p;
  }
  function retirer(plan, nom) {
    var p = Object.assign({}, plan);
    Object.keys(p).forEach(function (id) { if (p[id] === nom) delete p[id]; });
    return p;
  }
  // Retire du plan les noms qui ne sont plus dans la liste (élève parti, nom corrigé).
  function nettoyer(plan, noms) {
    var p = {}, ok = {};
    noms.forEach(function (n) { ok[n] = 1; });
    Object.keys(plan || {}).forEach(function (id) { if (ok[plan[id]]) p[id] = plan[id]; });
    return p;
  }

  return { SALLES: SALLES, lire: lire, salle: salle, court: court, courts: courts, lireListe: lireListe,
    proximite: proximite, conflits: conflits, tirer: tirer, transposer: transposer, ordreAvant: ordreAvant,
    placer: placer, retirer: retirer, nettoyer: nettoyer, hasard: hasard };
});
