/* ============================================================
   ticket.js — tickets de sortie du mode autonomie (étape 4b du suivi des élèves). Logique pure : ni réseau, ni page.

   Tickets imprimés par commun/feuilles-report/tickets.py (même géométrie, même code : un test compare). Lecture : js/report.js.
   - lirePage(gris, l, h, detecteur) : tous les tickets d'une page, où qu'ils soient et dans tous les sens (découpés, à plusieurs
     sur la vitre, ou A4 pas encore coupé). Chaque ticket a 4 marques ArUco (42 à 45) ; la position et l'orientation d'une marque
     disent où est le centre de son ticket : c'est ce qui les regroupe.
   - interpreter(ticket) : valeurs, et tout ce qui n'est pas net à demander (aVoir) ; une valeur douteuse n'est jamais devinée ;
   - identifier(code, classes, eleves.js) : l'élève, dans toutes les classes importées ;
   - doublons, manquants : contrôle du scan.

   Données, chiffrées (js/coffre.js), un fichier par mois : eleves/tickets/AAAA-MM.json
     { format: "typweb.tickets.v1", mois, classes: { <classe>: { <AAAA-MM-JJ>: { <id élève>: { v, t } } } } }
     v = { uaa, ch, s: { id, num, t } | null (pas de réponse), fini: ["theorie", "exemples", "exercices", "autoeval"],
           ae: 0 à 4 | "non" (pas faite) | "" (pas de réponse), b: "écrit" | "" , bt: texte recopié, sig: true | false, src: "scan" | "main", img? }
     v = null : effacé ; t (ms) : la saisie la plus récente l'emporte, élève par élève.
     img : eleves/tickets/images/<img>.json = { format: "typweb.tickets.images.v1", images: { <id élève>: image } }, un par classe et par jour.
   ============================================================ */
