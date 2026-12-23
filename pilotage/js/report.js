/* ============================================================
   report.js — feuilles de report des interros (étape 1 du suivi des élèves). Logique pure : ni réseau, ni page.

   Le modèle ({ format: "typweb.feuille.v1", … }) vient de commun/feuilles-report/generer.py : positions en mm des
   4 marques ArUco (46 à 49), du code (68 bits, imprimé en haut et en bas) et des cases de chaque ligne.
   - analyser(gris, l, h, modele, detecteur) : une page → pas une feuille, page suspecte, ou feuille lue ;
   - chaque ligne rend une valeur ET les raisons de douter : une valeur sans doute n'est jamais devinée ;
   - grouper(pages, …) : le scan d'une classe (feuille, copie, feuille, copie…) → un groupe par élève ;
   - total, competences, objectifs : calculs sur les valeurs ({ idLigne: valeur }).
   Les tickets de sortie (js/ticket.js, marques 42 à 45, plusieurs par page) emploient la même lecture : reperer, lireCodes, lireCase, jugerLigne.
   Fonctionne dans le navigateur (window.TypwebReport) et sous Node (tests).
   ============================================================ */
(function (racine, fabrique) {
  var m = fabrique();
  if (typeof module === "object" && module.exports) module.exports = m;
  else racine.TypwebReport = m;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var FORMAT_MODELE = "typweb.feuille.v1", FORMAT_PAQUET = "typweb.paquet.v1", SEUIL_ACQUIS = 0.6;

  /* ---------- code de la feuille (mêmes calculs que generer.py) ---------- */
  function hash16(t) {
    var o = new TextEncoder().encode(t), h = 0x811C9DC5;
    for (var i = 0; i < o.length; i++) h = Math.imul(h ^ o[i], 0x01000193) >>> 0;
    return ((h >>> 16) ^ (h & 0xFFFF)) >>> 0;
  }
  function cle(t) { return String(t || "").replace(/\s+/g, " ").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function hashNom(e) { return hash16(cle(e.nom) + "|" + cle(e.prenom)); }
  function hashClasse(c) { return hash16(c) & 0xFF; }
  function crc16(bits) {
    var c = 0xFFFF;
    for (var i = 0; i < bits.length; i++) c = ((c << 1) & 0xFFFF) ^ (((c >> 15) & 1) !== bits[i] ? 0x1021 : 0);
    return c;
  }
  function decoder(bits) {
    function n(a, b) { var v = 0; for (var i = a; i < b; i++) v = v * 2 + bits[i]; return v; }
    if (bits.length !== 68 || crc16(bits.slice(0, 52)) !== n(52, 68) || n(0, 4) !== 1) return null;
    return { interro: n(4, 20), classe: n(20, 28), numero: String(n(28, 36)), nom: n(36, 52) };
  }

  /* ---------- géométrie : mm de la feuille → pixels de l'image (moindres carrés) ---------- */
  function resoudre(A, b) {
    var n = b.length, i, j, k, p, t;
    for (i = 0; i < n; i++) {
      for (p = i, k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
      if (Math.abs(A[p][i]) < 1e-12) return null;
      t = A[i]; A[i] = A[p]; A[p] = t; t = b[i]; b[i] = b[p]; b[p] = t;
      for (k = i + 1; k < n; k++) { var f = A[k][i] / A[i][i]; for (j = i; j < n; j++) A[k][j] -= f * A[i][j]; b[k] -= f * b[i]; }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { t = b[i]; for (j = i + 1; j < n; j++) t -= A[i][j] * x[j]; x[i] = t / A[i][i]; }
    return x;
  }
  function homographie(src, dst, L, H) {
    var A = [], b = [], i, j, k;
    for (i = 0; i < 8; i++) { A.push([0, 0, 0, 0, 0, 0, 0, 0]); b.push(0); }
    for (k = 0; k < src.length; k++) {
      var x = src[k].x / 210, y = src[k].y / 297, u = dst[k].x / L, v = dst[k].y / H;
      [[[x, y, 1, 0, 0, 0, -x * u, -y * u], u], [[0, 0, 0, x, y, 1, -x * v, -y * v], v]].forEach(function (e) {
        for (i = 0; i < 8; i++) { b[i] += e[0][i] * e[1]; for (j = 0; j < 8; j++) A[i][j] += e[0][i] * e[0][j]; }
      });
    }
    var h = resoudre(A, b);
    if (!h) return null;
    return function (x, y) {
      x /= 210; y /= 297;
      var d = h[6] * x + h[7] * y + 1;
      return { x: (h[0] * x + h[1] * y + h[2]) / d * L, y: (h[3] * x + h[4] * y + h[5]) / d * H };
    };
  }

  /* ---------- lecture d'une page ---------- */
  function lecteur(gris, L, H, T) {
    return function (x, y) {               // niveau de gris (0 à 255) au point (x ; y) de la feuille, en mm
      var p = T(x, y), a = Math.floor(p.x - 0.5), b = Math.floor(p.y - 0.5), fx = p.x - 0.5 - a, fy = p.y - 0.5 - b;
      if (a < 0 || b < 0 || a + 1 >= L || b + 1 >= H) return 255;
      var i = b * L + a;
      return (gris[i] * (1 - fx) + gris[i + 1] * fx) * (1 - fy) + (gris[i + L] * (1 - fx) + gris[i + L + 1] * fx) * fy;
    };
  }
  function centile(v, p) { v.sort(function (a, b) { return a - b; }); return v[Math.min(v.length - 1, Math.floor(p * v.length))]; }

  function lireCode(g, code, y0, seuil, decode) {
    var bits = [], faible = 0, nb = code.bits || 68;
    for (var i = 0; i < nb; i++) {
      var cx = code.x + (i % code.colonnes + 0.5) * code.pas, cy = y0 + (Math.floor(i / code.colonnes) + 0.5) * code.pas, s = 0, n = 0;
      for (var a = -2; a <= 2; a++) for (var b = -2; b <= 2; b++) { s += g(cx + a * code.pas * 0.13, cy + b * code.pas * 0.13); n++; }
      s /= n;
      if (Math.abs(s - seuil) < 12) faible++;
      bits.push(s < seuil ? 1 : 0);
    }
    return faible > 6 ? null : (decode || decoder)(bits);
  }
  // Code imprimé deux fois : un seul lisible suffit ; deux lectures différentes → null.
  function lireCodes(g, code, seuil, decode) {
    var c = code.y.map(function (y) { return lireCode(g, code, y, seuil, decode); });
    return c[0] && c[1] && JSON.stringify(c[0]) !== JSON.stringify(c[1]) ? null : c[0] || c[1];
  }

  // Décalage local (mm) qui remet le contour imprimé de la case sur le trait : papier gondolé, scan un peu étiré.
  function recaler(g, c, cote, papier, noir) {
    function score(dx, dy) {
      var s = 0, pires = 1;
      [[0, 0, 1, 0], [0, 1, 1, 0], [0, 0, 0, 1], [1, 0, 0, 1]].forEach(function (d) {
        var t = 0;
        for (var k = 0; k < 14; k++) {
          var u = (k + 0.5) / 14;
          t += papier - g(c.x + dx + cote * (d[0] + d[2] * u), c.y + dy + cote * (d[1] + d[3] * u));
        }
        t = t / 14 / Math.max(1, papier - noir); s += t; if (t < pires) pires = t;
      });
      return { s: s / 4 + pires, pire: pires };
    }
    var m = { dx: 0, dy: 0, s: -9 }, a, b, r;
    for (a = -5; a <= 5; a++) for (b = -5; b <= 5; b++) {
      r = score(a * 0.24, b * 0.24);
      if (r.s - 0.004 * (Math.abs(a) + Math.abs(b)) > m.s) m = { dx: a * 0.24, dy: b * 0.24, s: r.s, pire: r.pire };
    }
    var c0 = m;
    for (a = -2; a <= 2; a++) for (b = -2; b <= 2; b++) {
      r = score(c0.dx + a * 0.08, c0.dy + b * 0.08);
      if (r.s > m.s) m = { dx: c0.dx + a * 0.08, dy: c0.dy + b * 0.08, s: r.s, pire: r.pire };
    }
    return m;
  }

  // Part encrée de l'intérieur d'une case → { encre, etat: "vide" | "croix" | "noircie" | "doute", trouvee }
  var VIDE = 0.012, CROIX = 0.05, CROIX_MAX = 0.48, NOIRCIE = 0.62;
  function lireCase(g, c, cote, noir) {
    var tour = [], k, u;
    for (k = 0; k < 20; k++) {
      u = -1 + (cote + 2) * k / 19;
      tour.push(g(c.x + u, c.y - 1.1), g(c.x + u, c.y + cote + 1.1), g(c.x - 1.1, c.y + u), g(c.x + cote + 1.1, c.y + u));
    }
    var papier = centile(tour, 0.75), r = recaler(g, c, cote, papier, noir);
    var marge = 0.75, n = Math.round((cote - 2 * marge) / 0.14), seuil = papier - Math.max(16, 0.17 * (papier - noir)), e = 0;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      var x = c.x + r.dx + marge + (i + 0.5) * (cote - 2 * marge) / n, y = c.y + r.dy + marge + (j + 0.5) * (cote - 2 * marge) / n;
      if (g(x, y) < seuil) e++;
    }
    e /= n * n;
    var trouvee = r.pire > 0.16 && papier - noir > 60;
    var etat = e < VIDE ? "vide" : e < CROIX ? "doute" : e <= CROIX_MAX ? "croix" : e < NOIRCIE ? "doute" : "noircie";
    return { encre: Math.round(e * 1000) / 1000, etat: trouvee ? etat : "doute", trouvee: trouvee };
  }

  function lireLigne(g, l, cote, noir) {
    return jugerLigne(l.cases, l.cases.map(function (c) { return lireCase(g, c, cote, noir); }));
  }
  // Ligne à une seule croix : defs = [{ v }], cases = lectures de lireCase, dans le même ordre.
  function jugerLigne(defs, cases) {
    var coches = [], doutes = [];
    cases.forEach(function (c, i) { if (c.etat === "croix") coches.push(i); });
    var noircies = cases.filter(function (c) { return c.etat === "noircie"; }).length;
    if (cases.some(function (c) { return !c.trouvee; })) doutes.push("case mal repérée");
    if (coches.length > 1) doutes.push(coches.length + " croix");
    if (!coches.length) doutes.push(noircies ? "case noircie, pas de croix" : "aucune croix");
    else if (noircies) doutes.push("case annulée");
    if (cases.some(function (c) { return c.trouvee && c.etat === "doute"; })) doutes.push("marque peu nette");
    return { valeur: coches.length === 1 ? defs[coches[0]].v : null, doutes: doutes, cases: cases };
  }

  // Marques vues (par : { id: détection }) → { raison } ou { g : lecteur en mm, T : mm → pixels, noir, seuil, ppmm, marques }
  function reperer(gris, L, H, marques, par) {
    var src = [], dst = [], noir = 0, blanc = 0, vus = 0, taille = 0, n = 0;
    marques.forEach(function (m) {
      var d = par[m.id];
      if (!d) return;
      vus++; taille += d.taille;
      [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(function (k, i) { src.push({ x: m.x + k[0] * m.cote, y: m.y + k[1] * m.cote }); dst.push(d.coins[i]); });
    });
    if (vus < 3) return { raison: vus + " marque(s) sur 4" };
    var T = homographie(src, dst, L, H), ecart = 0, ppmm = taille / vus / marques[0].cote;
    if (T) src.forEach(function (p, i) { var q = T(p.x, p.y); ecart = Math.max(ecart, Math.hypot(q.x - dst[i].x, q.y - dst[i].y)); });
    if (!T || ecart > 2 * ppmm) return { raison: "marques non alignées" };
    var g = lecteur(gris, L, H, T);
    marques.forEach(function (m) {
      if (!par[m.id]) return;
      var c = m.cote / 6;
      for (var k = 0; k < 6; k++) { noir += g(m.x + (k + 0.5) * c, m.y + 0.5 * c) + g(m.x + 0.5 * c, m.y + (k + 0.5) * c); blanc += g(m.x + (k + 0.5) * c, m.y + m.cote + 1.5) + g(m.x + m.cote + 1.5, m.y + (k + 0.5) * c); n += 2; }
    });
    return { g: g, T: T, noir: noir / n, seuil: (noir + blanc) / n / 2, ppmm: ppmm, marques: vus };
  }

  // Une page du scan → { genre: "copie" } | { genre: "suspecte", raison } | { genre: "feuille", code, lignes, coins, sens }
  function analyser(gris, L, H, modele, detecteur) {
    var dets = detecteur.detecter(gris, L, H), par = {}, vus = 0, taille = 0;
    modele.marques.forEach(function (m) {
      var d = dets.filter(function (x) { return x.id === m.id; }).sort(function (a, b) { return b.taille - a.taille; })[0];
      if (d) { par[m.id] = d; vus++; taille += d.taille; }
    });
    // une copie n'a aucune de ces marques ; un dessin d'élève peut en imiter une petite, jamais deux
    if (!vus || (vus === 1 && taille < 0.03 * Math.min(L, H))) return { genre: "copie" };
    var r = reperer(gris, L, H, modele.marques, par), lignes = {};
    if (r.raison) return { genre: "suspecte", raison: vus < 3 ? "feuille de report mal scannée ? " + r.raison : "les marques de la feuille ne sont pas alignées" };
    var code = lireCodes(r.g, modele.code, r.seuil), T = r.T;
    modele.lignes.forEach(function (l) { lignes[l.id] = lireLigne(r.g, l, modele.case, r.noir); });
    var haut = T(105, 0), bas = T(105, 297), angle = Math.atan2(haut.x - bas.x, bas.y - haut.y) * 180 / Math.PI;
    return { genre: "feuille", code: code, lignes: lignes, versPixels: T, sens: ((Math.round(angle / 90) * 90) + 360) % 360, ppmm: r.ppmm, marques: r.marques };
  }

  /* ---------- du scan aux élèves ---------- */
  // eleves : ceux de la classe ({ id, numero, nom, prenom }). → { eleve | null, doute }
  function identifier(code, modele, classe, eleves) {
    if (!code) return { eleve: null, doute: "code de la feuille illisible" };
    if (code.interro !== hash16(modele.slug)) return { eleve: null, doute: "feuille d'une autre interro", autre: true };
    if (code.classe !== hashClasse(classe)) return { eleve: null, doute: "feuille d'une autre classe", autre: true };
    var nom = eleves.filter(function (e) { return hashNom(e) === code.nom; });
    var exact = nom.filter(function (e) { return String(e.numero) === code.numero; });
    if (exact.length === 1) return { eleve: exact[0], doute: null };
    if (nom.length === 1) return { eleve: nom[0], doute: "le n° de carte a changé depuis l'impression" };
    return { eleve: null, doute: "élève absent de la liste (nom modifié depuis l'impression ?)" };
  }

  // pages : [{ n, genre, code, lignes, … }] dans l'ordre du scan.
  // → { groupes: [{ feuille, copie: [pages], eleve, doutes }], avant: [pages avant la première feuille], manquants, attendu, avis }
  function grouper(pages, modele, classe, eleves) {
    var groupes = [], avant = [], cours = null;
    pages.forEach(function (p) {
      if (p.genre === "feuille") {
        var i = identifier(p.code, modele, classe, eleves);
        cours = { feuille: p, copie: [], eleve: i.eleve, autre: !!i.autre, doutes: i.doute ? [i.doute] : [] };
        groupes.push(cours);
      } else if (cours) {
        cours.copie.push(p);
        if (p.genre === "suspecte") cours.doutes.push("page " + p.n + " : " + p.raison);
      } else avant.push(p);
    });
    // nombre de pages le plus fréquent : les autres sont signalés
    var nb = {}, attendu = 0;
    groupes.forEach(function (g) { var k = g.copie.length; nb[k] = (nb[k] || 0) + 1; });
    Object.keys(nb).forEach(function (k) { if (nb[k] > (nb[attendu] || 0) || (nb[k] === nb[attendu] && +k > attendu)) attendu = +k; });
    var pagesInterro = modele.versions.A.pages;
    groupes.forEach(function (g) {
      if (g.copie.length !== attendu) g.doutes.push(g.copie.length + " page(s) de copie au lieu de " + attendu);
      if (g.eleve && groupes.filter(function (x) { return x.eleve && x.eleve.id === g.eleve.id; }).length > 1) g.doutes.push("deux feuilles pour cet élève");
    });
    var avis = attendu < pagesInterro ? attendu + " page(s) par copie, alors que l'interro en compte " + pagesInterro + " : scan incomplet ?" : null;
    var vus = {}; groupes.forEach(function (g) { if (g.eleve) vus[g.eleve.id] = 1; });
    return { groupes: groupes, avant: avant, attendu: attendu, avis: avis, manquants: eleves.filter(function (e) { return !vus[e.id]; }) };
  }

  // Page de la copie qui montre la page p (1 = page de garde) de l'interro ; n : nombre de pages de copie. → indice ou -1
  function pageCopie(n, pagesInterro, p) {
    if (n < pagesInterro) return Math.min(p - 1, n - 1);
    var pas = Math.floor(n / pagesInterro);                    // 2 si la photocopieuse a scanné les versos
    if (pas > 2) pas = 2;
    return Math.min(n - 1, n - pas * pagesInterro + pas * (p - 1));
  }

  /* ---------- notes ---------- */
  function points(modele, l, valeurs) {
    var v = valeurs[l.id];
    if (v === null || v === undefined) return null;
    if (l.genre === "choix") {
      var ver = modele.versions[valeurs.version];
      if (!ver) return null;
      return v !== "" && ver.questions[l.question - 1].ok === v ? 1 : 0;      // "" : sans réponse
    }
    return +v;
  }
  function notees(modele) { return modele.lignes.filter(function (l) { return l.genre !== "version"; }); }
  function manque(modele, valeurs) {
    return modele.lignes.filter(function (l) { return valeurs[l.id] === null || valeurs[l.id] === undefined || !valide(l, valeurs[l.id]); }).map(function (l) { return l.id; });
  }
  function valide(l, v) { return (l.genre === "choix" && v === "") || l.cases.some(function (c) { return c.v === v; }); }
  function somme(modele, valeurs, garder) {
    var s = { points: 0, max: 0, complet: true };
    notees(modele).forEach(function (l) {
      if (garder && !garder(l)) return;
      var p = points(modele, l, valeurs);
      s.max += l.max; if (p === null) s.complet = false; else s.points += p;
    });
    return s;
  }
  function total(modele, valeurs) { return somme(modele, valeurs); }
  function competences(modele, valeurs) {
    return ["C", "A", "T"].map(function (c) { return Object.assign({ comp: c }, somme(modele, valeurs, function (l) { return l.comp === c; })); })
      .filter(function (x) { return x.max; });
  }
  // Objectifs (A1, C4…) d'après la version de l'élève. Les QCM comptés par compétence (« compte ») ne disent pas lesquels
  // sont justes : ils n'entrent pas dans le calcul ; un objectif vu seulement en QCM est « non mesuré » (acquis: null).
  // Une question qui a deux objectifs compte entière pour chacun ; un item de théorie peut avoir le sien (l.objectif).
  function objectifs(modele, valeurs) {
    var ver = modele.versions[valeurs.version], res = {};
    if (!ver) return [];
    ver.questions.forEach(function (q) { q.objectifs.forEach(function (o) { res[o] = res[o] || { objectif: o, points: 0, max: 0, complet: true }; }); });
    notees(modele).forEach(function (l) {
      if (!l.question) return;
      var p = points(modele, l, valeurs);
      (l.objectif ? [l.objectif] : ver.questions[l.question - 1].objectifs).forEach(function (o) { var r = res[o]; r.max += l.max; if (p === null) r.complet = false; else r.points += p; });
    });
    var ordre = "CAT";
    return Object.keys(res).map(function (o) {
      var r = res[o];
      r.acquis = !r.max || !r.complet ? null : r.points >= SEUIL_ACQUIS * r.max - 1e-9;
      return r;
    }).sort(function (a, b) { return ordre.indexOf(a.objectif.charAt(0)) - ordre.indexOf(b.objectif.charAt(0)) || parseInt(a.objectif.slice(1), 10) - parseInt(b.objectif.slice(1), 10); });
  }
  function fr(n) { return String(Math.round(n * 100) / 100).replace(".", ","); }

  function lirePaquet(texte) {
    var p = null;
    try { p = JSON.parse(texte); } catch (e) { p = null; }
    if (!p || p.format !== FORMAT_PAQUET || !p.modele || p.modele.format !== FORMAT_MODELE || !p.enonces || !p.enonces.A || !p.enonces.B)
      throw new Error("Ce fichier n'est pas un paquet d'interro (….paquet.json, produit par commun/feuilles-report/generer.py).");
    return p;
  }

  return { FORMAT_MODELE: FORMAT_MODELE, SEUIL_ACQUIS: SEUIL_ACQUIS, hash16: hash16, hashNom: hashNom, hashClasse: hashClasse, crc16: crc16, decoder: decoder,
           reperer: reperer, lireCodes: lireCodes, lireCase: lireCase, jugerLigne: jugerLigne,
           analyser: analyser, identifier: identifier, grouper: grouper, pageCopie: pageCopie, points: points, manque: manque, valide: valide,
           total: total, competences: competences, objectifs: objectifs, fr: fr, lirePaquet: lirePaquet };
});
