/* recap-pdf.js — mise en page A4 du récap de l'élève et de ses parents, et écriture du PDF. Aucune bibliothèque, aucun réseau.
   creer([contenu, …], options) → Uint8Array : un PDF ; chaque élève commence sur une nouvelle page, numérotée « 1 / 2 » pour lui seul.
   contenu : js/recap.js. Police : js/police-recap.js (intégrée au PDF ; texte sélectionnable). Unités : points, origine en haut à gauche. */
(function (racine, fabrique) {
  var n = typeof require === "function";
  var m = fabrique(n ? require("./police-recap.js") : racine.TypwebPoliceRecap);
  if (typeof module === "object" && module.exports) module.exports = m;
  else racine.TypwebRecapPdf = m;
})(typeof window !== "undefined" ? window : globalThis, function (POLICE) {
  "use strict";
  var LARG = 595.28, HAUT = 841.89, G = 48, D = LARG - 48, BAS = HAUT - 52;
  var ENCRE = "0.14 0.17 0.21", DOUX = "0.35 0.38 0.43", ARDOISE = "0.24 0.29 0.36", CUIVRE = "0.55 0.29 0.13", OLIVE = "0.27 0.37 0.22", LIGNE = "0.84 0.86 0.89", FOND = "0.95 0.955 0.965";
  var COMP = { C: "Connaître", A: "Appliquer", T: "Transférer" };

  /* ---------- texte ---------- */
  function signes(t) { return Array.from(String(t).normalize("NFC").replace(/\s/g, function (c) { return c === "\u00a0" || c === "\u202f" ? "\u00a0" : " "; })); }
  function signe(f, c) { var s = POLICE[f].signes; return s[c.codePointAt(0)] || s[63]; }      // signe absent : « ? »
  function largeur(t, f, corps) { return signes(t).reduce(function (n, c) { return n + signe(f, c)[1]; }, 0) * corps / 1000; }
  function hexa(t, f) { return signes(t).map(function (c) { return signe(f, c)[0].toString(16).padStart(4, "0"); }).join(""); }
  // Coupe aux espaces ordinaires ; un mot plus long que la ligne est coupé.
  function couper(t, f, corps, l) {
    var res = [], ligne = "";
    signes(t).join("").split(" ").filter(Boolean).forEach(function (mot) {
      var essai = ligne ? ligne + " " + mot : mot;
      if (largeur(essai, f, corps) <= l) { ligne = essai; return; }
      if (ligne) res.push(ligne);
      while (largeur(mot, f, corps) > l) { var c = Array.from(mot), k = c.length; while (k > 1 && largeur(c.slice(0, k).join(""), f, corps) > l) k--; res.push(c.slice(0, k).join("")); mot = c.slice(k).join(""); }
      ligne = mot;
    });
    if (ligne) res.push(ligne);
    return res;
  }

  /* ---------- mise en page ---------- */
  function n(x) { return String(Math.round(x * 100) / 100); }
  function fr(x) { return String(Math.round(x * 100) / 100).replace(".", ","); }
  function date(j, an) { return j.slice(8) + "/" + j.slice(5, 7) + (an ? "/" + j.slice(0, 4) : ""); }
  function pl(k, mot, pluriel) { return k + " " + (k > 1 ? pluriel || mot + "s" : mot); }

  function pages(c) {
    var res = [], ops, y;
    function page() { ops = []; res.push(ops); y = 50; }
    function place(h) { if (y + h > BAS) { page(); ecrire(c.prenom + " " + c.nom + " · suite", G, y + 9, "normal", 9, DOUX); y += 26; } }
    function ecrire(t, x, base, f, corps, coul) { ops.push("BT /" + (f === "gras" ? "F2" : "F1") + " " + n(corps) + " Tf " + (coul || ENCRE) + " rg " + n(x) + " " + n(HAUT - base) + " Td <" + hexa(t, f) + "> Tj ET"); }
    function rect(x, haut, l, h, coul) { ops.push(coul + " rg " + n(x) + " " + n(HAUT - haut - h) + " " + n(l) + " " + n(h) + " re f"); }
    // Paragraphe ; o : { f, corps, coul, x, l, avant, pas }
    function para(t, o) {
      o = o || {}; var corps = o.corps || 10, x = o.x || G, f = o.f || "normal", pas = o.pas || corps * 1.42, l = couper(t, f, corps, o.l || D - x);
      y += o.avant || 0;
      l.forEach(function (s, i) { place(pas); ecrire(s, x, y + corps, f, corps, o.coul); if (!i && o.puce) o.puce(y + corps); y += pas; });
    }
    function titre(t, suite) { y += 14; place(26 + (suite || 40)); ecrire(t, G, y + 14, "gras", 13.5, ARDOISE); y += 21; rect(G, y, D - G, .8, ARDOISE); y += 7; }

    page();
    ecrire("Récapitulatif de mathématiques", G, y + 11, "gras", 10.5, CUIVRE);
    var dr = "situation au " + date(c.au, true); ecrire(dr, D - largeur(dr, "normal", 10), y + 11, "normal", 10, DOUX); y += 20;
    para(c.prenom + " " + c.nom, { f: "gras", corps: 21, pas: 27 });
    para("Classe " + c.classe + " · " + (c.du.slice(5) === "08-01" ? "année " + c.du.slice(0, 4) + "-" + (+c.du.slice(0, 4) + 1) : "période du " + date(c.du, true) + " au " + date(c.au, true)), { coul: DOUX });

    /* interros */
    titre("Interros");
    if (!c.interros.length) para("Aucune interro enregistrée sur cette période.");
    c.interros.forEach(function (i, k) {
      if (k) { y += 7; }
      if (!i.total) { place(34); para(i.titre, { f: "gras", corps: 11.5 }); para(date(i.jour, true) + " · " + i.uaa + " · pas de résultat enregistré", { coul: DOUX, corps: 9.5 }); return; }
      var note = fr(i.total.points) + " / " + fr(i.total.max), ln = largeur(note, "gras", 15);
      place(34 + 17 * i.competences.length + 30);
      ecrire(note, D - ln, y + 15, "gras", 15, ENCRE);
      para(i.titre, { f: "gras", corps: 11.5, l: D - G - ln - 14 });
      para(date(i.jour, true) + " · " + i.uaa + (i.total.complet ? "" : " · résultat incomplet"), { coul: DOUX, corps: 9.5, l: D - G - ln - 14 });
      y += 4;
      i.competences.forEach(function (x) {
        var r = x.max ? x.points / x.max : 0, v = fr(x.points) + " / " + fr(x.max);
        ecrire(COMP[x.comp] || x.comp, G, y + 10, "normal", 10); rect(G + 78, y + 3, 230, 7, LIGNE); if (r > 0) rect(G + 78, y + 3, 230 * Math.min(1, r), 7, ARDOISE);
        ecrire(v, G + 318, y + 10, "gras", 10); y += 17;
      });
      [["Objectifs acquis", i.acquis, OLIVE, "✓"], ["Objectifs non acquis", i.non, CUIVRE, "→"]].forEach(function (g) {
        if (!g[1].length) return;
        y += 4; place(34); para(g[0], { f: "gras", corps: 10, coul: g[2] });
        g[1].forEach(function (o) {
          para((o.texte || "Objectif " + o.code) + (o.depuis ? " Acquis depuis : interro du " + date(o.depuis) + "." : ""), { x: G + 40, corps: 9.5, avant: 1, puce: function (b) { ecrire(g[3], G + 4, b, "gras", 9.5, g[2]); ecrire(o.code, G + 18, b, "gras", 9.5, DOUX); } });
        });
      });
      if (i.nonMesures.length) para("Vus dans cette interro, mais pas mesurés séparément : " + i.nonMesures.map(function (o) { return o.code; }).join(", ") + ".", { corps: 9, coul: DOUX, avant: 4 });
    });
    if (c.interros.some(function (i) { return i.total; }))
      para("Un objectif est acquis à partir de 60 % de ses points" + (c.interros.some(function (i) { return i.total && i.ecrit; }) ? ", comptés sur les questions écrites (sans les QCM)." : "."), { corps: 9, coul: DOUX, avant: 6 });

    /* matière manquée */
    titre(c.prenom + " a manqué");
    if (!c.presence.cours) para("Aucune présence relevée sur cette période.");
    else if (!c.manque.length) para("Aucune absence relevée.");
    c.manque.forEach(function (a) {
      y += 2; place(Math.min(200, 16 + a.matiere.reduce(function (k, u) { return k + 15 * (1 + u.lignes.length + (u.devoirs.length ? 1 : 0)); }, 0)));
      ecrire(date(a.jour), G, y + 10, "gras", 10);
      if (a.rattrape) { var t = "rattrapé ✓"; ecrire(t, D - largeur(t, "gras", 9.5), y + 10, "gras", 9.5, OLIVE); }
      var x = G + 44, l = D - x - 70;
      if (!a.matiere.length) para("Pas de matière notée ce jour-là.", { x: x, l: l, coul: DOUX });
      a.matiere.forEach(function (u) {
        para(u.titre, { x: x, l: l, f: "gras" }); u.lignes.forEach(function (w) { para(w, { x: x, l: l, corps: 9.5 }); });
        if (u.devoirs.length) para("Devoirs : " + (u.devoirs.length > 1 ? "exos " : "exo ") + u.devoirs.join(", "), { x: x, l: l, corps: 9.5 });
      });
      y += 3;
    });
    if (c.manque.some(function (a) { return a.matiere.length; })) para("Déf. : définition ; Prop. : propriété ; Rem. : remarque ; Ex. : exemple ; Act. : activité ; exo : exercice. Les numéros sont ceux des notes de cours.", { corps: 9, coul: DOUX, avant: 3 });

    /* en classe */
    titre("En classe", 60);
    var p = c.presence, q = c.prepas, lc = (D - G - 14) / 2, haut = y;
    [["Présence", p.cours ? p.present + " / " + p.cours : "—", p.cours ? pl(p.absent, "absence") + ", " + pl(p.retard, "retard") : "pas de relevé"],
     ["Préparations faites", q.cours ? q.faite + " / " + q.cours : "—", q.cours ? pl(q.non, "pas faite", "pas faites") + ", " + q.partielle + " en partie" : "pas de relevé"]].forEach(function (x, k) {
      var g = G + k * (lc + 14); rect(g, haut, lc, 52, FOND);
      ecrire(x[0], g + 12, haut + 18, "gras", 9.5, DOUX); ecrire(x[1], g + 12, haut + 40, "gras", 17); ecrire(x[2], g + 14 + largeur(x[1], "gras", 17) + 8, haut + 39, "normal", 9.5, DOUX);
    });
    y = haut + 52;
    para("Seuls les cours où le relevé a été fait sont comptés ; un retard compte comme une présence.", { corps: 9, coul: DOUX, avant: 6 });

    res.forEach(function (o, k) {                                  // pied de page
      ops = o; ecrire(c.prenom + " " + c.nom + " · " + c.classe, G, HAUT - 28, "normal", 8.5, DOUX);
      var t = (k + 1) + " / " + res.length; ecrire(t, D - largeur(t, "normal", 8.5), HAUT - 28, "normal", 8.5, DOUX);
    });
    return res.map(function (o) { return o.join("\n"); });
  }

  /* ---------- fichier PDF ---------- */
  function octets(b64) { var s = atob(b64), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function chaine(t) { var r = "FEFF"; for (var i = 0; i < t.length; i++) r += t.charCodeAt(i).toString(16).padStart(4, "0"); return "<" + r.toUpperCase() + ">"; }
  function versUnicode(f) {
    var l = Object.keys(POLICE[f].signes).map(function (u) { var h = ""; Array.from(String.fromCodePoint(+u)).join("").split("").forEach(function (c) { h += c.charCodeAt(0).toString(16).padStart(4, "0"); }); return "<" + POLICE[f].signes[u][0].toString(16).padStart(4, "0") + "> <" + h + ">"; }), b = "";
    for (var i = 0; i < l.length; i += 100) { var m = l.slice(i, i + 100); b += m.length + " beginbfchar\n" + m.join("\n") + "\nendbfchar\n"; }
    return "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /R def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n" + b + "endcmap\nend\nend";
  }
  function creer(contenus, titre) {
    var enc = new TextEncoder(), objets = [null, null], corps = [];
    function objet(t, flux) { objets.push({ t: t, flux: flux }); return objets.length; }     // → numéro
    function fluxTexte(s) { var u = enc.encode(s); return objet("<< /Length " + u.length + " >>", u); }
    var polices = ["normal", "gras"].map(function (f) {
      var P = POLICE[f], z = octets(P.ttf), nom = "RECAPP+Recap-" + (f === "gras" ? "SemiBold" : "Regular"), w = [];
      Object.keys(P.signes).forEach(function (u) { w[P.signes[u][0]] = P.signes[u][1]; }); for (var i = 0; i < w.length; i++) if (w[i] === undefined) w[i] = 586;
      var fichier = objet("<< /Length " + z.length + " /Length1 " + P.taille + " /Filter /FlateDecode >>", z);
      var desc = objet("<< /Type /FontDescriptor /FontName /" + nom + " /Flags 4 /FontBBox [-1000 -400 2600 1200] /ItalicAngle 0 /Ascent " + P.haut + " /Descent " + P.bas + " /CapHeight 727 /StemV " + (f === "gras" ? 120 : 80) + " /FontFile2 " + fichier + " 0 R >>");
      var cid = objet("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /" + nom + " /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor " + desc + " 0 R /CIDToGIDMap /Identity /W [0 [" + w.join(" ") + "]] >>");
      return objet("<< /Type /Font /Subtype /Type0 /BaseFont /" + nom + " /Encoding /Identity-H /DescendantFonts [" + cid + " 0 R] /ToUnicode " + fluxTexte(versUnicode(f)) + " 0 R >>");
    });
    var kids = [];
    contenus.forEach(function (c) { pages(c).forEach(function (s) {
      var f = fluxTexte(s);
      kids.push(objet("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + LARG + " " + HAUT + "] /Resources << /Font << /F1 " + polices[0] + " 0 R /F2 " + polices[1] + " 0 R >> >> /Contents " + f + " 0 R >>"));
    }); });
    var info = objet("<< /Title " + chaine(titre || "Récapitulatif de mathématiques") + " >>");
    objets[0] = { t: "<< /Type /Catalog /Pages 2 0 R /Lang (fr-BE) /ViewerPreferences << /DisplayDocTitle true >> >>" };
    objets[1] = { t: "<< /Type /Pages /Count " + kids.length + " /Kids [" + kids.map(function (k) { return k + " 0 R"; }).join(" ") + "] >>" };
    var pos = 0, table = [];
    function met(x) { var u = typeof x === "string" ? enc.encode(x) : x; corps.push(u); pos += u.length; }
    met("%PDF-1.7\n"); met(new Uint8Array([37, 226, 227, 207, 211, 10]));
    objets.forEach(function (o, i) { table.push(pos); met((i + 1) + " 0 obj\n" + o.t + "\n"); if (o.flux) { met("stream\n"); met(o.flux); met("\nendstream\n"); } met("endobj\n"); });
    var x = pos;
    met("xref\n0 " + (objets.length + 1) + "\n0000000000 65535 f \n" + table.map(function (p) { return String(p).padStart(10, "0") + " 00000 n \n"; }).join("") + "trailer\n<< /Size " + (objets.length + 1) + " /Root 1 0 R /Info " + info + " 0 R >>\nstartxref\n" + x + "\n%%EOF\n");
    var r = new Uint8Array(pos), i = 0; corps.forEach(function (u) { r.set(u, i); i += u.length; });
    return r;
  }

  return { creer: creer, couper: couper, largeur: largeur, pages: pages };
});