(function (racine, fabrique) {
  var n = typeof require === "function";
  var m = fabrique(n ? require("./report.js") : racine.TypwebReport, n ? require("./outils.js") : racine.Pilotage.outils);
  if (typeof module === "object" && module.exports) module.exports = m;
  else racine.TypwebTicket = m;
})(typeof window !== "undefined" ? window : globalThis, function (R, O) {
  "use strict";
  var FORMAT = "typweb.tickets.v1", FORMAT_IMAGES = "typweb.tickets.images.v1", ORIGINE = "2026-07-31", PPMM = 6;

  /* ---------- géométrie (mm), comme tickets.py ---------- */
  var M = { l: 105, h: 148.5, case: 5.5, code: { x: 18.5, y: [6.5, 136], pas: 2, colonnes: 34, bits: 102 },
    marques: [[42, 6, 6], [43, 92, 6], [44, 92, 135.5], [45, 6, 135.5]].map(function (m) { return { id: m[0], x: m[1], y: m[2], cote: 7 }; }),
    sections: [], fini: [["theorie", 8, 86], ["exemples", 54, 86], ["exercices", 8, 93.5], ["autoeval", 54, 93.5]].map(function (c) { return { v: c[0], x: c[1], y: c[2] }; }),
    ae: [0, 1, 2, 3, 4].map(function (k) { return { v: k, x: 8 + 12.5 * k, y: 107 }; }).concat([{ v: "non", x: 72, y: 107 }]) };
  for (var k = 0; k < 10; k++) M.sections.push({ x: k % 2 ? 54 : 8, y: 40 + 8 * Math.floor(k / 2) });
  var FINI = { theorie: "la théorie", exemples: "les exemples", exercices: "les exercices", autoeval: "l'autoévaluation" };
  // zones écrites à la main, sans les lignes ni le cadre imprimés ; et morceaux du ticket montrés à l'écran
  var ECRIT = { bloque: [{ x: 33, y: 114.5, l: 63, h: 5 }, { x: 9, y: 122.5, l: 36, h: 7.4 }], signature: [{ x: 51.3, y: 125.8, l: 35.4, h: 7.2 }] };
  var ZONES = { tete: { x: 5, y: 14, l: 95, h: 16 }, s: { x: 5, y: 34, l: 95, h: 46 }, fini: { x: 5, y: 80, l: 95, h: 20.5 }, ae: { x: 5, y: 101, l: 95, h: 13 },
    bloque: { x: 5, y: 113.5, l: 95, h: 21 } };
  function place(i, n) { return n <= 5 ? 2 * i : i; }

  function decoder(bits) {
    function n(a, b) { var v = 0; for (var i = a; i < b; i++) v = v * 2 + bits[i]; return v; }
    if (bits.length !== 102 || R.crc16(bits.slice(0, 86)) !== n(86, 102) || n(0, 4) !== 2 || n(84, 86)) return null;
    var c = { cours: n(4, 20), ch: n(20, 24), n: n(24, 28), sections: n(28, 40), classe: n(40, 48), numero: String(n(48, 56)), nom: n(56, 72), jour: n(72, 84) };
    c.jour = c.jour ? O.ajouterJours(ORIGINE, c.jour) : null;
    return c.n > 0 && c.n <= 10 && c.ch ? c : null;
  }
  function empreinte(ids) { return R.hash16(ids.join(",")) & 0xFFF; }

  /* ---------- les tickets d'une page ---------- */
  // Chaque marque prédit le centre et la direction de son ticket ; marques d'accord → même ticket.
  function regrouper(dets) {
    var gs = [];
    dets.forEach(function (d) {
      var m = M.marques.filter(function (x) { return x.id === d.id; })[0];
      if (!m) return;
      var c = d.coins, ux = (c[1].x - c[0].x + c[2].x - c[3].x) / 2 / m.cote, uy = (c[1].y - c[0].y + c[2].y - c[3].y) / 2 / m.cote;
      var vx = (c[3].x - c[0].x + c[2].x - c[1].x) / 2 / m.cote, vy = (c[3].y - c[0].y + c[2].y - c[1].y) / 2 / m.cote;
      var a = M.l / 2 - m.x - m.cote / 2, b = M.h / 2 - m.y - m.cote / 2, e = d.taille / m.cote;
      var p = { x: d.centre.x + a * ux + b * vx, y: d.centre.y + a * uy + b * vy, ux: ux / e, uy: uy / e, e: e, d: d };
      var g = gs.filter(function (g) {
        return !g.par[d.id] && Math.hypot(g.x - p.x, g.y - p.y) < 25 * Math.min(g.e, e) && g.ux * p.ux + g.uy * p.uy > 0.85 && Math.max(g.e, e) < 1.6 * Math.min(g.e, e);
      }).sort(function (x, y) { return Math.hypot(x.x - p.x, x.y - p.y) - Math.hypot(y.x - p.x, y.y - p.y); })[0];
      if (!g) { g = { x: p.x, y: p.y, ux: p.ux, uy: p.uy, e: e, par: {}, n: 0 }; gs.push(g); }
      g.par[d.id] = d; g.n++;
      ["x", "y", "ux", "uy", "e"].forEach(function (c) { g[c] += (p[c] - g[c]) / g.n; });
    });
    return gs;
  }
  // Part de points nettement plus sombres que le papier (écriture) dans des rectangles en mm.
  function encre(g, zones, noir) {
    var v = [], s = 0;
    zones.forEach(function (z) { for (var y = z.y; y < z.y + z.h; y += 0.2) for (var x = z.x; x < z.x + z.l; x += 0.2) v.push(g(x, y)); });
    var t = v.slice().sort(function (a, b) { return a - b; }), papier = t[Math.floor(t.length * 0.75)], seuil = papier - Math.max(24, 0.25 * (papier - noir));
    v.forEach(function (x) { if (x < seuil) s++; });
    return s / v.length;
  }
  function redresser(g) {                                    // ticket remis droit, en gris, PPMM points par mm
    var l = Math.round(M.l * PPMM), h = Math.round(M.h * PPMM), o = new Uint8Array(l * h);
    for (var y = 0, i = 0; y < h; y++) for (var x = 0; x < l; x++) o[i++] = g((x + 0.5) / PPMM, (y + 0.5) / PPMM);
    return { l: l, h: h, gris: o };
  }
  // → [{ genre: "ticket", code, sections, fini, ae, bloque, signature, image } | { genre: "suspect", raison }], de haut en bas et de gauche à droite
  function lirePage(gris, L, H, detecteur) {
    return regrouper(detecteur.detecter(gris, L, H)).sort(function (a, b) { return Math.abs(a.y - b.y) > 60 * a.e ? a.y - b.y : a.x - b.x; }).map(function (z) {
      var r = R.reperer(gris, L, H, M.marques, z.par);
      if (r.raison) return { genre: "suspect", raison: r.raison };
      function lire(c) { return R.lireCase(r.g, c, M.case, r.noir); }
      return { genre: "ticket", code: R.lireCodes(r.g, M.code, r.seuil, decoder), sections: M.sections.map(lire), fini: M.fini.map(lire), ae: M.ae.map(lire),
               bloque: encre(r.g, ECRIT.bloque, r.noir), signature: encre(r.g, ECRIT.signature, r.noir), image: redresser(r.g), marques: r.marques };
    });
  }

  /* ---------- d'un ticket lu à des valeurs ---------- */
  // sections : { liste: [{ id, num, t }] } imprimées sur ce ticket (voir sections()). → { v, aVoir: [{ champ: "s" | "fini" | "ae", texte, lu }] }
  function interpreter(t, sections) {
    var n = t.code.n, a = [], v = { uaa: null, ch: t.code.ch, s: null, fini: [], ae: "", b: t.bloque > 0.004 ? "écrit" : "", bt: "", sig: t.signature > 0.004, src: "scan" };
    var i = [], s, e, f;
    for (var j = 0; j < n; j++) i.push(place(j, n));
    s = R.jugerLigne(i.map(function (x, j) { return { v: j }; }), i.map(function (x) { return t.sections[x]; }));
    if (s.doutes.length) a.push({ champ: "s", texte: s.doutes.join(", "), lu: s.valeur }); else v.s = sections[s.valeur];
    f = t.fini.map(function (c, k) { return { c: c, v: M.fini[k].v }; });
    v.fini = f.filter(function (x) { return x.c.etat === "croix"; }).map(function (x) { return x.v; });
    var d = f.filter(function (x) { return x.c.etat !== "croix" && x.c.etat !== "vide"; });
    if (d.length) a.push({ champ: "fini", texte: d.map(function (x) { return FINI[x.v] + " : " + (!x.c.trouvee ? "case mal repérée" : x.c.etat === "noircie" ? "case annulée" : "marque peu nette"); }).join(", "), lu: v.fini });
    e = R.jugerLigne(M.ae, t.ae);
    if (e.doutes.length) a.push({ champ: "ae", texte: e.doutes.join(", "), lu: e.valeur });
    else { v.ae = e.valeur; if (e.valeur === "non" && v.fini.indexOf("autoeval") >= 0 && !d.length) a.push({ champ: "ae", texte: "« pas faite », mais « l'autoévaluation » est cochée dans « j'ai fini »", lu: "non" }); }
    return { v: v, aVoir: a };
  }
  // Sections imprimées sur le ticket, d'après l'index.json du cours ; cours absent ou chapitre modifié depuis : numéros seuls.
  // index : { uaa, elements } ou null → { uaa, liste, sure }
  function sections(code, index) {
    var c = index && index.elements.filter(function (e) { return e.type === "chapitre" && e.num === String(code.ch); })[0];
    var l = c ? index.elements.filter(function (e) { return e.type === "section" && e.parent === c.id; }) : [];
    if (l.length === code.n && empreinte(l.map(function (e) { return e.id; })) === code.sections)
      return { sure: true, liste: l.map(function (e) { return { id: e.id, num: e.num, t: e.titre }; }) };
    var r = []; for (var i = 1; i <= code.n; i++) r.push({ id: null, num: code.ch + "." + i, t: "" });
    return { sure: false, liste: r };
  }
  function coursDe(code, uaas) { return uaas.filter(function (u) { return R.hash16(u) === code.cours; })[0] || null; }

  // classes : { <code>: { eleves: [{ id, numero, nom, prenom, parti? }] } } → { classe, eleve, doute }
  function identifier(code, classes) {
    if (!code) return { classe: null, eleve: null, doute: "code du ticket illisible" };
    var cs = Object.keys(classes).filter(function (c) { return R.hashClasse(c) === code.classe; }), r = [];
    cs.forEach(function (c) { classes[c].eleves.forEach(function (e) { if (R.hashNom(e) === code.nom) r.push({ classe: c, eleve: e, doute: null }); }); });
    if (r.length > 1) { var x = r.filter(function (y) { return String(y.eleve.numero) === code.numero; }); if (x.length === 1) r = x; }
    if (r.length === 1) return r[0];
    return { classe: cs.length === 1 ? cs[0] : null, eleve: null, doute: !cs.length ? "ticket d'une classe pas importée" : r.length ? "deux élèves du même nom" : "élève absent de la liste (nom modifié depuis l'impression ?)" };
  }

  /* ---------- fichiers du mois ---------- */
  function mois(jour) { return jour.slice(0, 7); }
  function chemin(mo) { return "eleves/tickets/" + mo + ".json"; }
  function cheminImages(id) { return "eleves/tickets/images/" + id + ".json"; }
  function vide(mo) { return { format: FORMAT, mois: mo, classes: {} }; }
  function valider(o, mo) {
    if (!o || o.format !== FORMAT || o.mois !== mo || !o.classes || typeof o.classes !== "object") throw new Error("Tickets de " + mo + " illisibles (format inattendu).");
    return o;
  }
  // op : { c: classe, j: jour, e: id élève, v, t } ; en place → true si quelque chose a changé.
  function appliquer(o, op) {
    var c = o.classes[op.c] = o.classes[op.c] || {}, j = c[op.j] = c[op.j] || {}, a = j[op.e];
    if (a ? a.t > op.t || JSON.stringify(a.v) === JSON.stringify(op.v) : op.v === null) return false;
    j[op.e] = { v: op.v, t: op.t }; return true;
  }
  function jour(o, classe, j) {                              // { <id élève>: v } ; les tickets effacés n'y sont pas
    var d = (o && o.classes[classe] && o.classes[classe][j]) || {}, r = {};
    Object.keys(d).forEach(function (e) { if (d[e].v) r[e] = d[e].v; }); return r;
  }
  function jours(objets, classe) {                           // [{ jour, tickets }], du plus récent au plus ancien
    var r = [];
    objets.forEach(function (o) { Object.keys((o && o.classes[classe]) || {}).forEach(function (j) { var d = jour(o, classe, j); if (Object.keys(d).length) r.push({ jour: j, tickets: d }); }); });
    return r.sort(function (a, b) { return a.jour < b.jour ? 1 : -1; });
  }

  /* ---------- textes, bilan d'un élève ---------- */
  function texteSection(s) { return s ? s.num + (s.t ? " " + s.t : "") : "section non indiquée"; }
  function texteFini(f) { return f.length ? ["theorie", "exemples", "exercices", "autoeval"].filter(function (k) { return f.indexOf(k) >= 0; }).map(function (k) { return FINI[k]; }).join(", ") : "rien de fini"; }
  function texteAe(ae) { return ae === "" ? "—" : ae === "non" ? "pas faite" : ae + "/4"; }
  // Tickets d'un élève dans la période, du plus récent au plus ancien : [{ jour, v }]
  function deLEleve(objets, classe, id, du, au) {
    return jours(objets, classe).filter(function (x) { return x.jour >= du && x.jour <= au && x.tickets[id]; }).map(function (x) { return { jour: x.jour, v: x.tickets[id] }; });
  }
  return { FORMAT: FORMAT, FORMAT_IMAGES: FORMAT_IMAGES, M: M, FINI: FINI, ZONES: ZONES, PPMM: PPMM, place: place, decoder: decoder, empreinte: empreinte, regrouper: regrouper,
           lirePage: lirePage, interpreter: interpreter, sections: sections, coursDe: coursDe, identifier: identifier,
           mois: mois, chemin: chemin, cheminImages: cheminImages, vide: vide, valider: valider, appliquer: appliquer, jour: jour, jours: jours,
           texteSection: texteSection, texteFini: texteFini, texteAe: texteAe, deLEleve: deLEleve };
});
