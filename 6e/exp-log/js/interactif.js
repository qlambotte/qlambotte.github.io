/* ============================================================
   interactif.js — figures interactives génériques (module typweb
   « interactif »). Chaque figure est un <div class="ia" data-ia="…"
   data-cfg='{…}'> généré depuis les notes Typst :
     suite      #suite-graphe   points, escalier, toile, bande de convergence,
                                curseurs sur les paramètres (raison, premier terme…)
                nuage…          (module suites) termes dévoilés un à un ; figure fixe,
                                points cachés (réponse) ou reliés
     droite     droite graduée  termes reportés sur une droite (réponse cachée ou donnée)
     rangs      axe des rangs   se repérer : terme suivant, précédent…
     tangente   #tangente       tangente mobile, sécante, graphe de f'
     trigo      #cercle-trigo   cercle trigonométrique ↔ graphe
     log        #repere-log     échelle linéaire / semi-log / log-log
     riemann    #riemann        rectangles, trapèzes, somme ↔ intégrale
     binomiale  #loi-binomiale  diagramme en bâtons, P(X = k), P(X ≤ k)
     normale    #loi-normale    courbe, aire P(a ≤ X ≤ b)
     galton     #galton         planche de Galton : billes animées, cases, B(n ; p), Pascal
     densite    #batons-densite histogramme d'aires (h, P/h) → densité ; répartition
     approx     #approx-normale B(n ; p) et N(np ; √(npq)) : P(a ≤ X ≤ b) exacte / approchée
   Aucune dépendance. Couleurs : variables CSS du thème (clair/sombre).
   Les fonctions arrivent sous forme d'expression JavaScript en x
   (traduite depuis x => … par typweb) ou d'un échantillon de points.
   ============================================================ */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";

  // ------------------------------------------------------------ outils
  function fmt(v, d) {
    if (v === Infinity) return "+∞";
    if (v === -Infinity) return "−∞";
    if (!isFinite(v)) return "—";
    d = d == null ? 3 : d;
    var m = Math.pow(10, d), r = Math.round(v * m) / m;
    if (Object.is(r, -0)) r = 0;
    return String(r).replace(".", ",").replace("-", "−");
  }
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function h(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function fonction(c) {
    if (!c) return null;
    if (c.js) {
      try { var f = new Function("x", "return (" + c.js + ");"); f(0); return function (x) { var y = f(x); return typeof y === "number" ? y : NaN; }; } catch (e) {}
    }
    if (c.ech && c.ech.length) {             // échantillon [[x, y], …] (null = hors domaine)
      var pts = c.ech;
      return function (x) {
        var lo = 0, hi = pts.length - 1;
        if (x < pts[0][0] || x > pts[hi][0]) return NaN;
        while (hi - lo > 1) { var m = (lo + hi) >> 1; if (pts[m][0] <= x) lo = m; else hi = m; }
        var a = pts[lo], b = pts[hi];
        if (a[1] == null || b[1] == null) return NaN;
        return a[1] + (b[1] - a[1]) * (x - a[0]) / ((b[0] - a[0]) || 1);
      };
    }
    return null;
  }
  function curseur(label, min, max, pas, val, onInput, unite) {
    var w = h("label", "ia-curseur");
    var t = h("span", "ia-lab", label);
    var r = h("input"); r.type = "range"; r.min = min; r.max = max; r.step = pas; r.value = val;
    var v = h("span", "ia-val");
    function maj() { v.textContent = (unite ? unite(+r.value) : fmt(+r.value, 3)); onInput(+r.value); }
    r.addEventListener("input", maj);
    w.appendChild(t); w.appendChild(r); w.appendChild(v);
    w.maj = maj; w.input = r;
    return w;
  }
  function bouton(txt, on) { var b = h("button", "ia-btn", txt); b.type = "button"; b.addEventListener("click", on); return b; }
  function ctrl() { return h("div", "ia-ctrl"); }
  function info() { return h("div", "ia-info"); }

  // Repère : graduations « rondes », grille en tirets, axes, échelles log facultatives
  function pasRond(etendue, n) {
    var brut = etendue / (n || 6), e = Math.pow(10, Math.floor(Math.log10(brut))), m = brut / e;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e;
  }
  function Repere(parent, o) {
    var W = o.w || 520, H = o.h || 340, M = { g: 44, d: 14, h: 14, b: 30 };
    var R = { xmin: o.xmin, xmax: o.xmax, ymin: o.ymin, ymax: o.ymax, xlog: !!o.xlog, ylog: !!o.ylog };
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, "class": "ia-svg", role: "img" });
    parent.appendChild(svg);
    var fond = el("g", {}, svg), corps = el("g", {}, svg), dessus = el("g", {}, svg);
    function tx(x) { return R.xlog ? Math.log10(x) : x; }
    function ty(y) { return R.ylog ? Math.log10(y) : y; }
    R.X = function (x) { return M.g + (tx(x) - tx(R.xmin)) / (tx(R.xmax) - tx(R.xmin)) * (W - M.g - M.d); };
    R.Y = function (y) { return H - M.b - (ty(y) - ty(R.ymin)) / (ty(R.ymax) - ty(R.ymin)) * (H - M.h - M.b); };
    R.Xinv = function (px) { var t = tx(R.xmin) + (px - M.g) / (W - M.g - M.d) * (tx(R.xmax) - tx(R.xmin)); return R.xlog ? Math.pow(10, t) : t; };
    R.svg = svg; R.corps = corps; R.dessus = dessus; R.W = W; R.H = H; R.M = M;
    function pasFixe(min, max, pas) {         // graduations imposées (pas donné dans les notes)
      var t = [];
      for (var k = Math.ceil(min / pas - 1e-9); k * pas <= max + 1e-9; k++) t.push(Math.abs(k * pas) < 1e-12 ? 0 : k * pas);
      return t;
    }
    function graduations(min, max, log, n) {
      var t = [];
      if (log) {
        for (var p = Math.floor(Math.log10(min)); p <= Math.ceil(Math.log10(max)); p++) {
          var v = Math.pow(10, p); if (v >= min * 0.999 && v <= max * 1.001) t.push(v);
        }
        return t;
      }
      var s = pasRond(max - min, n);
      for (var v2 = Math.ceil(min / s) * s; v2 <= max + 1e-9; v2 += s) t.push(Math.abs(v2) < 1e-12 ? 0 : v2);
      return t;
    }
    R.dessinerAxes = function () {
      while (fond.firstChild) fond.removeChild(fond.firstChild);
      var gx = o.sansgrad ? [] : (o.xpas && !R.xlog) ? pasFixe(R.xmin, R.xmax, o.xpas) : graduations(R.xmin, R.xmax, R.xlog, o.nx || 8),
          gy = o.sansgrad ? [] : (o.ypas && !R.ylog) ? pasFixe(R.ymin, R.ymax, o.ypas) : graduations(R.ymin, R.ymax, R.ylog, o.ny || 6);
      gx.forEach(function (v) {
        el("line", { x1: R.X(v), y1: M.h, x2: R.X(v), y2: H - M.b, "class": "ia-grille" }, fond);
        var t = el("text", { x: R.X(v), y: H - M.b + 16, "class": "ia-grad", "text-anchor": "middle" }, fond);
        t.textContent = R.xlog ? "10" + exposant(Math.round(Math.log10(v))) : fmt(v, 3);
      });
      gy.forEach(function (v) {
        el("line", { x1: M.g, y1: R.Y(v), x2: W - M.d, y2: R.Y(v), "class": "ia-grille" }, fond);
        var t = el("text", { x: M.g - 5, y: R.Y(v) + 4, "class": "ia-grad", "text-anchor": "end" }, fond);
        t.textContent = R.ylog ? "10" + exposant(Math.round(Math.log10(v))) : fmt(v, 3);
      });
      function mineures(min, max) {
        var t = [];
        for (var p = Math.floor(Math.log10(min)); p < Math.ceil(Math.log10(max)); p++)
          for (var k = 2; k <= 9; k++) { var v = k * Math.pow(10, p); if (v > min && v < max) t.push(v); }
        return t;
      }
      if (R.xlog) mineures(R.xmin, R.xmax).forEach(function (v) { el("line", { x1: R.X(v), y1: M.h, x2: R.X(v), y2: H - M.b, "class": "ia-grille ia-grille-fine" }, fond); });
      if (R.ylog) mineures(R.ymin, R.ymax).forEach(function (v) { el("line", { x1: M.g, y1: R.Y(v), x2: W - M.d, y2: R.Y(v), "class": "ia-grille ia-grille-fine" }, fond); });
      if (!R.ylog && R.ymin <= 0 && R.ymax >= 0) el("line", { x1: M.g, y1: R.Y(0), x2: W - M.d, y2: R.Y(0), "class": "ia-axe" }, fond);
      else el("line", { x1: M.g, y1: H - M.b, x2: W - M.d, y2: H - M.b, "class": "ia-axe" }, fond);
      if (!R.xlog && R.xmin <= 0 && R.xmax >= 0) el("line", { x1: R.X(0), y1: M.h, x2: R.X(0), y2: H - M.b, "class": "ia-axe" }, fond);
      else el("line", { x1: M.g, y1: M.h, x2: M.g, y2: H - M.b, "class": "ia-axe" }, fond);
      if (o.xlabel) { var a = el("text", { x: W - M.d, y: H - M.b - 6, "class": "ia-lab-axe", "text-anchor": "end" }, fond); a.textContent = o.xlabel; }
      if (o.ylabel) { var b = el("text", { x: M.g + 6, y: M.h + 10, "class": "ia-lab-axe" }, fond); b.textContent = o.ylabel; }
    };
    R.vider = function () { while (corps.firstChild) corps.removeChild(corps.firstChild); while (dessus.firstChild) dessus.removeChild(dessus.firstChild); };
    R.courbe = function (f, cls, x0, x1, parent) {
      x0 = x0 == null ? R.xmin : x0; x1 = x1 == null ? R.xmax : x1;
      var n = 500, d = "", avant = null, lo = R.ymin - (R.ymax - R.ymin) * 3, hi = R.ymax + (R.ymax - R.ymin) * 3;
      for (var i = 0; i <= n; i++) {
        var x = R.xlog ? Math.pow(10, Math.log10(x0) + (Math.log10(x1) - Math.log10(x0)) * i / n) : x0 + (x1 - x0) * i / n;
        var y = f(x);
        var ok = isFinite(y) && y > lo && y < hi && (!R.ylog || y > 0);
        if (ok && avant !== null && Math.abs(R.Y(y) - R.Y(avant)) > H * 1.5) ok = false;   // saut (asymptote)
        if (ok) { d += (avant === null ? "M" : "L") + R.X(x).toFixed(1) + " " + R.Y(y).toFixed(1); avant = y; }
        else avant = null;
      }
      return el("path", { d: d, "class": cls || "ia-courbe" }, parent || corps);
    };
    R.point = function (x, y, cls, r, parent) { return el("circle", { cx: R.X(x), cy: R.Y(y), r: r || 4, "class": cls || "ia-pt" }, parent || corps); };
    R.segment = function (x1, y1, x2, y2, cls, parent) { return el("line", { x1: R.X(x1), y1: R.Y(y1), x2: R.X(x2), y2: R.Y(y2), "class": cls || "ia-seg" }, parent || corps); };
    R.clip = function () {
      var id = "iac" + Math.random().toString(36).slice(2, 8);
      var cp = el("clipPath", { id: id }, svg);
      el("rect", { x: M.g, y: M.h, width: W - M.g - M.d, height: H - M.h - M.b }, cp);
      corps.setAttribute("clip-path", "url(#" + id + ")");
    };
    R.dessinerAxes(); R.clip();
    return R;
  }
  function exposant(n) {
    var s = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
    return String(n).split("").map(function (c) { return s[c] || c; }).join("");
  }
  function legende(host, cfg) { if (cfg.legende) host.appendChild(h("div", "ia-legende", cfg.legende)); }

  // ------------------------------------------------------------ suites
  // Fonction d'une suite qui dépend de paramètres (curseurs) : expression JS en x
  // et en les noms des paramètres, évaluée avec leurs valeurs courantes P.
  function fonctionP(spec, noms, P) {
    if (!spec) return null;
    if (!noms.length || !spec.js) return fonction(spec);
    var F;
    try { F = new Function(["x"].concat(noms).join(","), "return (" + spec.js + ");"); } catch (e) { return fonction(spec); }
    return function (x) {
      var y = F.apply(null, [x].concat(noms.map(function (n) { return P[n]; })));
      return typeof y === "number" ? y : NaN;
    };
  }
  // Étiquette d'un terme : "u", ["u", "0"] (indice) → éléments <tspan> du SVG.
  function etiquette(t, lab) {
    if (Array.isArray(lab)) {
      t.textContent = lab[0];
      if (lab[1] != null && lab[1] !== "") {
        var sub = el("tspan", { "baseline-shift": "sub", "font-size": "75%" }, t); sub.textContent = lab[1];
      }
    } else t.textContent = lab == null ? "" : String(lab);
    return t;
  }
  // Réponse cachée dans une figure : groupe .rep (dévoilé par reponses.js, par
  // « Tout afficher » de l'encadré, ou par le bouton de la figure).
  function groupeReponse(parent) { return el("g", { "class": "ia-rep rep" }, parent); }
  function boutonReponse(host) {
    var b = bouton("voir la réponse", function () {
      var vu = !b.classList.contains("on");
      host.querySelectorAll(".ia-rep").forEach(function (g) { g.classList.toggle("vu", vu); });
      b.classList.toggle("on", vu); b.textContent = vu ? "cacher la réponse" : "voir la réponse";
    });
    var cc = ctrl(); cc.appendChild(b); host.appendChild(cc);
    return b;
  }

  function suite(host, c) {
    var noms = c.params || [], P = {};
    (c.curseurs || []).forEach(function (k) { P[k.nom] = k.val; });
    var f = null, g = null;
    function fonctions() { f = fonctionP(c.u, noms, P); g = fonctionP(c.rec, noms, P); }
    fonctions();
    var pts = c.points || null;                  // valeurs données : [[n, u_n], …]
    if (pts) { pts = pts.slice().sort(function (p, q) { return p[0] - q[0]; }); c.n0 = c.n0 != null ? c.n0 : pts[0][0]; c.nmax = c.nmax || pts[pts.length - 1][0]; }
    var n0 = c.n0 || 0, nmax = c.nmax || 10;
    function premier() { return c.rec && P.u0 != null ? P.u0 : c.u0; }
    function terme(n) {
      if (pts) { for (var i = 0; i < pts.length; i++) if (pts[i][0] === n) return pts[i][1]; return NaN; }
      if (f) return f(n);
      var u = premier();
      for (var k = n0; k < n; k++) u = g(u);
      return u;
    }
    var vals = [];
    // termes calculés bien au-delà de la figure : le rang d'entrée dans la bande peut être grand
    var LOIN = c.limite != null ? 10000 : 60;
    function calculer() {
      vals = [];
      if (pts) { for (var n = n0; n <= nmax; n++) vals.push(terme(n)); return; }
      if (f) { for (var m = n0; m <= Math.max(nmax, n0 + LOIN); m++) vals.push(f(m)); return; }
      var u = premier();
      for (var k = n0; k <= Math.max(nmax, n0 + LOIN); k++) { vals.push(u); u = g(u); }
    }
    calculer();
    var serie2 = c.points2 || [];
    var ymin, ymax;
    function fenetre() {
      var vis = vals.slice(0, nmax - n0 + 1).filter(isFinite).concat(serie2.map(function (p) { return p[1]; }));
      if (c.zero) vis.push(0);
      var ref = c.limite != null ? c.limite : vis[0];
      ymin = c.ymin != null ? c.ymin : Math.min.apply(null, vis.concat([ref]));
      ymax = c.ymax != null ? c.ymax : Math.max.apply(null, vis.concat([ref]));
      if (ymin === ymax) { ymin -= 1; ymax += 1; }
      var marge = (ymax - ymin) * 0.08; if (c.ymin == null) ymin -= marge; if (c.ymax == null) ymax += marge;
    }
    fenetre();
    var nfin = pts ? pts[pts.length - 1][0] : nmax;       // dernier terme connu
    var fixe = !!(c.fixe || c.cache);                     // figure fixe (données à lire, réponse)
    var mode = c.mode || "points", N = (pts || fixe) ? nfin : Math.min(nmax, n0 + 5),
        eps = c.limite != null ? (c.bande != null ? c.bande : (ymax - ymin) / 8) : 0;
    var zone = h("div", "ia-zone"); host.appendChild(zone);
    var R = null, Rt = null;
    function construire() {
      zone.innerHTML = "";
      if (mode === "toile") {
        var lo = c.xmin != null ? c.xmin : Math.min(ymin, 0), hi = c.xmax != null ? c.xmax : ymax;
        Rt = Repere(zone, { xmin: lo, xmax: hi, ymin: lo, ymax: hi, w: 420, h: 420, xlabel: "x", ylabel: "y" });
        R = null;
      } else {
        R = Repere(zone, { xmin: n0 - 0.5, xmax: nmax + 0.5, ymin: ymin, ymax: ymax, xlabel: c.xlabel || "n",
          ylabel: c.ylabel || (c.nom ? c.nom + "ₙ" : "uₙ"), nx: Math.min(nmax - n0 + 1, 12),
          xpas: c.xpas, ypas: c.ypas, w: c.largeur, h: c.hauteur });
        Rt = null;
      }
      dessiner();
    }
    function dessiner() {
      if (R) {
        R.vider();
        if (c.zero && ymin < 0 && ymax > 0) R.segment(n0 - 0.5, 0, nmax + 0.5, 0, "ia-asym");
        if (c.limite != null) {
          el("rect", { x: R.X(n0 - 0.5), y: R.Y(c.limite + eps), width: R.X(nmax + 0.5) - R.X(n0 - 0.5), height: Math.max(0, R.Y(c.limite - eps) - R.Y(c.limite + eps)), "class": "ia-bande" }, R.corps);
          R.segment(n0 - 0.5, c.limite, nmax + 0.5, c.limite, "ia-asym");
        }
        var rang = null;
        if (c.limite != null) {        // rang à partir duquel tous les termes (calculés) restent dans la bande
          for (var k = vals.length - 1; k >= 0; k--) { if (!(Math.abs(vals[k] - c.limite) < eps - 1e-9 * Math.max(1, Math.abs(c.limite)))) { rang = n0 + k + 1; break; } }   // écart strictement inférieur (arrondis flottants)
          if (rang === null) rang = n0;
          if (rang > n0 + vals.length - 1) rang = Infinity;      // encore hors de la bande au dernier terme calculé
        }
        var cible = c.cache ? groupeReponse(R.corps) : R.corps;
        if (c.relie) {
          var d = "";
          for (var n1 = n0; n1 <= N; n1++) { var u1 = vals[n1 - n0]; if (isFinite(u1)) d += (d ? "L" : "M") + R.X(n1).toFixed(1) + " " + R.Y(u1).toFixed(1); }
          el("path", { d: d, "class": "ia-relie" }, cible);
        }
        for (var n = n0; n <= N; n++) {
          var u = vals[n - n0];
          if (!isFinite(u)) continue;
          if (mode === "escalier" && n < N) {
            R.segment(n, u, n + 1, u, "ia-escalier", cible); R.segment(n + 1, u, n + 1, vals[n + 1 - n0], "ia-escalier", cible);
          }
          var dedans = c.limite != null && rang !== null && n >= rang;
          R.point(n, u, dedans ? "ia-pt ia-pt-ok" : "ia-pt", fixe ? 4 : 4.5, cible);
        }
        serie2.forEach(function (p) {
          if (p[0] > N) return;
          var X = R.X(p[0]), Y = R.Y(p[1]);
          el("path", { d: "M" + (X - 4) + " " + (Y - 4) + "L" + (X + 4) + " " + (Y + 4) + "M" + (X - 4) + " " + (Y + 4) + "L" + (X + 4) + " " + (Y - 4), "class": "ia-croix" }, cible);
        });
        if (fixe) return;
        txt.innerHTML = "<b>" + (c.nom || "u") + "<sub>" + N + "</sub> = " + fmt(vals[N - n0], 4) + "</b>" +
          (c.limite != null ? " · bande de demi-largeur ε = " + fmt(eps, 4) + " autour de " + fmt(c.limite, 4) +
            (rang === Infinity ? " : les " + vals.length + " premiers termes ne restent pas tous dans la bande"
              : " : tous les termes restent dans la bande à partir du rang <b>" + rang + "</b>") : "");
      } else {
        Rt.vider();
        Rt.courbe(g, "ia-courbe");
        Rt.courbe(function (x) { return x; }, "ia-asym");
        var u2 = premier(), dd = "M" + Rt.X(u2).toFixed(1) + " " + Rt.Y(Math.max(Rt.ymin, 0)).toFixed(1);
        for (var k2 = n0; k2 < N; k2++) {
          var v = g(u2);
          dd += "L" + Rt.X(u2).toFixed(1) + " " + Rt.Y(v).toFixed(1) + "L" + Rt.X(v).toFixed(1) + " " + Rt.Y(v).toFixed(1);
          u2 = v;
        }
        el("path", { d: dd, "class": "ia-toile" }, Rt.corps);
        var u3 = premier();
        for (var k3 = n0; k3 <= N; k3++) { Rt.point(u3, 0 >= Rt.ymin && 0 <= Rt.ymax ? 0 : Rt.ymin, "ia-pt", 3.5); u3 = g(u3); }
        txt.innerHTML = "Toile : on part de " + (c.nom || "u") + "<sub>" + n0 + "</sub> sur l'axe, on monte jusqu'à la courbe de f, puis on revient sur la droite y = x pour lire le terme suivant. " +
          "<b>" + (c.nom || "u") + "<sub>" + N + "</sub> = " + fmt(vals[N - n0], 4) + "</b>";
      }
      var lignes = [];
      for (var m = n0; m <= N; m++) lignes.push("<tr><td>" + m + "</td><td>" + fmt(vals[m - n0], 5) + "</td></tr>");
      table.innerHTML = "<tr><th>n</th><th>" + (c.nom || "u") + "<sub>n</sub></th></tr>" + lignes.join("");
    }
    if (fixe) {                                     // figure fixe : ni curseur ni texte
      construire();
      if (c.cache) boutonReponse(host);
      return;
    }
    var txt = info(), table = h("table", "ia-table"), boite = h("div", "ia-tab-boite"); boite.appendChild(table); boite.hidden = true;
    var cc = ctrl();
    var cN = curseur("termes jusqu'au rang n =", n0, nfin, 1, N, function (v) { N = v; dessiner(); }, function (v) { return String(v); });
    cc.appendChild(cN);
    var cEps = null;
    if (c.limite != null) cc.appendChild(cEps = curseur("ε =", (ymax - ymin) / 200, (ymax - ymin) / 3, (ymax - ymin) / 400, eps, function (v) { eps = v; dessiner(); }, function (v) { return fmt(v, 3); }));
    var cp = null;
    if (c.curseurs && c.curseurs.length) {          // paramètres de la suite (raison, premier terme…)
      cp = ctrl();
      c.curseurs.forEach(function (k) {
        cp.appendChild(curseur((k.etiquette || k.nom) + " =", k.min, k.max, k.pas, k.val, function (v) {
          P[k.nom] = v; fonctions(); calculer();
          if (c.ymin == null || c.ymax == null) { fenetre(); construire(); } else dessiner();
        }));
      });
    }
    var modes = ctrl();
    [["points", "points"], ["escalier", "escalier"]].concat(g ? [["toile", "toile (récurrence)"]] : []).forEach(function (m) {
      var b = bouton(m[1], function () {
        mode = m[0]; if (cEps) cEps.hidden = mode === "toile";
        construire(); [].forEach.call(modes.children, function (x) { x.classList.toggle("on", x === b); });
      });
      if (m[0] === mode) b.classList.add("on");
      modes.appendChild(b);
    });
    modes.appendChild(bouton("tableau de valeurs", function () { boite.hidden = !boite.hidden; }));
    host.appendChild(cc); if (cp) host.appendChild(cp); host.appendChild(modes); host.appendChild(txt); host.appendChild(boite);
    construire(); cN.maj();
    if (cp) [].forEach.call(cp.children, function (x) { x.maj(); });
  }

  // ------------------------------------------------------------ droite graduée
  // c = { min, max, pas, valeurs: [[v, étiquette], …], cache: bool }
  function droite(host, c) {
    var W = c.largeur || 560, H = 92, G = 26, D = 34, Y0 = 58;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, "class": "ia-svg ia-droite", role: "img" });
    host.appendChild(svg);
    function X(v) { return G + (v - c.min) / (c.max - c.min) * (W - G - D); }
    el("line", { x1: G - 10, y1: Y0, x2: W - 8, y2: Y0, "class": "ia-axe" }, svg);
    el("path", { d: "M" + (W - 8) + " " + Y0 + "l-8 -4v8z", "class": "ia-fleche" }, svg);
    for (var k = 0; c.min + k * c.pas <= c.max + 1e-9; k++) {
      var v = c.min + k * c.pas;
      el("line", { x1: X(v), y1: Y0 - 5, x2: X(v), y2: Y0 + 5, "class": "ia-axe" }, svg);
      var t = el("text", { x: X(v), y: Y0 + 20, "class": "ia-grad", "text-anchor": "middle" }, svg); t.textContent = fmt(v, 4);
    }
    var cible = c.cache ? groupeReponse(svg) : svg;
    // étiquettes trop proches : on les décale en hauteur (alternance)
    var vs = (c.valeurs || []).slice().sort(function (a, b) { return a[0] - b[0]; }), dernier = -1e9, haut = 0;
    vs.forEach(function (p) {
      var x = X(p[0]);
      haut = (x - dernier < 22) ? 1 - haut : 0; dernier = x;
      el("circle", { cx: x, cy: Y0, r: 4.5, "class": "ia-pt" }, cible);
      etiquette(el("text", { x: x, y: Y0 - 12 - 16 * haut, "class": "ia-etiq", "text-anchor": "middle" }, cible), p[1]);
    });
    if (c.cache) boutonReponse(host);
  }

  // ------------------------------------------------------------ axe des rangs
  // c = { rangs: [3, 4, …], reperes: [[rang, étiquette, toujours], …], vertical: bool }
  function rangs(host, c) {
    var r = c.rangs, mn = Math.min.apply(null, r), mx = Math.max.apply(null, r), pas = 64, V = !!c.vertical;
    var L = (mx - mn) * pas + 90, W = V ? 200 : L + 40, H = V ? L + 30 : 96;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, "class": "ia-svg ia-rangs", role: "img" });
    svg.style.maxWidth = W + "px";
    host.appendChild(svg);
    function P(k) { var d = (k - mn) * pas + 40; return V ? [70, H - 20 - d] : [20 + d, 62]; }
    var a = P(mn - 0.5), b = P(mx + 0.9);
    el("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], "class": "ia-axe" }, svg);
    var t0 = el("text", V ? { x: b[0], y: b[1] - 8, "class": "ia-lab-axe", "text-anchor": "middle" } : { x: b[0] + 6, y: b[1] + 4, "class": "ia-lab-axe" }, svg);
    t0.textContent = V ? "rang" : "n";
    r.forEach(function (k) {
      var p = P(k);
      el("line", V ? { x1: p[0] - 5, y1: p[1], x2: p[0] + 5, y2: p[1], "class": "ia-axe" } : { x1: p[0], y1: p[1] - 5, x2: p[0], y2: p[1] + 5, "class": "ia-axe" }, svg);
      var t = el("text", V ? { x: p[0] - 12, y: p[1] + 4, "class": "ia-grad", "text-anchor": "end" } : { x: p[0], y: p[1] + 20, "class": "ia-grad", "text-anchor": "middle" }, svg);
      t.textContent = String(k);
    });
    var rep = null;
    (c.reperes || []).forEach(function (q) {
      var p = P(q[0]), cible = svg;
      if (!q[2]) { if (!rep) rep = groupeReponse(svg); cible = rep; }
      el("circle", { cx: p[0], cy: p[1], r: 4.5, "class": q[2] ? "ia-pt ia-pt-donne" : "ia-pt" }, cible);
      etiquette(el("text", V ? { x: p[0] + 14, y: p[1] + 5, "class": "ia-etiq" } : { x: p[0], y: p[1] - 14, "class": "ia-etiq", "text-anchor": "middle" }, cible), q[1]);
    });
    if (rep) boutonReponse(host);
  }

  // ------------------------------------------------------------ tangente
  function tangente(host, c) {
    var f = fonction(c.f), a = c.a != null ? c.a : (c.xmin + c.xmax) / 2, hh = 1, voirSec = !!c.secante, voirDer = false;
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: "x", ylabel: "y" });
    function der(x) { var e = 1e-5; return (f(x + e) - f(x - e)) / (2 * e); }
    var trace = [];
    function dessiner() {
      R.vider();
      R.courbe(f, "ia-courbe");
      if (voirDer) {
        R.courbe(der, "ia-courbe2");
      }
      var ya = f(a), m = der(a);
      if (isFinite(ya) && isFinite(m)) {
        R.courbe(function (x) { return ya + m * (x - a); }, "ia-tangente");
        if (voirSec) {
          var yb = f(a + hh), ms = (yb - ya) / hh;
          R.courbe(function (x) { return ya + ms * (x - a); }, "ia-secante");
          R.point(a + hh, yb, "ia-pt ia-pt2", 4.5);
        }
        if (voirDer) R.point(a, m, "ia-pt ia-pt2", 4.5);
        R.point(a, ya, "ia-pt", 5.5);
      }
      txt.innerHTML = "a = " + fmt(a, 3) + " · f(a) = " + fmt(ya, 4) + " · <b>pente de la tangente f′(a) ≈ " + fmt(m, 4) + "</b>" +
        (voirSec ? " · pente de la sécante (f(a+h) − f(a))/h = " + fmt((f(a + hh) - ya) / hh, 4) : "");
    }
    var txt = info(), cc = ctrl();
    var ca = curseur("a =", c.xmin, c.xmax, pasRond(c.xmax - c.xmin, 6) / 100, a, function (v) { a = v; dessiner(); });
    var ch = curseur("h =", -2, 2, 0.01, hh, function (v) { hh = Math.abs(v) < 1e-3 ? 1e-3 : v; dessiner(); });
    ch.hidden = !voirSec;
    cc.appendChild(ca); cc.appendChild(ch);
    var bs = ctrl();
    bs.appendChild(bouton("sécante", function () { voirSec = !voirSec; ch.hidden = !voirSec; this.classList.toggle("on", voirSec); dessiner(); }));
    bs.appendChild(bouton("graphe de f′", function () { voirDer = !voirDer; this.classList.toggle("on", voirDer); dessiner(); }));
    if (voirSec) bs.firstChild.classList.add("on");
    host.appendChild(cc); host.appendChild(bs); host.appendChild(txt);
    ca.maj(); ch.maj();
  }

  // ------------------------------------------------------------ cercle trigonométrique
  function trigo(host, c) {
    var fn = c.fonction || "sin", t = c.angle != null ? c.angle : Math.PI / 3;
    var zone = h("div", "ia-trigo"); host.appendChild(zone);
    var C = Repere(zone, { xmin: -1.3, xmax: 1.3, ymin: -1.3, ymax: 1.3, w: 300, h: 300, nx: 4, ny: 4 });
    var G = Repere(zone, { xmin: 0, xmax: 2 * Math.PI, ymin: -1.3, ymax: 1.3, w: 460, h: 300, xlabel: "θ", nx: 8, ny: 4 });
    var sinf = Math.sin, cosf = Math.cos;
    function dessiner() {
      C.vider(); G.vider();
      el("circle", { cx: C.X(0), cy: C.Y(0), r: C.X(1) - C.X(0), "class": "ia-courbe ia-cercle" }, C.corps);
      var x = cosf(t), y = sinf(t);
      el("path", { d: "M" + C.X(0) + " " + C.Y(0) + "L" + C.X(0.3) + " " + C.Y(0) + "A" + (C.X(0.3) - C.X(0)) + " " + (C.X(0.3) - C.X(0)) + " 0 " + (t % (2 * Math.PI) > Math.PI ? 1 : 0) + " 0 " + C.X(0.3 * x) + " " + C.Y(0.3 * y), "class": "ia-angle" }, C.corps);
      C.segment(0, 0, x, y, "ia-seg");
      if (fn !== "cos") C.segment(x, 0, x, y, "ia-sin");
      if (fn !== "sin") C.segment(0, 0, x, 0, "ia-cos");
      C.point(x, y, "ia-pt", 5);
      if (fn !== "cos") { G.courbe(sinf, "ia-fantome"); G.courbe(sinf, "ia-sin-c", 0, t); G.segment(t, 0, t, sinf(t), "ia-sin"); G.point(t, sinf(t), "ia-pt", 4.5); }
      if (fn !== "sin") { G.courbe(cosf, "ia-fantome"); G.courbe(cosf, "ia-cos-c", 0, t); G.segment(t, 0, t, cosf(t), "ia-cos"); G.point(t, cosf(t), "ia-pt ia-pt2", 4.5); }
      var deg = t * 180 / Math.PI;
      txt.innerHTML = "θ = " + fmt(deg, 1) + "° = " + fmt(t / Math.PI, 3) + " π rad" +
        (fn !== "cos" ? " · <span class='ia-sin-t'>sin θ = " + fmt(y, 4) + "</span>" : "") +
        (fn !== "sin" ? " · <span class='ia-cos-t'>cos θ = " + fmt(x, 4) + "</span>" : "");
    }
    var txt = info(), cc = ctrl();
    var ct = curseur("θ =", 0, 2 * Math.PI, Math.PI / 180, t, function (v) { t = v; dessiner(); }, function (v) { return fmt(v * 180 / Math.PI, 0) + "°"; });
    cc.appendChild(ct);
    var bs = ctrl();
    [["sin", "sinus"], ["cos", "cosinus"], ["les-deux", "les deux"]].forEach(function (m) {
      var b = bouton(m[1], function () { fn = m[0]; [].forEach.call(bs.children, function (x) { x.classList.toggle("on", x === b); }); dessiner(); });
      if (m[0] === fn) b.classList.add("on");
      bs.appendChild(b);
    });
    host.appendChild(cc); host.appendChild(bs); host.appendChild(txt);
    ct.maj();
  }

  // Bascule vers une ordonnée LINÉAIRE d'un repère prévu en log : on ne garde pas
  // le haut de la dernière décade (10 000 pour des données qui montent à 2 000),
  // mais un plafond rond du même ordre de grandeur que la plus grande valeur
  // (2 000 → 2 500 ; 50 000 → 55 000).
  function plafondLineaire(v) {
    if (!(v > 0) || !isFinite(v)) return null;
    var s = Math.pow(10, Math.floor(Math.log10(v))) / 2;
    return Math.ceil(v * 1.05 / s - 1e-9) * s;
  }
  // Plus grande valeur : celle des points de données s'il y en a (la courbe peut
  // sortir du cadre), sinon celle des courbes sur [x0, x1].
  function maxDonnees(fs, pts, x0, x1, ymaxLog) {
    var m = -Infinity;
    pts.forEach(function (y) { if (isFinite(y)) m = Math.max(m, y); });
    if (m > -Infinity) return m;
    fs.forEach(function (f) {
      if (!f.f) return;
      var a = f.de != null ? Math.max(x0, f.de) : x0, b = f.a != null ? Math.min(x1, f.a) : x1;
      for (var i = 0; i <= 200; i++) {
        var y = f.f(a + (b - a) * i / 200);
        if (isFinite(y) && y <= ymaxLog * 1.0001) m = Math.max(m, y);
      }
    });
    return m > -Infinity ? m : null;
  }

  // ------------------------------------------------------------ repère log
  function replog(host, c) {
    var fs = (c.fonctions || []).map(fonction), ech = c.echelle || "semilog", zone = h("div", "ia-zone");
    host.appendChild(zone);
    function construire() {
      zone.innerHTML = "";
      var ylog = ech === "semilog" || ech === "loglog", xlog = ech === "loglog";
      var ymin = ylog ? c.ymin : Math.min(0, c.ymin), xmin = c.xmin, ymax = c.ymax;
      if (!ylog) {
        var mx = maxDonnees(fs.map(function (f) { return { f: f }; }), (c.points || []).map(function (p) { return p[1]; }), c.xmin, c.xmax, c.ymax);
        var pl = plafondLineaire(mx); if (pl && pl < c.ymax) ymax = pl;
      }
      var R = Repere(zone, { xmin: xmin, xmax: c.xmax, ymin: ymin, ymax: ymax, xlog: xlog, ylog: ylog, xlabel: c.xlabel || "x", ylabel: c.ylabel || "y" });
      fs.forEach(function (f, k) { if (f) R.courbe(f, k ? "ia-courbe2" : "ia-courbe"); });
      (c.points || []).forEach(function (p) { if (!ylog || p[1] > 0) R.point(p[0], p[1], "ia-pt", 4); });
      txt.textContent = ech === "lineaire" ? "Échelle linéaire sur les deux axes." :
        ech === "semilog" ? "Échelle logarithmique en ordonnée : chaque graduation vaut 10 fois la précédente. Une exponentielle y devient une droite." :
          "Échelle logarithmique sur les deux axes : une fonction puissance y devient une droite.";
    }
    var txt = info(), bs = ctrl();
    [["lineaire", "linéaire"], ["semilog", "semi-log"], ["loglog", "log-log"]].forEach(function (m) {
      if (m[0] === "loglog" && c.xmin <= 0) return;
      var b = bouton(m[1], function () { ech = m[0]; [].forEach.call(bs.children, function (x) { x.classList.toggle("on", x === b); }); construire(); });
      if (m[0] === ech) b.classList.add("on");
      bs.appendChild(b);
    });
    host.appendChild(bs); host.appendChild(txt);
    construire();
  }

  // ------------------------------------------------------------ sommes de Riemann
  function riemann(host, c) {
    if (c.encadrement) return encadrement(host, c);
    if (c.methode === "libre") return riemannLibre(host, c);
    var f = fonction(c.f), n = c.n || 4, meth = c.methode || "gauche";
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: c.xlabel || "x", ylabel: c.ylabel || "y" });
    function integrale() {                    // Simpson, 2000 sous-intervalles
      var N = 2000, s = 0, dx = (c.b - c.a) / N;
      for (var i = 0; i <= N; i++) s += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * f(c.a + i * dx);
      return s * dx / 3;
    }
    var I = integrale();
    function dessiner() {
      R.vider();
      var dx = (c.b - c.a) / n, S = 0;
      for (var i = 0; i < n; i++) {
        var x0 = c.a + i * dx, x1 = x0 + dx, y;
        if (meth === "trapezes") {
          var y0 = f(x0), y1 = f(x1); S += (y0 + y1) / 2 * dx;
          el("path", { d: "M" + R.X(x0) + " " + R.Y(0) + "L" + R.X(x0) + " " + R.Y(y0) + "L" + R.X(x1) + " " + R.Y(y1) + "L" + R.X(x1) + " " + R.Y(0) + "Z", "class": y0 + y1 >= 0 ? "ia-rect" : "ia-rect ia-neg" }, R.corps);
          continue;
        }
        y = f(meth === "gauche" ? x0 : meth === "droite" ? x1 : (x0 + x1) / 2);
        S += y * dx;
        el("rect", { x: R.X(x0), y: Math.min(R.Y(y), R.Y(0)), width: R.X(x1) - R.X(x0), height: Math.abs(R.Y(y) - R.Y(0)), "class": y >= 0 ? "ia-rect" : "ia-rect ia-neg" }, R.corps);
      }
      R.courbe(f, "ia-courbe");
      txt.innerHTML = "n = " + n + " · <i>S</i><sub>" + n + "</sub> (somme des aires signées) = <b>" + fmt(S, 5) + "</b> · intégrale ≈ " + fmt(I, 5) + " · écart = " + fmt(S - I, 5);
    }
    var txt = info(), cc = ctrl();
    var cn = curseur("n =", 1, c.nmax || 100, 1, n, function (v) { n = v; dessiner(); }, function (v) { return String(v); });
    cc.appendChild(cn);
    var bs = ctrl();
    [["gauche", "à gauche"], ["droite", "à droite"], ["milieu", "au milieu"], ["trapezes", "trapèzes"]].forEach(function (m) {
      var b = bouton(m[1], function () { meth = m[0]; [].forEach.call(bs.children, function (x) { x.classList.toggle("on", x === b); }); dessiner(); });
      if (m[0] === meth) b.classList.add("on");
      bs.appendChild(b);
    });
    host.appendChild(cc); if (c.boutons !== false) host.appendChild(bs); host.appendChild(txt);
    cn.maj();
  }

  // Approximations par défaut et par excès (#riemann(…, methode: "defaut" | "exces" | "encadrement")) :
  // sur chaque morceau, plus petite et plus grande valeur de f (24 points par morceau).
  function encadrement(host, c) {
    var f = fonction(c.f), n = c.n || 4, meth = { defaut: "defaut", exces: "exces" }[c.methode] || "deux";
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: c.xlabel || "x", ylabel: c.ylabel || "y" });
    function bornes(x0, x1) {
      var lo = Infinity, hi = -Infinity;
      for (var k = 0; k <= 24; k++) { var y = f(x0 + (x1 - x0) * k / 24); if (isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } }
      return [lo, hi];
    }
    function rect(x0, x1, y, cls) {
      el("rect", { x: R.X(x0), y: Math.min(R.Y(y), R.Y(0)), width: R.X(x1) - R.X(x0), height: Math.abs(R.Y(y) - R.Y(0)), "class": cls + (y < 0 ? " ia-neg" : "") }, R.corps);
    }
    function dessiner() {
      R.vider();
      var dx = (c.b - c.a) / n, s = 0, S = 0;
      for (var i = 0; i < n; i++) {
        var x0 = c.a + i * dx, x1 = x0 + dx, mm = bornes(x0, x1);
        s += mm[0] * dx; S += mm[1] * dx;
        if (meth !== "defaut") rect(x0, x1, mm[1], meth === "deux" ? "ia-rect ia-rect-exces" : "ia-rect");
        if (meth !== "exces") rect(x0, x1, mm[0], "ia-rect");
      }
      R.courbe(f, "ia-courbe");
      dern = [n, s, S];
      txt.innerHTML = "n = " + n + (meth !== "exces" ? " · somme par défaut <i>D</i><sub>" + n + "</sub> = <b>" + fmt(s, 4) + "</b>" : "") +
        (meth !== "defaut" ? " · somme par excès <i>E</i><sub>" + n + "</sub> = <b>" + fmt(S, 4) + "</b>" : "") +
        (meth === "deux" ? " · écart <i>E</i><sub>" + n + "</sub> − <i>D</i><sub>" + n + "</sub> = " + fmt(S - s, 4) : "");
    }
    // tableau des valeurs notées (n, Dₙ, Eₙ, Eₙ − Dₙ) : l'élève compare d'un n à l'autre
    var dern = null, notes = [], tab = h("div", "ia-info");
    function tableau() {
      if (!notes.length) { tab.innerHTML = ""; return; }
      var t = '<div class="ia-tab-boite"><table class="ia-table"><tr><th><i>n</i></th><th><i>D<sub>n</sub></i></th><th><i>E<sub>n</sub></i></th><th><i>E<sub>n</sub></i> − <i>D<sub>n</sub></i></th></tr>';
      notes.forEach(function (r) { t += "<tr><td>" + r[0] + "</td><td>" + fmt(r[1], 4) + "</td><td>" + fmt(r[2], 4) + "</td><td>" + fmt(r[2] - r[1], 4) + "</td></tr>"; });
      tab.innerHTML = t + "</table></div>";
    }
    var txt = info(), cc = ctrl();
    var cn = curseur("n =", 1, c.nmax || 100, 1, n, function (v) { n = v; dessiner(); }, function (v) { return String(v); });
    cc.appendChild(cn);
    var bs = ctrl();
    [["defaut", "par défaut"], ["exces", "par excès"], ["deux", "les deux"]].forEach(function (m) {
      var b = bouton(m[1], function () { meth = m[0]; [].forEach.call(bs.children, function (x) { x.classList.toggle("on", x === b); }); dessiner(); });
      if (m[0] === meth) b.classList.add("on");
      bs.appendChild(b);
    });
    var bn = ctrl(), rg = cn.querySelector("input");
    [4, 8, 16, 100].forEach(function (k) {
      if (k > (c.nmax || 100)) return;
      bn.appendChild(bouton("n = " + k, function () { rg.value = k; cn.maj(); }));
    });
    bn.appendChild(bouton("noter dans le tableau", function () {
      if (!dern) return;
      notes = notes.filter(function (r) { return r[0] !== dern[0]; }).concat([dern.slice()]);
      notes.sort(function (p, q) { return p[0] - q[0]; });
      tableau();
    }));
    bn.appendChild(bouton("effacer", function () { notes = []; tableau(); }));
    host.appendChild(cc); host.appendChild(bs); host.appendChild(bn); host.appendChild(txt); host.appendChild(tab);
    cn.maj();
  }


  // ------------------------------------------------------------ outils communs (lot 3, Intégrales)
  function integraleNum(f, a, b) {          // Simpson adaptatif (sauts permis)
    if (a === b) return 0;
    var sg = 1; if (b < a) { var t = a; a = b; b = t; sg = -1; }
    function s1(u, v) { return (v - u) * (f(u) + 4 * f((u + v) / 2) + f(v)) / 6; }
    function ad(u, v, S, prof) {
      var m = (u + v) / 2, L = s1(u, m), Rr = s1(m, v);
      if (prof >= 25 || Math.abs(L + Rr - S) < 1e-11) return L + Rr;
      return ad(u, m, L, prof + 1) + ad(m, v, Rr, prof + 1);
    }
    var N = 200, d = (b - a) / N, tot = 0;
    for (var i = 0; i < N; i++) { var u = a + i * d; tot += ad(u, u + d, s1(u, u + d), 0); }
    return sg * tot;
  }
  function bornesMorceau(f, x0, x1) {
    var lo = Infinity, hi = -Infinity;
    for (var k = 0; k <= 24; k++) { var y = f(x0 + (x1 - x0) * k / 24); if (isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } }
    return [lo, hi];
  }
  function rectangle(R, x0, x1, y0, y1, cls) {
    el("rect", { x: R.X(x0), y: Math.min(R.Y(y0), R.Y(y1)), width: R.X(x1) - R.X(x0), height: Math.abs(R.Y(y1) - R.Y(y0)), "class": cls }, R.corps);
  }
  function zoneSous(R, f, lo, hi, cls) {     // zone entre le graphique et l'axe sur [lo ; hi]
    if (Math.abs(hi - lo) < 1e-12) return;
    if (hi < lo) { var t = lo; lo = hi; hi = t; }
    var n = 200, d = "M" + R.X(lo).toFixed(1) + " " + R.Y(0).toFixed(1);
    for (var i = 0; i <= n; i++) { var x = lo + (hi - lo) * i / n, y = f(x); d += "L" + R.X(x).toFixed(1) + " " + R.Y(isFinite(y) ? y : 0).toFixed(1); }
    el("path", { d: d + "L" + R.X(hi).toFixed(1) + " " + R.Y(0).toFixed(1) + "Z", "class": cls }, R.corps);
  }
  function choix(host, liste, val, on) {     // boutons exclusifs
    var bs = ctrl();
    liste.forEach(function (m) {
      var b = bouton(m[1], function () { [].forEach.call(bs.children, function (x) { x.classList.toggle("on", x === b); }); on(m[0]); });
      if (m[0] === val) b.classList.add("on");
      bs.appendChild(b);
    });
    host.appendChild(bs);
    return bs;
  }

  // riemann(…, methode: "libre") : un nombre dᵢ choisi dans chaque morceau (position
  // commune, ou au hasard) ; Sₙ reste toujours entre Dₙ et Eₙ (rectangles en tirets).
  function riemannLibre(host, c) {
    var f = fonction(c.f), n = c.n || 4, pos = 0.5, hasard = null;
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: c.xlabel || "x", ylabel: c.ylabel || "y" });
    var I = integraleNum(f, c.a, c.b);
    function dessiner() {
      R.vider();
      var dx = (c.b - c.a) / n, S = 0, D = 0, E = 0;
      if (!hasard || hasard.length !== n) hasard = null;
      for (var i = 0; i < n; i++) {
        var x0 = c.a + i * dx, x1 = x0 + dx, mm = bornesMorceau(f, x0, x1);
        var d = x0 + dx * (hasard ? hasard[i] : pos), y = f(d);
        S += y * dx; D += mm[0] * dx; E += mm[1] * dx;
        rectangle(R, x0, x1, 0, mm[1], "ia-rect-cadre");
        rectangle(R, x0, x1, 0, mm[0], "ia-rect-cadre");
        rectangle(R, x0, x1, 0, y, "ia-rect" + (y < 0 ? " ia-neg" : ""));
        R.segment(d, 0, d, y, "ia-borne ia-borne-x");
        if (n <= 40) { R.point(d, y, "ia-pt ia-pt2", 3.5); R.point(d, 0, "ia-pt ia-pt2", 3); }
      }
      R.courbe(f, "ia-courbe");
      txt.innerHTML = "n = " + n + " · <i>D</i><sub>" + n + "</sub> = " + fmt(D, 4) + " ≤ <i>S</i><sub>" + n +
        "</sub> = <b>" + fmt(S, 4) + "</b> ≤ <i>E</i><sub>" + n + "</sub> = " + fmt(E, 4) +
        " · intégrale ≈ " + fmt(I, 4);
    }
    var txt = info(), cc = ctrl();
    var cn = curseur("n =", 1, c.nmax || 60, 1, n, function (v) { n = v; hasard = null; dessiner(); }, function (v) { return String(v); });
    var cp = curseur("position des dᵢ", 0, 1, 0.01, pos, function (v) { pos = v; hasard = null; dessiner(); },
      function (v) { return v === 0 ? "à gauche" : v === 1 ? "à droite" : fmt(v, 2); });
    cc.appendChild(cn); cc.appendChild(cp);
    var bs = ctrl();
    bs.appendChild(bouton("dᵢ au hasard", function () { hasard = []; for (var i = 0; i < n; i++) hasard.push(Math.random()); dessiner(); }));
    host.appendChild(cc); host.appendChild(bs); host.appendChild(txt);
    cn.maj();
  }

  // #chasles(f, a:, b:, c:) : ∫ₐᵇ f + ∫ᵦᶜ f = ∫ₐᶜ f, avec a, b, c mobiles ; b peut sortir de [a ; c].
  function chasles(host, c) {
    var f = fonction(c.f), a = c.a, b = c.b, cc_ = c.c;
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: c.xlabel || "x", ylabel: c.ylabel || "y" });
    function dessiner() {
      R.vider();
      zoneSous(R, f, a, b, "ia-z1");
      zoneSous(R, f, b, cc_, "ia-z2");
      R.courbe(f, "ia-courbe");
      [[a, "a"], [b, "b"], [cc_, "c"]].forEach(function (p) {
        R.segment(p[0], R.ymin, p[0], R.ymax, "ia-borne");
        var t = el("text", { x: R.X(p[0]) + 4, y: R.M.h + 12, "class": "ia-lab-axe" }, R.corps); t.textContent = p[1];
      });
      var Iab = integraleNum(f, a, b), Ibc = integraleNum(f, b, cc_), Iac = integraleNum(f, a, cc_);
      txt.innerHTML = '<span class="ia-t1">∫<sub>a</sub><sup>b</sup> f = ' + fmt(Iab, 3) + '</span> + <span class="ia-t2">∫<sub>b</sub><sup>c</sup> f = ' +
        fmt(Ibc, 3) + "</span> = <b>" + fmt(Iab + Ibc, 3) + "</b> · ∫<sub>a</sub><sup>c</sup> f = <b>" + fmt(Iac, 3) + "</b>" +
        (b > Math.max(a, cc_) || b < Math.min(a, cc_) ? "<br>b est en dehors de [a ; c] : une des deux intégrales a ses bornes inversées (définition 1.4)." : "");
    }
    var txt = info(), k = ctrl(), pas = (c.xmax - c.xmin) / 400;
    var cs = [curseur("a =", c.xmin, c.xmax, pas, a, function (v) { a = v; dessiner(); }),
              curseur("b =", c.xmin, c.xmax, pas, b, function (v) { b = v; dessiner(); }),
              curseur("c =", c.xmin, c.xmax, pas, cc_, function (v) { cc_ = v; dessiner(); })];
    cs.forEach(function (x) { k.appendChild(x); });
    host.appendChild(k); host.appendChild(txt);
    cs.forEach(function (x) { x.maj(); });
  }

  // #constante(f, a:, b:, n:, k:) : rectangles de f (tirets) et de k·f ; Sₙ(k f) = k · Sₙ(f).
  function constante(host, c) {
    var f = fonction(c.f), n = c.n || 4, k = c.k != null ? c.k : 2;
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: c.xlabel || "x", ylabel: c.ylabel || "y" });
    function dessiner() {
      R.vider();
      var dx = (c.b - c.a) / n, S = 0;
      for (var i = 0; i < n; i++) {
        var x0 = c.a + i * dx, x1 = x0 + dx, y = f((x0 + x1) / 2);
        S += y * dx;
        rectangle(R, x0, x1, 0, k * y, "ia-rect" + (k * y < 0 ? " ia-neg" : ""));
        rectangle(R, x0, x1, 0, y, "ia-rect-cadre");
      }
      R.courbe(f, "ia-courbe2");
      R.courbe(function (x) { return k * f(x); }, "ia-courbe");
      txt.innerHTML = "k = " + fmt(k, 2) + " · <i>S</i><sub>" + n + "</sub>(f) = " + fmt(S, 4) + " (tirets) · <i>S</i><sub>" + n +
        "</sub>(k f) = <b>" + fmt(k * S, 4) + "</b> = " + fmt(k, 2) + " × " + fmt(S, 4) +
        "<br>∫ f ≈ " + fmt(integraleNum(f, c.a, c.b), 4) + " · ∫ k f ≈ " + fmt(k * integraleNum(f, c.a, c.b), 4);
    }
    var txt = info(), cc = ctrl();
    var ck = curseur("k =", c.kmin != null ? c.kmin : -2, c.kmax != null ? c.kmax : 3, 0.25, k, function (v) { k = v; dessiner(); });
    var cn = curseur("n =", 1, 60, 1, n, function (v) { n = v; dessiner(); }, function (v) { return String(v); });
    cc.appendChild(ck); cc.appendChild(cn);
    host.appendChild(cc); host.appendChild(txt);
    ck.maj(); cn.maj();
  }

  // #somme-fonctions(f, g:, a:, b:, n:) : rectangles de g (tirets), surmontés de ceux de f.
  function sommeFonctions(host, c) {
    var f = fonction(c.f), g = fonction(c.g), n = c.n || 4;
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: c.xlabel || "x", ylabel: c.ylabel || "y" });
    function dessiner() {
      R.vider();
      var dx = (c.b - c.a) / n, Sf = 0, Sg = 0;
      for (var i = 0; i < n; i++) {
        var x0 = c.a + i * dx, x1 = x0 + dx, m = (x0 + x1) / 2, yf = f(m), yg = g(m);
        Sf += yf * dx; Sg += yg * dx;
        rectangle(R, x0, x1, 0, yg, "ia-rect-cadre ia-rect-g");
        rectangle(R, x0, x1, yg, yg + yf, "ia-rect" + (yf < 0 ? " ia-neg" : ""));
      }
      R.courbe(g, "ia-courbe2");
      R.courbe(function (x) { return f(x) + g(x); }, "ia-courbe");
      txt.innerHTML = "<i>S</i><sub>" + n + "</sub>(f) = " + fmt(Sf, 4) + " · <i>S</i><sub>" + n + "</sub>(g) = " + fmt(Sg, 4) +
        " (tirets) · <i>S</i><sub>" + n + "</sub>(f + g) = <b>" + fmt(Sf + Sg, 4) + "</b>";
    }
    var txt = info(), cc = ctrl();
    var cn = curseur("n =", 1, 60, 1, n, function (v) { n = v; dessiner(); }, function (v) { return String(v); });
    cc.appendChild(cn);
    host.appendChild(cc); host.appendChild(txt);
    cn.maj();
  }

  // ------------------------------------------------------------ probabilités
  function comb(n, k) { var r = 1; for (var i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }
  function binomiale(host, c) {
    var n = c.n || 10, p = c.p != null ? c.p : 0.5, k = c.k != null ? c.k : Math.round(n * p), cumul = !!c.cumul;
    var zone = h("div", "ia-zone"); host.appendChild(zone);
    function dessiner() {
      zone.innerHTML = "";
      var P = []; for (var j = 0; j <= n; j++) P.push(comb(n, j) * Math.pow(p, j) * Math.pow(1 - p, n - j));
      var R = Repere(zone, { xmin: -0.7, xmax: n + 0.7, ymin: 0, ymax: Math.max.apply(null, P) * 1.12 || 1, xlabel: "k", ylabel: "P(X = k)", nx: Math.min(n + 1, 12) });
      var larg = Math.max(2, (R.X(1) - R.X(0)) * 0.7), tot = 0;
      for (var i = 0; i <= n; i++) {
        var sel = cumul ? i <= k : i === k;
        if (sel) tot += P[i];
        el("rect", { x: R.X(i) - larg / 2, y: R.Y(P[i]), width: larg, height: R.Y(0) - R.Y(P[i]), "class": sel ? "ia-barre ia-sel" : "ia-barre" }, R.corps);
      }
      R.segment(n * p, 0, n * p, R.ymax, "ia-asym");
      txt.innerHTML = "X ~ B(" + n + " ; " + fmt(p, 3) + ") · espérance E(X) = np = " + fmt(n * p, 3) + " · écart-type σ = √(npq) = " + fmt(Math.sqrt(n * p * (1 - p)), 3) +
        " · <b>P(X " + (cumul ? "≤" : "=") + " " + k + ") = " + fmt(tot, 4) + "</b>";
    }
    var txt = info(), cc = ctrl();
    var ck;
    var cn = curseur("n =", 1, c.nmax || 50, 1, n, function (v) { n = v; ck.input.max = n; if (k > n) { k = n; ck.input.value = n; } dessiner(); }, function (v) { return String(v); });
    var cp = curseur("p =", 0, 1, 0.01, p, function (v) { p = v; dessiner(); }, function (v) { return fmt(v, 2); });
    ck = curseur("k =", 0, n, 1, k, function (v) { k = v; dessiner(); }, function (v) { return String(v); });
    [cn, cp, ck].forEach(function (x) { cc.appendChild(x); });
    var bs = ctrl();
    var b1 = bouton("P(X = k)", function () { cumul = false; b1.classList.add("on"); b2.classList.remove("on"); dessiner(); });
    var b2 = bouton("P(X ≤ k)", function () { cumul = true; b2.classList.add("on"); b1.classList.remove("on"); dessiner(); });
    (cumul ? b2 : b1).classList.add("on");
    bs.appendChild(b1); bs.appendChild(b2);
    host.appendChild(cc); host.appendChild(bs); host.appendChild(txt);
    cn.maj(); cp.maj(); ck.maj();
  }
  function erf(x) {                      // Abramowitz-Stegun 7.1.26 (erreur < 1,5·10⁻⁷)
    var s = x < 0 ? -1 : 1; x = Math.abs(x);
    var t = 1 / (1 + 0.3275911 * x);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }
  function normale(host, c) {
    var mu = c.mu || 0, sg = c.sigma || 1, a = c.a != null ? c.a : mu - sg, b = c.b != null ? c.b : mu + sg;
    var X0 = c.xmin != null ? c.xmin : mu - 4 * sg, X1 = c.xmax != null ? c.xmax : mu + 4 * sg;
    var zone = h("div", "ia-zone"); host.appendChild(zone);
    function dens(x) { return Math.exp(-0.5 * Math.pow((x - mu) / sg, 2)) / (sg * Math.sqrt(2 * Math.PI)); }
    function Phi(x) { return 0.5 * (1 + erf((x - mu) / (sg * Math.SQRT2))); }
    function dessiner() {
      zone.innerHTML = "";
      var R = Repere(zone, { xmin: X0, xmax: X1, ymin: 0, ymax: (c.ymax || 1.15 / (sg * Math.sqrt(2 * Math.PI))), xlabel: "x", ylabel: "densité" });
      var lo = Math.min(a, b), hi = Math.max(a, b), d = "M" + R.X(lo) + " " + R.Y(0);
      for (var i = 0; i <= 200; i++) { var x = lo + (hi - lo) * i / 200; d += "L" + R.X(x).toFixed(1) + " " + R.Y(dens(x)).toFixed(1); }
      d += "L" + R.X(hi) + " " + R.Y(0) + "Z";
      el("path", { d: d, "class": "ia-aire" }, R.corps);
      R.courbe(dens, "ia-courbe");
      R.segment(mu, 0, mu, dens(mu), "ia-asym");
      txt.innerHTML = "X ~ N(" + fmt(mu, 3) + " ; " + fmt(sg, 3) + ") : μ = " + fmt(mu, 3) + ", σ = " + fmt(sg, 3) + " (écart-type) · <b>P(" + fmt(lo, 3) + " ≤ X ≤ " + fmt(hi, 3) + ") ≈ " + fmt(Phi(hi) - Phi(lo), 4) + "</b>";
    }
    var txt = info(), cc = ctrl(), pas = pasRond(X1 - X0, 6) / 100;
    cc.appendChild(curseur("μ =", c.mumin != null ? c.mumin : X0, c.mumax != null ? c.mumax : X1, pas, mu, function (v) { mu = v; dessiner(); }));
    cc.appendChild(curseur("σ =", sg / 5, sg * 3, sg / 50, sg, function (v) { sg = v; dessiner(); }));
    cc.appendChild(curseur("a =", X0, X1, pas, a, function (v) { a = v; dessiner(); }));
    cc.appendChild(curseur("b =", X0, X1, pas, b, function (v) { b = v; dessiner(); }));
    host.appendChild(cc); host.appendChild(txt);
    [].forEach.call(cc.children, function (x) { x.maj(); });
  }

  // ------------------------------------------------------------ lois : Galton, densité, approximation
  // Loi de B(n ; p), calculée en logarithmes : pas de dépassement (comb vaut Infinity
  // au-delà de n ≈ 1030) et pas de 0^0 quand p = 0 ou 1.
  function loiB(n, p) {
    var P = [], j;
    if (!(p > 0)) { for (j = 0; j <= n; j++) P.push(j === 0 ? 1 : 0); return P; }
    if (!(p < 1)) { for (j = 0; j <= n; j++) P.push(j === n ? 1 : 0); return P; }
    var lp = Math.log(p), lq = Math.log(1 - p), lc = 0;
    for (j = 0; j <= n; j++) { if (j > 0) lc += Math.log(n - j + 1) - Math.log(j); P.push(Math.exp(lc + j * lp + (n - j) * lq)); }
    return P;
  }
  function gaussD(mu, s) { return function (x) { return Math.exp(-0.5 * Math.pow((x - mu) / s, 2)) / (s * Math.sqrt(2 * Math.PI)); }; }
  function PhiZ(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }
  function bascule(txt, on, f) {             // bouton à deux états
    var b = bouton(txt, function () { on = !on; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); f(on); });
    if (on) b.classList.add("on");
    b.setAttribute("aria-pressed", on ? "true" : "false");
    return b;
  }
  var MOUVEMENT_REDUIT = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function choix(bs, options, val, f) {      // boutons exclusifs [[valeur, texte], …]
    options.forEach(function (o) {
      var b = bouton(o[1], function () { [].forEach.call(b.parentNode.querySelectorAll(".ia-choix"), function (x) { x.classList.toggle("on", x === b); }); f(o[0]); });
      b.classList.add("ia-choix");
      if (o[0] === val) b.classList.add("on");
      bs.appendChild(b);
    });
  }
  function svgVide(parent, W, H, label) {
    var s = el("svg", { viewBox: "0 0 " + W + " " + H, "class": "ia-svg", role: "img", "aria-label": label || "figure interactive" });
    parent.appendChild(s); return s;
  }

  // Planche de Galton : n rangées de clous ; à chaque clou, la bille va à droite
  // avec la probabilité p. Case k = nombre de déviations à droite.
  function galton(host, c) {
    var nmax = Math.max(1, c.nmax || 20), n = Math.min(Math.max(1, c.n || 6), nmax), p = c.p != null ? Math.min(1, Math.max(0, c.p)) : 0.5;
    var mode = c.mode || "effectifs", voirLoi = !!c.loi, voirGauss = !!c.gauss, voirPascal = c.pascal !== false;
    var vitesse = Math.min(5, Math.max(1, Math.round(c.vitesse) || 3)), PASCAL_MAX = 14;
    var W = 560, HB = 170, zone = h("div", "ia-zone"), txt = info();
    host.appendChild(zone);
    var cases, total, billes, attente, dernier, rafId = null, t0 = null, G = null;
    function geo() {
      var dx = (W - 40) / (n + 2), dy = Math.min(dx * 0.9, 300 / (n + 1));
      var g = { dx: dx, dy: dy, X: function (i, k) { return W / 2 + (k - i / 2) * dx; }, Y: function (i) { return 18 + dy * (i + 1); } };
      g.yc = g.Y(n) - dy * 0.25; g.H = g.yc + HB + 26; g.r = Math.max(1.6, Math.min(4, dx * 0.12));
      return g;
    }
    function reinit() {
      cases = []; for (var k = 0; k <= n; k++) cases.push(0);
      total = 0; billes = []; attente = 0; dernier = 0;
      construire(); barres();
    }
    var svg, gBarres, gBilles;
    function construire() {
      G = geo(); zone.innerHTML = "";
      svg = svgVide(zone, W, G.H, "Planche de Galton à " + n + " rangées de clous ; bâtonnets des cases");
      var fond = el("g", {}, svg), x0 = G.X(0, 0);
      el("line", { x1: x0 - G.dx * 0.8, y1: 4, x2: x0 - G.dx * 0.2, y2: G.Y(0) - G.dy * 0.45, "class": "ia-seg" }, fond);
      el("line", { x1: x0 + G.dx * 0.8, y1: 4, x2: x0 + G.dx * 0.2, y2: G.Y(0) - G.dy * 0.45, "class": "ia-seg" }, fond);
      var pas = voirPascal && n <= PASCAL_MAX, fs = Math.min(12, G.dx * 0.34);
      for (var i = 0; i < n; i++) for (var k = 0; k <= i; k++) {
        el("circle", { cx: G.X(i, k), cy: G.Y(i), r: G.r, "class": "ia-clou" }, fond);
        if (pas) { var t = el("text", { x: G.X(i, k), y: G.Y(i) - G.r - 3, "class": "ia-pascal", "text-anchor": "middle", "font-size": fs }, fond); t.textContent = String(Math.round(comb(i, k))); }
      }
      for (var k2 = 0; k2 <= n + 1; k2++) { var xs = G.X(n, k2) - G.dx / 2; el("line", { x1: xs, y1: G.yc, x2: xs, y2: G.yc + HB, "class": "ia-seg" }, fond); }
      el("line", { x1: G.X(n, 0) - G.dx / 2, y1: G.yc + HB, x2: G.X(n, n) + G.dx / 2, y2: G.yc + HB, "class": "ia-axe" }, fond);
      for (var k3 = 0; k3 <= n; k3++) {
        var tk = el("text", { x: G.X(n, k3), y: G.yc + HB + 15, "class": "ia-grad", "text-anchor": "middle" }, fond); tk.textContent = String(k3);
        if (pas) { var tc = el("text", { x: G.X(n, k3), y: G.yc + fs + 2, "class": "ia-pascal", "text-anchor": "middle", "font-size": fs }, fond); tc.textContent = String(Math.round(comb(n, k3))); }
      }
      var tkl = el("text", { x: G.X(n, 0) - G.dx / 2 - 6, y: G.yc + HB + 15, "class": "ia-lab-axe", "text-anchor": "end" }, fond); tkl.textContent = "k";
      gBarres = el("g", {}, svg); gBilles = el("g", {}, svg);
      bPascal.disabled = n > PASCAL_MAX;
      bPascal.title = n > PASCAL_MAX ? "Trop de rangées pour lire les nombres de chemins (n ≤ " + PASCAL_MAX + ")" : "";
    }
    function barres() {
      while (gBarres.firstChild) gBarres.removeChild(gBarres.firstChild);
      var P = loiB(n, p), freq = mode === "frequences";
      var obs = cases.map(function (v) { return freq ? (total ? v / total : 0) : v; });
      var theo = P.map(function (q) { return freq ? q : q * total; });
      var top = Math.max.apply(null, obs.concat(voirLoi || voirGauss ? theo : [])), haut = HB - 22;
      if (!freq) top = Math.max(top, 5);
      if (!(top > 0)) top = 1;
      var sy = haut / (top * 1.05), larg = G.dx * 0.62, base = G.yc + HB;
      for (var k = 0; k <= n; k++) {
        if (obs[k] > 0) el("rect", { x: G.X(n, k) - larg / 2, y: base - obs[k] * sy, width: larg, height: obs[k] * sy, "class": "ia-barre" }, gBarres);
        if (voirLoi && theo[k] * sy > 0.3) el("rect", { x: G.X(n, k) - G.dx * 0.42, y: base - theo[k] * sy, width: G.dx * 0.84, height: theo[k] * sy, "class": "ia-theo" }, gBarres);
      }
      var s = Math.sqrt(n * p * (1 - p));
      if (voirGauss && s > 0) {
        var f = gaussD(n * p, s), d = "", k0 = -0.5, k1 = n + 0.5;
        for (var i = 0; i <= 300; i++) {
          var x = k0 + (k1 - k0) * i / 300, y = f(x) * (freq ? 1 : total);
          d += (i ? "L" : "M") + (W / 2 + (x - n / 2) * G.dx).toFixed(1) + " " + Math.max(G.yc, base - y * sy).toFixed(1);
        }
        el("path", { d: d, "class": "ia-courbe2" }, gBarres);
      }
      var moy = 0; cases.forEach(function (v, k) { moy += k * v; });
      txt.innerHTML = "B(" + n + " ; " + fmt(p, 2) + ") · <b>" + total + "</b> bille" + (total > 1 ? "s" : "") + " dans les cases" +
        (total ? " · case moyenne observée = " + fmt(moy / total, 2) : "") + " · espérance np = " + fmt(n * p, 2) +
        (voirLoi ? " · <span class='ia-t2'>▭ " + (freq ? "P(X = k)" : "effectifs attendus N·P(X = k)") + "</span>" : "") +
        (voirGauss ? " · <span class='ia-t2'>courbe de N(np ; √(npq))</span>" : "");
    }
    var VIT = [[1.5, 2], [3, 5], [6, 12], [12, 30], [30, 120]];   // [rangées par s, billes par s]
    function chemin() { var d = []; for (var i = 0; i < n; i++) d.push(Math.random() < p ? 1 : 0); return d; }
    function lacher(m) {
      if (MOUVEMENT_REDUIT) { direct(m); return; }       // préférence du système : pas d'animation
      attente += m; if (!rafId) { t0 = null; rafId = requestAnimationFrame(boucle); }
    }
    function position(b) {                   // b.t : temps en rangées depuis l'entonnoir
      var t = b.t - 1, r = G.r * 1.4;
      if (t < 0) return [G.X(0, 0), G.Y(0) + G.dy * t - r];   // dans l'entonnoir
      if (t >= n) {                          // chute dans la case
        var u = Math.min(1, t - n), kf = b.k[n];
        return [G.X(n, kf), G.Y(n) - r + u * (G.yc + HB - G.Y(n) - r)];
      }
      var i = Math.floor(t), v = t - i, ka = b.k[i], kb = b.k[i + 1];
      var xa = G.X(i, ka), xb = G.X(i + 1, kb);
      var x = xa + (xb - xa) * Math.min(1, v * 1.4);
      var y = G.Y(i) - r + (G.Y(i + 1) - G.Y(i)) * v * v - G.dy * 0.25 * Math.sin(Math.PI * Math.min(1, v * 1.4));
      return [x, y];
    }
    function boucle(ts) {
      rafId = null;
      try { pas(ts); } finally { if (rafId === null && (billes.length || attente > 0)) rafId = requestAnimationFrame(boucle); }
    }
    function pas(ts) {
      if (t0 == null) t0 = ts;
      var dt = Math.min(0.1, (ts - t0) / 1000); t0 = ts;
      var v = VIT[vitesse - 1];
      dernier += dt;
      while (attente > 0 && dernier >= 1 / v[1] && billes.length < 400) {
        dernier -= 1 / v[1]; attente--;
        var d = chemin(), k = [0]; d.forEach(function (x) { k.push(k[k.length - 1] + x); });
        billes.push({ t: 0, k: k, c: null });
      }
      if (attente <= 0) dernier = Math.min(dernier, 1 / v[1]);
      var arrives = false;
      billes = billes.filter(function (b) {
        b.t += dt * v[0];
        if (b.t >= n + 2) { cases[b.k[n]]++; total++; arrives = true; if (b.c) b.c.remove(); return false; }
        var q = position(b);
        if (!b.c) b.c = el("circle", { r: G.r * 1.4, "class": "ia-bille" }, gBilles);
        b.c.setAttribute("cx", q[0].toFixed(1)); b.c.setAttribute("cy", q[1].toFixed(1));
        return true;
      });
      if (arrives) barres();
    }
    function direct(m) {                     // sans animation
      for (var j = 0; j < m; j++) { var k = 0; for (var i = 0; i < n; i++) if (Math.random() < p) k++; cases[k]++; }
      total += m; barres();
    }
    function arreter() { if (rafId) cancelAnimationFrame(rafId); rafId = null; }
    var cc = ctrl(), bs = ctrl(), bs2 = ctrl();
    var cn = curseur("n (rangées) =", 1, nmax, 1, n, function (v) { if (v !== n) { n = v; arreter(); reinit(); } }, function (v) { return String(v); });
    var cp = curseur("p (à droite) =", 0, 1, 0.01, p, function (v) { if (v !== p) { p = v; arreter(); reinit(); } }, function (v) { return fmt(v, 2); });
    var cv = curseur("vitesse", 1, 5, 1, vitesse, function (v) { vitesse = v; }, function (v) { return ["très lente", "lente", "moyenne", "rapide", "très rapide"][v - 1]; });
    [cn, cp, cv].forEach(function (x) { cc.appendChild(x); });
    [1, 10, 100].forEach(function (m) { bs.appendChild(bouton("lâcher " + m, function () { lacher(m); })); });
    bs.appendChild(bouton("+ 1000 (sans animation)", function () { direct(1000); }));
    bs.appendChild(bouton("remettre à zéro", function () { arreter(); reinit(); }));
    choix(bs2, [["effectifs", "effectifs"], ["frequences", "fréquences"]], mode, function (v) { mode = v; barres(); });
    bs2.appendChild(bascule("loi B(n ; p)", voirLoi, function (on) { voirLoi = on; barres(); }));
    bs2.appendChild(bascule("courbe de Gauss", voirGauss, function (on) { voirGauss = on; barres(); }));
    // Pascal : on redessine le fond sans perdre les billes en vol ni celles en attente.
    var bPascal = bascule("chemins Cᵢᵏ (Pascal)", voirPascal, function (on) {
      voirPascal = on; arreter(); construire();
      billes.forEach(function (b) { b.c = null; });          // recréées dans le nouveau calque
      barres();
      if (billes.length || attente > 0) { t0 = null; rafId = requestAnimationFrame(boucle); }
    });
    bs2.appendChild(bPascal);
    host.appendChild(cc); host.appendChild(bs); host.appendChild(bs2); host.appendChild(txt);
    [cn, cp, cv].forEach(function (x) { x.querySelector(".ia-val").textContent = x === cn ? String(n) : x === cp ? fmt(p, 2) : ["très lente", "lente", "moyenne", "rapide", "très rapide"][vitesse - 1]; });
    reinit();
  }

  // Loi finie de X : [[valeur, probabilité], …] (B(n ; p) ou somme de n dés)
  function loiFinie(loi, n, p) {
    if (loi === "des") {
      var d = [1];
      for (var i = 0; i < n; i++) {
        var e = []; for (var j = 0; j < d.length + 5; j++) e.push(0);
        d.forEach(function (v, j2) { for (var f = 0; f < 6; f++) e[j2 + f] += v / 6; });
        d = e;
      }
      return d.map(function (v, j) { return [n + j, v]; });
    }
    return loiB(n, p).map(function (q, k) { return [k, q]; });
  }
  // Des bâtonnets à la courbe : histogramme d'aires (largeur h, hauteur P/h) → densité
  function densite(host, c) {
    var nmax = Math.max(1, c.nmax || 100), loi = c.loi || "binomiale", n = Math.min(Math.max(1, c.n || 4), nmax), p = c.p != null ? c.p : 0.5;
    var ech = c.echelle || "x", voirCourbe = c.courbe !== false, vue = "densite";
    var L, mu, s;
    function calc() {
      L = loiFinie(loi, n, p); mu = 0; s = 0;
      L.forEach(function (v) { mu += v[0] * v[1]; });
      L.forEach(function (v) { s += (v[0] - mu) * (v[0] - mu) * v[1]; });
      s = Math.sqrt(s) || 1e-9;
    }
    calc();
    var zu = c.a != null ? (c.a - mu) / s : -1, zv = c.b != null ? (c.b - mu) / s : 1;
    var zone = h("div", "ia-zone"), txt = info(); host.appendChild(zone);
    function X(z) { return ech === "z" ? z : mu + z * s; }          // z → unité affichée
    function nom() { return loi === "des" ? "somme de " + n + " dé" + (n > 1 ? "s" : "") : "B(" + n + " ; " + fmt(p, 2) + ")"; }
    function dessiner() {
      zone.innerHTML = "";
      var z = ech === "z", hh = z ? 1 / s : 1, x0 = X(-4), x1 = X(4);
      function t(x) { return z ? (x - mu) / s : x; }
      var f = z ? gaussD(0, 1) : gaussD(mu, s), U = X(Math.min(zu, zv)), V = X(Math.max(zu, zv));
      if (vue === "densite") {
        var ym = Math.max(f(z ? 0 : mu), Math.max.apply(null, L.map(function (v) { return v[1] / hh; }))) * 1.12;
        var R = Repere(zone, { xmin: x0, xmax: x1, ymin: 0, ymax: ym, xlabel: z ? "z" : "x", ylabel: "P(X = k) / h", nx: 8 });
        var aireR = 0;
        L.forEach(function (v) {
          var a = t(v[0]) - hh / 2, b = t(v[0]) + hh / 2, y = v[1] / hh;
          if (b < x0 || a > x1) return;
          var rec = Math.max(0, Math.min(b, V) - Math.max(a, U));
          aireR += rec * y;
          el("rect", { x: R.X(a), y: R.Y(y), width: R.X(b) - R.X(a), height: R.Y(0) - R.Y(y), "class": "ia-rect" }, R.corps);
          if (rec > 0) el("rect", { x: R.X(Math.max(a, U)), y: R.Y(y), width: R.X(Math.min(b, V)) - R.X(Math.max(a, U)), height: R.Y(0) - R.Y(y), "class": "ia-rect-sel" }, R.corps);
        });
        if (voirCourbe) R.courbe(f, "ia-courbe2");
        R.segment(U, 0, U, ym, "ia-borne"); R.segment(V, 0, V, ym, "ia-borne");
        var aireC = PhiZ(Math.max(zu, zv)) - PhiZ(Math.min(zu, zv));
        txt.innerHTML = nom() + " · μ = " + fmt(mu, 2) + ", σ = " + fmt(s, 3) + " · rectangles de largeur h = " + (z ? "1/σ = " + fmt(hh, 3) : "1") +
          " et de hauteur P(X = k)/h (aire totale 1)<br>Sur [" + fmt(U, 2) + " ; " + fmt(V, 2) + "] : <span class='ia-t2'>aire des rectangles = <b>" + fmt(aireR, 4) + "</b></span>" +
          (voirCourbe ? " · <span class='ia-t2'>aire sous la courbe ≈ <b>" + fmt(aireC, 4) + "</b></span> · écart = " + fmt(Math.abs(aireR - aireC), 4) : "");
      } else {
        var R2 = Repere(zone, { xmin: x0, xmax: x1, ymin: 0, ymax: 1.08, xlabel: z ? "z" : "x", ylabel: "F(x) = P(X ≤ x)", nx: 8 });
        var cum = 0, prev = x0, d = "";
        L.forEach(function (v) {
          var xv = t(v[0]);
          if (xv > x0) { d += "M" + R2.X(Math.max(prev, x0)).toFixed(1) + " " + R2.Y(cum).toFixed(1) + "L" + R2.X(Math.min(xv, x1)).toFixed(1) + " " + R2.Y(cum).toFixed(1); }
          cum += v[1]; prev = xv;
        });
        if (prev < x1) d += "M" + R2.X(Math.max(prev, x0)).toFixed(1) + " " + R2.Y(cum).toFixed(1) + "L" + R2.X(x1).toFixed(1) + " " + R2.Y(cum).toFixed(1);
        el("path", { d: d, "class": "ia-courbe" }, R2.corps);
        if (voirCourbe) R2.courbe(function (x) { return PhiZ(z ? x : (x - mu) / s); }, "ia-courbe2");
        R2.segment(V, 0, V, 1.08, "ia-borne");
        var FV = 0; L.forEach(function (v) { if (t(v[0]) <= V + 1e-12) FV += v[1]; });
        txt.innerHTML = nom() + " · fonction de répartition F(x) = P(X ≤ x) : un escalier (somme des P(X = k) pour k ≤ x)<br>en " + (z ? "z" : "x") + " = " + fmt(V, 2) +
          " : <b>F = " + fmt(FV, 4) + "</b>" + (voirCourbe ? " · <span class='ia-t2'>courbe en S (aire sous la densité à gauche) ≈ <b>" + fmt(PhiZ(Math.max(zu, zv)), 4) + "</b></span>" : "");
      }
    }
    var cc = ctrl(), bs = ctrl();
    var cn = curseur("n =", 1, nmax, 1, n, function (v) { if (v !== n) { n = v; calc(); dessiner(); ca.maj0(); cb.maj0(); } }, function (v) { return String(v); });
    function zcurseur(lab, val, f) {
      var w = curseur(lab, -4, 4, 0.01, val, f, function (v) { return fmt(X(v), 2); });
      w.maj0 = function () { w.querySelector(".ia-val").textContent = fmt(X(+w.input.value), 2); };
      return w;
    }
    var ca = zcurseur("a =", zu, function (v) { zu = v; dessiner(); });
    var cb = zcurseur("b =", zv, function (v) { zv = v; dessiner(); });
    [cn, ca, cb].forEach(function (x) { cc.appendChild(x); });
    choix(bs, [["x", "axes recadrés"], ["z", "centrée réduite (h = 1/σ)"]], ech, function (v) { ech = v; dessiner(); ca.maj0(); cb.maj0(); });
    bs.appendChild(bascule("courbe limite", voirCourbe, function (on) { voirCourbe = on; dessiner(); }));
    var bs2 = ctrl();
    // vue « répartition » : seule la borne b sert (F(b)) ; le curseur a est masqué.
    choix(bs2, [["densite", "histogramme et densité"], ["repartition", "fonction de répartition"]], vue, function (v) { vue = v; ca.style.display = v === "repartition" ? "none" : ""; dessiner(); });
    host.appendChild(cc); host.appendChild(bs); host.appendChild(bs2); host.appendChild(txt);
    cn.querySelector(".ia-val").textContent = String(n); ca.maj0(); cb.maj0();
    dessiner();
  }

  // Approximation de B(n ; p) par N(np ; √(npq))
  function approx(host, c) {
    var nmax = Math.max(1, c.nmax || 150), n = Math.min(Math.max(1, c.n || 40), nmax), p = c.p != null ? Math.min(0.99, Math.max(0.01, c.p)) : 0.4, corr = false;
    var s0 = Math.sqrt(n * p * (1 - p));
    var a = c.a != null ? Math.round(c.a) : Math.round(n * p - s0), b = c.b != null ? Math.round(c.b) : Math.round(n * p + s0);
    a = Math.min(Math.max(0, a), n); b = Math.min(Math.max(0, b), n);
    // Bornes relatives (a/n, b/n) : gardées quand on bouge n, pour que a et b ne dérivent
    // pas par arrondis successifs ; mises à jour seulement quand on bouge a ou b.
    var ra = a / n, rb = b / n;
    var zone = h("div", "ia-zone"), txt = info(); host.appendChild(zone);
    function dessiner() {
      zone.innerHTML = "";
      var q = 1 - p, mu = n * p, s = Math.sqrt(n * p * q), P = loiB(n, p), f = gaussD(mu, s);
      var lo = Math.min(a, b), hi = Math.max(a, b);
      var x0 = Math.max(-0.7, Math.floor(mu - 4 * s) - 0.7), x1 = Math.min(n + 0.7, Math.ceil(mu + 4 * s) + 0.7);
      var ym = Math.max(f(mu), Math.max.apply(null, P)) * 1.12;
      var R = Repere(zone, { xmin: x0, xmax: x1, ymin: 0, ymax: ym, xlabel: "k", ylabel: "P(X = k)", nx: 10 });
      var u = corr ? lo - 0.5 : lo, v = corr ? hi + 0.5 : hi, d = "M" + R.X(u) + " " + R.Y(0);
      for (var i = 0; i <= 200; i++) { var x = u + (v - u) * i / 200; d += "L" + R.X(x).toFixed(1) + " " + R.Y(f(x)).toFixed(1); }
      el("path", { d: d + "L" + R.X(v) + " " + R.Y(0) + "Z", "class": "ia-aire-c2" }, R.corps);
      var larg = Math.max(1.5, (R.X(1) - R.X(0)) * 0.6), ex = 0;
      for (var k = 0; k <= n; k++) {
        var sel = k >= lo && k <= hi;
        if (sel) ex += P[k];
        if (k < x0 || k > x1) continue;
        el("rect", { x: R.X(k) - larg / 2, y: R.Y(P[k]), width: larg, height: R.Y(0) - R.Y(P[k]), "class": sel ? "ia-barre ia-sel-c1" : "ia-barre" }, R.corps);
      }
      R.courbe(f, "ia-courbe2");
      var ap = PhiZ((v - mu) / s) - PhiZ((u - mu) / s);
      var ok = n > 30 && p > 0.3 && p < 0.7;
      txt.innerHTML = "X ~ B(" + n + " ; " + fmt(p, 2) + ") · μ = np = " + fmt(mu, 2) + " · σ = √(npq) = " + fmt(s, 3) +
        " · <span class='ia-t2'>courbe de N(" + fmt(mu, 2) + " ; " + fmt(s, 3) + ")</span><br>" +
        "<span class='ia-t1'>exacte : P(" + lo + " ≤ X ≤ " + hi + ") = <b>" + fmt(ex, 4) + "</b></span> · " +
        "<span class='ia-t2'>approchée : aire sous la courbe de " + fmt(u, 1) + " à " + fmt(v, 1) + " ≈ <b>" + fmt(ap, 4) + "</b></span> · écart = " + fmt(Math.abs(ex - ap), 4) +
        (c.conditions !== false ? "<br>Conditions du cours (n > 30 et 0,3 < p < 0,7) : " + (ok ? "<span class='ia-ok-t'>remplies</span>" : "<span class='ia-t2'>non remplies</span>") : "");
    }
    var cc = ctrl(), ca, cb;
    function bornes() {
      ca.input.max = n; cb.input.max = n;
      if (a > n) { a = n; } if (b > n) { b = n; }
      ca.input.value = a; cb.input.value = b;
      ca.querySelector(".ia-val").textContent = String(a); cb.querySelector(".ia-val").textContent = String(b);
    }
    var cn = curseur("n =", 1, nmax, 1, n, function (v) { if (v !== n) { n = v; a = Math.round(ra * n); b = Math.round(rb * n); bornes(); dessiner(); } }, function (v) { return String(v); });
    var cp = curseur("p =", 0.01, 0.99, 0.01, p, function (v) { p = v; dessiner(); }, function (v) { return fmt(v, 2); });
    ca = curseur("a =", 0, n, 1, a, function (v) { a = v; ra = a / n; dessiner(); }, function (v) { return String(v); });
    cb = curseur("b =", 0, n, 1, b, function (v) { b = v; rb = b / n; dessiner(); }, function (v) { return String(v); });
    [cn, cp, ca, cb].forEach(function (x) { cc.appendChild(x); });
    host.appendChild(cc);
    if (c.correction) {
      var bs = ctrl();
      bs.appendChild(bascule("correction de continuité (de a − 0,5 à b + 0,5)", corr, function (on) { corr = on; dessiner(); }));
      host.appendChild(bs);
    }
    host.appendChild(txt);
    cn.querySelector(".ia-val").textContent = String(n); cp.querySelector(".ia-val").textContent = fmt(p, 2);
    bornes(); dessiner();
  }

  // ------------------------------------------------------------ démarrage

  // ------------------------------------------------------------ graphe (module « reperes »)
  // Repère et courbes d'une bibliothèque de cours (repere, faisceau, nuage,
  // repere-semilog, repere-loglog) : couleurs du cours, réponses cachées,
  // lecture des coordonnées au survol, bascule d'échelle pour les repères log.
  var PALETTE = ["#1d6fb8", "#c1002a", "#0a7d4d", "#8a5a00", "#6d3bbf"];
  function graphe(host, c) {
    var traces = (c.courbes || []).map(function (t, k) {
      var coul = t.couleur || PALETTE[k % PALETTE.length];
      return { t: t, f: t.f ? fonction(t.f) : null, coul: coul };
    });
    var aRep = (c.points || []).some(function (p) { return p.rep; }) || traces.some(function (x) { return x.t.rep; });
    var ech = c.xlog ? "loglog" : c.ylog ? "semilog" : "lineaire", zone = h("div", "ia-zone"), txt = info();
    host.appendChild(zone);
    var vu = false;
    function construire() {
      zone.innerHTML = "";
      var ylog = ech !== "lineaire", xlog = ech === "loglog";
      var ymax = c.ymax;
      if (!ylog && c.ylog) {
        var mx = maxDonnees(traces.map(function (x) { return { f: x.f, de: x.t.de, a: x.t.a }; }),
          (c.points || []).map(function (p) { return p.y; }).concat([].concat.apply([], traces.map(function (x) {
            return x.t.segment ? [x.t.segment[0][1], x.t.segment[1][1]] : []; }))), c.xmin, c.xmax, c.ymax);
        var pl = plafondLineaire(mx); if (pl && pl < c.ymax) ymax = pl;
      }
      // idem en abscisse quand on quitte le log-log : plafond rond d'après les points
      var xmin = c.xmin, xmax = c.xmax;
      if (!xlog && c.xlog) {
        var px = (c.points || []).map(function (p) { return p.x; }).filter(isFinite);
        var plx = px.length ? plafondLineaire(Math.max.apply(null, px)) : null;
        if (plx && plx < c.xmax) xmax = plx;
        xmin = Math.min(0, c.xmin);
      }
      var R = Repere(zone, { xmin: xmin, xmax: xmax, ymin: ylog ? c.ymin : Math.min(0, c.ymin), ymax: ymax,
        xlog: xlog, ylog: ylog, xpas: c.xpas, ypas: ylog ? null : (c.ylog ? null : c.ypas), sansgrad: c.sansgrad,
        xlabel: c.xlabel, ylabel: c.ylabel, w: c.w, h: c.h });
      var gRep = groupeReponse(R.corps); if (vu) gRep.classList.add("vu");
      traces.forEach(function (x) {
        var parent = x.t.rep ? gRep : R.corps, e;
        if (x.t.segment) e = R.segment(x.t.segment[0][0], x.t.segment[0][1], x.t.segment[1][0], x.t.segment[1][1], "ia-trace", parent);
        else if (x.f) e = R.courbe(x.f, "ia-trace", x.t.de, x.t.a, parent);
        if (!e) return;
        e.style.stroke = x.coul;
        e.style.strokeWidth = (1.35 * (x.t.ep || 1.3)).toFixed(2);
        if (x.t.pointille) e.style.strokeDasharray = "6 4";
      });
      (c.points || []).forEach(function (p) {
        if (ylog && p.y <= 0) return;
        var parent = p.rep ? gRep : R.dessus;
        if (p.croix) {
          var X = R.X(p.x), Y = R.Y(p.y);
          el("path", { d: "M" + (X - 4) + " " + (Y - 4) + "l8 8m0 -8l-8 8", "class": "ia-croix" }, parent);
        } else {
          R.point(p.x, p.y, p.rep ? "ia-pt" : "ia-pt ia-pt-donne", 4, parent);
        }
        if (p.etiquette) { var t = el("text", { x: R.X(p.x) + 7, y: R.Y(p.y) - 7, "class": "ia-etiq" }, parent); t.textContent = p.etiquette; }
      });
      if (c.lecture) lecture(R);
    }
    function lecture(R) {
      var lignes = traces.filter(function (x) { return x.f && !x.t.rep && !x.t.segment; });
      if (!lignes.length) return;
      var g = el("g", { "class": "ia-lecture" }, R.svg), v = el("line", { y1: R.M.h, y2: R.H - R.M.b }, g);
      var pts = lignes.map(function (x) { var p = el("circle", { r: 4 }, g); p.style.fill = x.coul; return p; });
      g.style.display = "none";
      function bouge(ev) {
        var r = R.svg.getBoundingClientRect(), px = (ev.clientX - r.left) * R.W / r.width;
        if (px < R.M.g || px > R.W - R.M.d) { g.style.display = "none"; return; }
        var x = R.Xinv(px), morceaux = ["x = " + fmt(x, 2)];
        g.style.display = "";
        v.setAttribute("x1", px); v.setAttribute("x2", px);
        lignes.forEach(function (l, k) {
          var y = (l.t.de != null && (x < l.t.de || x > l.t.a)) ? NaN : l.f(x), ok = isFinite(y) && y >= R.ymin && y <= R.ymax && (!R.ylog || y > 0);
          pts[k].style.display = ok ? "" : "none";
          if (ok) { pts[k].setAttribute("cx", px); pts[k].setAttribute("cy", R.Y(y)); }
          if (isFinite(y)) morceaux.push('<span style="color:' + l.coul + '">y = ' + fmt(y, 3) + "</span>");
        });
        txt.innerHTML = morceaux.join(" · ");
      }
      R.svg.addEventListener("pointermove", bouge);
      R.svg.addEventListener("pointerdown", bouge);
      R.svg.addEventListener("pointerleave", function () { g.style.display = "none"; });
    }
    if (c.echelles) {
      var bs = ctrl();
      [["lineaire", "échelle linéaire"], ["semilog", "semi-log"], ["loglog", "log-log"]].forEach(function (m) {
        if (m[0] === "loglog" && !(c.xmin > 0)) return;
        var b = bouton(m[1], function () { ech = m[0]; [].forEach.call(bs.children, function (x) { x.classList.toggle("on", x === b); }); construire(); });
        if (m[0] === ech) b.classList.add("on");
        bs.appendChild(b);
      });
      host.appendChild(bs);
    }
    if (aRep) {
      var b = boutonReponse(host);
      b.addEventListener("click", function () { vu = b.classList.contains("on"); });
    }
    if (c.lecture) { txt.textContent = "Survole le graphique pour lire les coordonnées."; host.appendChild(txt); }
    construire();
  }

  // ------------------------------------------------------------ fonction à paramètres (curseurs)
  function fcurseurs(host, c) {
    var P = {}, noms = c.params || [], f;
    (c.curseurs || []).forEach(function (k) { P[k.nom] = k.val; });
    var fixes = (c.fixes || []).map(fonction);
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: c.xlabel || "x", ylabel: c.ylabel || "y" });
    var txt = info();
    function dessiner() {
      R.vider();
      fixes.forEach(function (g) { if (g) R.courbe(g, "ia-courbe2 ia-tirets"); });
      f = fonctionP(c.f, noms, P);
      if (c.points) {
        var pas = P[c.points], n = 0;
        if (pas > 0) for (var x = Math.ceil(c.xmin / pas - 1e-9) * pas; x <= c.xmax + 1e-9 && n < 2000; x += pas, n++) {
          var y = f(x); if (isFinite(y) && y >= c.ymin && y <= c.ymax) R.point(x, y, "ia-pt", n > 200 ? 2 : 3.5);
        }
        txt.textContent = n + " points";
      } else {
        R.courbe(f, "ia-courbe");
        txt.textContent = "";
      }
    }
    var cc = ctrl();
    (c.curseurs || []).forEach(function (k) {
      cc.appendChild(curseur(k.etiquette + " =", k.min, k.max, k.pas, k.val, function (v) { P[k.nom] = v; dessiner(); }));
    });
    host.appendChild(cc); host.appendChild(txt);
    [].forEach.call(cc.children, function (w) { w.maj(); });
    dessiner();
  }
  // ------------------------------------------------------------ fonction aire signée
  // Expression tapée par un élève (conjecture, fonction libre) : « x² − 1 »,
  // « 2x+1 », « x^3/3 − a^3/3 », « racine(x) », virgule décimale acceptée.
  // Renvoie une fonction de l'environnement {x: …, a: …} ; lève une Error
  // dont le message est montré à l'élève.
  var FONCS = { sqrt: Math.sqrt, racine: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan,
                exp: Math.exp, ln: Math.log, log: function (v) { return Math.log(v) / Math.LN10; }, abs: Math.abs };
  var CONSTS = { pi: Math.PI, "π": Math.PI, e: Math.E };
  function lireExpression(src, vars) {
    var s = String(src).replace(/[−–]/g, "-").replace(/[·×]/g, "*").replace(/÷/g, "/").replace(/,/g, ".")
      .replace(/²/g, "^2").replace(/³/g, "^3").replace(/\*\*/g, "^").replace(/\s+/g, "");
    if (!s) throw new Error("expression vide");
    var noms = Object.keys(FONCS).concat(Object.keys(CONSTS), vars).sort(function (p, q) { return q.length - p.length; });
    var t = [], i = 0;
    while (i < s.length) {
      var ch = s[i], m;
      if ((m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i)))) { t.push({ k: "num", v: parseFloat(m[1]) }); i += m[1].length; continue; }
      if ("+-*/^()".indexOf(ch) >= 0) { t.push({ k: ch }); i++; continue; }
      if (/[a-zA-Zπ]/.test(ch)) {
        var nom = null;
        for (var j = 0; j < noms.length; j++) if (s.substr(i, noms[j].length) === noms[j]) { nom = noms[j]; break; }
        if (!nom) throw new Error("« " + ch + " » inconnu (variables : " + vars.join(", ") + ")");
        t.push({ k: "id", v: nom }); i += nom.length; continue;
      }
      throw new Error("caractère « " + ch + " » non compris");
    }
    var p = 0;
    function voir() { return t[p] ? t[p].k : null; }
    function prendre(k) { if (voir() === k) { p++; return true; } return false; }
    function bin(op, g, d) {
      return function (E) {
        var u = g(E), v = d(E);
        return op === "+" ? u + v : op === "-" ? u - v : op === "*" ? u * v : op === "/" ? u / v : Math.pow(u, v);
      };
    }
    function expr() {
      var g = terme();
      while (voir() === "+" || voir() === "-") { var op = t[p++].k; g = bin(op, g, terme()); }
      return g;
    }
    function terme() {
      var g = unaire();
      for (;;) {
        var k = voir();
        if (k === "*" || k === "/") { p++; g = bin(k, g, unaire()); }
        else if (k === "num" || k === "id" || k === "(") g = bin("*", g, puissance());    // 2x, x(x+1)
        else return g;
      }
    }
    function unaire() {
      if (prendre("-")) { var g = unaire(); return function (E) { return -g(E); }; }
      if (prendre("+")) return unaire();
      return puissance();
    }
    function puissance() {
      var b = atome();
      if (prendre("^")) return bin("^", b, unaire());
      return b;
    }
    function atome() {
      var tk = t[p++];
      if (!tk) throw new Error("expression incomplète");
      if (tk.k === "num") { var v = tk.v; return function () { return v; }; }
      if (tk.k === "(") {
        var g = expr();
        if (!prendre(")")) throw new Error("parenthèse non fermée");
        return g;
      }
      if (tk.k === "id") {
        if (FONCS[tk.v]) {
          var F = FONCS[tk.v], arg;
          if (prendre("(")) { arg = expr(); if (!prendre(")")) throw new Error("parenthèse non fermée"); }
          else arg = puissance();
          return function (E) { return F(arg(E)); };
        }
        if (Object.prototype.hasOwnProperty.call(CONSTS, tk.v)) { var cst = CONSTS[tk.v]; return function () { return cst; }; }
        var n = tk.v;
        return function (E) { return E[n]; };
      }
      throw new Error("« " + tk.k + " » mal placé");
    }
    var g = expr();
    if (p < t.length) throw new Error("« " + (t[p].v != null ? t[p].v : t[p].k) + " » mal placé");
    return g;
  }

  // Fonction de x et de a (réponse (x, a) => … traduite par typweb), ou de x seul.
  function fonctionXA(c) {
    if (!c) return null;
    if (c.js) {
      try { var F = new Function("x", "a", "return (" + c.js + ");"); F(0, 0); return function (x, a) { var y = F(x, a); return typeof y === "number" ? y : NaN; }; } catch (e) {}
    }
    var f = fonction(c);
    return f ? function (x) { return f(x); } : null;
  }

  // A(x) = ∫ₐˣ f : aire signée colorée sous f (bleu au-dessus de l'axe, orange en
  // dessous), points (x ; A(x)) déposés pas à pas sur un second repère, tableau,
  // pente de A comparée à f(x), conjecture de l'élève vérifiée sur les points.
  function aire(host, c) {
    var fs = (c.fs || []).map(fonction), noms = c.noms || [];
    var reps = (c.reponse || []).map(fonctionXA);
    var k = 0, f = fs[0], rep = reps[0] || null, libre = false;
    var a = c.a != null ? c.a : 0, x = a;
    // nom de la variable (site : fonction-aire(…, variable: "t")) ; « x » par défaut
    var V = c.variable || "x", AV = "A(" + V + ")";
    var pas = c.pas || pasRond(c.xmax - c.xmin, 12);
    var gauche = c.gauche !== false;
    var vus = {}, anim = null, relier = false, voirPente = false, voirTab = false, repVue = false, conj = null;
    var fen = c.fen || [[c.ymin != null ? c.ymin : -5, c.ymax != null ? c.ymax : 5]];
    var R1 = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: fen[0][0], ymax: fen[0][1], xlabel: c.xlabel || "x", ylabel: c.ylabel || "y", h: 260 });
    var R2 = c.bas === false ? null :
      Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: -1, ymax: 1, xlabel: c.xlabel || "x", ylabel: c.aylabel || "A(x)", h: 260 });

    // primitive numérique G(x) = ∫ de xmin à x (Simpson sur chaque maille : exact jusqu'au degré 3)
    var M = 2000, hM = (c.xmax - c.xmin) / M, G = [];
    function simpson1(u, v) {
      var fu = f(u), fm = f((u + v) / 2), fv = f(v);
      return (v - u) * (fu + 4 * fm + fv) / 6;
    }
    // adaptatif : une maille qui contient un saut (fonction en paliers) est subdivisée
    function simpson(u, v, prof) {
      if (u === v) return 0;
      var S = simpson1(u, v), m = (u + v) / 2, S2 = simpson1(u, m) + simpson1(m, v);
      prof = prof || 0;
      if (prof >= 30 || Math.abs(S2 - S) < 1e-10 * Math.max(1, Math.abs(S2))) return S2;
      return simpson(u, m, prof + 1) + simpson(m, v, prof + 1);
    }
    function tabuler() {
      G = [0];
      for (var i = 0; i < M; i++) {
        var u = c.xmin + i * hM;
        G.push(G[i] + simpson(u, u + hM));
      }
    }
    function Gx(t) {
      var i = Math.max(0, Math.min(M - 1, Math.floor((t - c.xmin) / hM)));
      var u = c.xmin + i * hM;
      return G[i] + simpson(u, t);
    }
    function A(t) { return Gx(t) - Gx(a); }
    function xMin() { return gauche ? c.xmin : a; }

    function fenetreA() {
      if (!R2) return;
      if (c.aymin != null && c.aymax != null) { R2.ymin = c.aymin; R2.ymax = c.aymax; }
      else {
        var lo = 0, hi = 0, ga = Gx(a);
        for (var i = 0; i <= M; i += 4) {
          var t = c.xmin + i * hM, v = G[i] - ga;
          if (t < xMin() - 1e-12 || !isFinite(v)) continue;
          lo = Math.min(lo, v); hi = Math.max(hi, v);
        }
        var mg = (hi - lo) * 0.08 || 1;
        R2.ymin = c.aymin != null ? c.aymin : lo - mg;
        R2.ymax = c.aymax != null ? c.aymax : hi + mg;
      }
      R2.dessinerAxes();
    }
    function fenetreF() {               // fonction tapée librement : fenêtre recalculée
      var v = [];
      for (var i = 0; i <= 400; i++) { var y = f(c.xmin + (c.xmax - c.xmin) * i / 400); if (isFinite(y)) v.push(y); }
      v.sort(function (p, q) { return p - q; });
      var q = Math.floor(v.length / 20); v = v.slice(q, v.length - q);
      if (!v.length) return;
      var lo = Math.min(0, v[0]), hi = Math.max(0, v[v.length - 1]), mg = (hi - lo) * 0.1 || 1;
      R1.ymin = lo - mg; R1.ymax = hi + mg; R1.dessinerAxes();
    }

    // indices j des points x = a + j·pas
    function jMin() { return Math.ceil((xMin() - a) / pas - 1e-9); }
    function jMax() { return Math.floor((c.xmax - a) / pas + 1e-9); }
    function xj(j) { var v = a + j * pas; return Math.abs(v) < 1e-12 ? 0 : v; }
    function deposer(x0, x1) {         // points franchis entre x0 et x1
      var lo = Math.min(x0, x1), hi = Math.max(x0, x1);
      for (var j = Math.max(jMin(), Math.ceil((lo - a) / pas - 1e-9)); j <= Math.min(jMax(), Math.floor((hi - a) / pas + 1e-9)); j++) vus[j] = true;
    }
    function listeVus() { return Object.keys(vus).map(Number).sort(function (p, q) { return p - q; }); }

    function zone() {                   // aire signée entre a et x, colorée selon le signe de f
      if (Math.abs(x - a) < 1e-12) return;
      var n = 240, lo = Math.min(a, x), hi = Math.max(a, x), dp = "", dn = "", y0 = R1.Y(0);
      var pts = [];
      for (var i = 0; i <= n; i++) { var t = lo + (hi - lo) * i / n, y = f(t); pts.push([t, isFinite(y) ? y : 0]); }
      function chemin(sel) {
        var d = "M" + R1.X(lo).toFixed(1) + " " + y0.toFixed(1);
        pts.forEach(function (q) { d += "L" + R1.X(q[0]).toFixed(1) + " " + R1.Y(sel(q[1])).toFixed(1); });
        return d + "L" + R1.X(hi).toFixed(1) + " " + y0.toFixed(1) + "Z";
      }
      dp = chemin(function (y) { return Math.max(y, 0); });
      dn = chemin(function (y) { return Math.min(y, 0); });
      el("path", { d: dp, "class": "ia-aire-pos" }, R1.corps);
      el("path", { d: dn, "class": "ia-aire-neg" }, R1.corps);
    }
    function parts() {                  // aire au-dessus (P) et en dessous (N) de l'axe, entre a et x
      var lo = Math.min(a, x), hi = Math.max(a, x), n = 400, P = 0, N = 0, d = (hi - lo) / n;
      // Simpson adaptatif sur max(f, 0) et max(-f, 0) : exact aussi pour une fonction en paliers
      function ad(g, u, v, prof) {
        var m = (u + v) / 2, S = (v - u) * (g(u) + 4 * g(m) + g(v)) / 6;
        var S2 = (m - u) * (g(u) + 4 * g((u + m) / 2) + g(m)) / 6 + (v - m) * (g(m) + 4 * g((m + v) / 2) + g(v)) / 6;
        if (prof >= 30 || Math.abs(S2 - S) < 1e-10 * Math.max(1, Math.abs(S2))) return S2;
        return ad(g, u, m, prof + 1) + ad(g, m, v, prof + 1);
      }
      var gp = function (t) { var y = f(t); return isFinite(y) ? Math.max(y, 0) : 0; };
      var gn = function (t) { var y = f(t); return isFinite(y) ? Math.max(-y, 0) : 0; };
      for (var i = 0; i < n; i++) {
        var u = lo + i * d;
        P += ad(gp, u, u + d, 0); N += ad(gn, u, u + d, 0);
      }
      return [P, N];
    }

    function dessiner() {
      R1.vider(); if (R2) R2.vider();
      zone();
      R1.courbe(f, "ia-courbe");
      R1.segment(a, R1.ymin, a, R1.ymax, "ia-borne");
      R1.segment(x, R1.ymin, x, R1.ymax, "ia-borne ia-borne-x");
      var ta = el("text", { x: R1.X(a) + 4, y: R1.M.h + 12, "class": "ia-lab-axe" }, R1.corps); ta.textContent = "a";
      var tx = el("text", { x: R1.X(x) + 4, y: R1.M.h + 26, "class": "ia-lab-axe ia-lab-x" }, R1.corps); tx.textContent = V;
      var fx = f(x), Ax = A(x);
      if (voirPente && isFinite(fx)) { R1.segment(x, 0, x, fx, "ia-seg-fx"); R1.point(x, fx, "ia-pt ia-pt2", 4.5); }

      // second repère : A
      if (R2) {
      R2.segment(a, R2.ymin, a, R2.ymax, "ia-borne");
      if (relier) {
        var L = listeVus();
        if (L.length > 1) R2.courbe(A, "ia-courbe", xj(L[0]), xj(L[L.length - 1]));
      }
      if (conj) R2.courbe(function (t) { return conj({ x: t, a: a }); }, "ia-courbe2");
      if (rep) {
        var g = el("g", { "class": "ia-rep rep" + (repVue ? " vu" : "") }, R2.corps);
        R2.courbe(function (t) { return rep(t, a); }, "ia-courbe ia-courbe-rep", xMin(), c.xmax, g);
      }
      listeVus().forEach(function (j) { var t = xj(j), v = A(t); if (isFinite(v)) R2.point(t, v, "ia-pt", 3.6); });
      if (isFinite(Ax)) {
        if (voirPente) {
          var e = pas / 50, m = (A(x + e) - A(x - e)) / (2 * e);
          R2.courbe(function (t) { return Ax + m * (t - x); }, "ia-tangente", x - (c.xmax - c.xmin) / 6, x + (c.xmax - c.xmin) / 6);
        }
        R2.segment(x, R2.ymin, x, R2.ymax, "ia-borne ia-borne-x");
        R2.point(x, Ax, "ia-pt ia-pt2", 5);
      }
      }

      // textes
      var pn = parts(), P = pn[0], N = pn[1];
      var html = V + " = " + fmt(x, 3) + " · <b>" + AV + " = " + fmt(Ax, 3) + "</b>";
      if (Math.abs(x - a) > 1e-12) {
        html += "<br><span class=\"ia-pos-t\">aire au-dessus de l'axe : " + fmt(P, 3) + "</span> · " +
                "<span class=\"ia-neg-t\">aire en dessous : " + fmt(N, 3) + "</span> · " +
                (x > a ? AV + " = " + fmt(P, 3) + " − " + fmt(N, 3)
                       : V + " &lt; a : on va de a vers la gauche, " + AV + " = −(" + fmt(P, 3) + " − " + fmt(N, 3) + ")");
      }
      if (voirPente && R2 && isFinite(Ax)) {
        var e2 = pas / 50;
        html += "<br>pente de la tangente au graphe de A en x : <b>" + fmt((A(x + e2) - A(x - e2)) / (2 * e2), 3) +
                "</b> · f(x) = <b>" + fmt(fx, 3) + "</b>";
      }
      txt.innerHTML = html;
      if (voirTab) tableau();
      verifier();
    }

    function tableau() {
      var L = listeVus();
      if (!L.length) { boiteTab.innerHTML = "<p class=\"ia-msg\">Aucun point tracé.</p>"; return; }
      var s = "<table class=\"ia-table\"><thead><tr><th>" + V + "</th><th>" + AV + "</th></tr></thead><tbody>";
      L.forEach(function (j) { var t = xj(j); s += "<tr><td>" + fmt(t, 3) + "</td><td>" + fmt(A(t), 3) + "</td></tr>"; });
      boiteTab.innerHTML = s + "</tbody></table>";
    }

    function verifier() {
      if (!saisie || !R2) return;
      if (!conj) { msg.textContent = ""; msg.className = "ia-msg"; return; }
      var L = listeVus();
      if (!L.length) { msg.textContent = "Trace d'abord quelques points."; msg.className = "ia-msg"; return; }
      var tol = 1e-3 * Math.max(1, R2.ymax - R2.ymin);
      for (var i = 0; i < L.length; i++) {
        var t = xj(L[i]), v = A(t), w = conj({ x: t, a: a });
        if (!isFinite(v)) continue;
        if (!isFinite(w) || Math.abs(v - w) > tol) {
          msg.textContent = "✗ En x = " + fmt(t, 3) + " : A(x) = " + fmt(v, 3) + ", ta formule donne " + fmt(w, 3) + ".";
          msg.className = "ia-msg ia-msg-ko"; return;
        }
      }
      msg.textContent = "✓ Ta formule passe par les " + L.length + " points tracés." +
        (L.length < 4 ? " Trace-en d'autres pour être plus sûr." : "");
      msg.className = "ia-msg ia-msg-ok";
    }

    function arreter() { if (anim) { clearInterval(anim); anim = null; bAnim.classList.remove("on"); } }
    function aller(nx) { nx = Math.max(xMin(), Math.min(c.xmax, nx)); deposer(x, nx); x = nx; cx.input.value = x; cx.maj(); }
    function pasVers(sens) {
      var j = Math.round((x - a) / pas);
      if (Math.abs(xj(j) - x) > 1e-9) j = sens > 0 ? Math.floor((x - a) / pas) : Math.ceil((x - a) / pas);
      var nj = j + sens;
      if (nj < jMin() || nj > jMax()) return false;
      aller(xj(nj));
      return true;
    }
    function reinit() { arreter(); vus = {}; x = a; vus[0] = true; fenetreA(); cx.input.min = xMin(); cx.input.value = x; cx.maj(); }
    function choisir(i) {
      k = i; f = fs[i]; rep = reps[i] || null; libre = false; repVue = false;
      if (bRep) { bRep.classList.remove("on"); bRep.textContent = "voir la réponse"; bRep.hidden = !rep; }
      [].forEach.call(bf.children, function (b, j) { b.classList.toggle("on", j === i); });
      var w = fen[i] || fen[0]; R1.ymin = w[0]; R1.ymax = w[1]; R1.dessinerAxes();
      tabuler(); reinit();
    }

    if (c.fixe) {                       // figure fixe (exercice) : comme dans le PDF, sans réglage ni valeur
      x = c.xfin != null ? c.xfin : c.xmax;
      tabuler(); fenetreA();
      zone();
      R1.courbe(f, "ia-courbe");
      R1.segment(a, R1.ymin, a, R1.ymax, "ia-borne");
      R1.segment(x, R1.ymin, x, R1.ymax, "ia-borne");
      if (R2) { R2.segment(a, R2.ymin, a, R2.ymax, "ia-borne"); R2.point(a, 0, "ia-pt", 4); }
      host.classList.add("ia-aire");
      return;
    }
    var txt = info(), cc = ctrl(), bs = ctrl(), bf = ctrl(), boiteTab = h("div", "ia-tab-boite"), msg = h("div", "ia-msg");
    var saisie = null, bRep = null;
    if (fs.length > 1) {
      fs.forEach(function (g, i) {
        bf.appendChild(bouton("f(x) = " + (noms[i] || "f" + (i + 1)), function () { choisir(i); }));
      });
      host.insertBefore(bf, R1.svg);
    }
    if (c.libre) {
      var lf = h("label", "ia-saisie"), inf = h("input");
      lf.appendChild(h("span", "ia-lab", "f(x) =")); inf.type = "text"; inf.placeholder = "par ex. x² − 1"; lf.appendChild(inf);
      var mf = h("span", "ia-msg");
      lf.appendChild(bouton("tracer", function () {
        try {
          var g = lireExpression(inf.value, ["x"]);
          f = function (t) { var y = g({ x: t }); return typeof y === "number" ? y : NaN; };
          rep = null; libre = true; mf.textContent = ""; if (bRep) bRep.hidden = true;
          [].forEach.call(bf.children, function (b) { b.classList.remove("on"); });
          fenetreF(); tabuler(); reinit();
        } catch (e) { mf.textContent = e.message; mf.className = "ia-msg ia-msg-ko"; }
      }));
      lf.appendChild(mf);
      var cl = ctrl(); cl.appendChild(lf); host.insertBefore(cl, R1.svg);
    }
    var cx = curseur(V + " =", xMin(), c.xmax, (c.xmax - c.xmin) / 600, x, function (v) {
      if (v !== x) { deposer(x, v); x = v; }
      dessiner();
    });
    cx.input.step = "any";                 // x exactement sur les points a + k·pas
    cx.input.addEventListener("pointerdown", arreter);
    cc.appendChild(cx);
    var ca = null;
    if (c.amobile !== false) {
      ca = curseur("a =", c.xmin, c.xmax, pas, a, function (v) {
        if (v !== a) { a = v; reinit(); }
      });
      cc.appendChild(ca);
    }
    bs.appendChild(bouton("← un pas", function () { arreter(); pasVers(-1); }));
    bs.appendChild(bouton("un pas →", function () { arreter(); pasVers(1); }));
    var bAnim = bouton("▶ animer", function () {
      if (anim) { arreter(); return; }
      bAnim.classList.add("on");
      var sens = 1;
      if (x >= c.xmax - 1e-9) { if (gauche && x > xMin()) { aller(a); sens = -1; } else aller(a); }
      anim = setInterval(function () {
        if (pasVers(sens)) return;
        if (sens > 0 && gauche && xMin() < a) { aller(a); sens = -1; return; }
        arreter();
      }, 450);
    });
    bs.appendChild(bAnim);
    bs.appendChild(bouton("effacer", function () { reinit(); }));
    var bs2 = ctrl();
    bs2.appendChild(bouton("relier les points", function () { relier = !relier; this.classList.toggle("on", relier); dessiner(); }));
    bs2.appendChild(bouton("pente de A", function () { voirPente = !voirPente; this.classList.toggle("on", voirPente); dessiner(); }));
    bs2.appendChild(bouton("tableau", function () { voirTab = !voirTab; this.classList.toggle("on", voirTab); boiteTab.hidden = !voirTab; dessiner(); }));
    boiteTab.hidden = true;
    if (reps.some(Boolean)) {
      bRep = bouton("voir la réponse", function () {
        repVue = !repVue; bRep.classList.toggle("on", repVue); bRep.textContent = repVue ? "cacher la réponse" : "voir la réponse"; dessiner();
      });
      bRep.hidden = !rep;
      bs2.appendChild(bRep);
    }
    if (!R2) { bs.hidden = true; bs2.hidden = true; }
    host.appendChild(cc); host.appendChild(bs); host.appendChild(bs2); host.appendChild(txt);
    if (c.conjecture !== false && R2) {
      var lc = h("label", "ia-saisie"), inc = h("input");
      lc.appendChild(h("span", "ia-lab", "Ma conjecture : A(x) =")); inc.type = "text"; inc.placeholder = "formule en x (et a)";
      inc.setAttribute("autocomplete", "off"); inc.spellcheck = false;
      lc.appendChild(inc);
      inc.addEventListener("input", function () {
        if (!inc.value.trim()) { conj = null; dessiner(); return; }
        try { var g = lireExpression(inc.value, ["x", "a"]); g({ x: 1, a: a }); conj = g; dessiner(); }
        catch (e) { conj = null; dessiner(); msg.textContent = e.message; msg.className = "ia-msg ia-msg-ko"; }
      });
      var c2 = ctrl(); c2.appendChild(lc); host.appendChild(c2);
      saisie = inc;
    }
    host.appendChild(msg); host.appendChild(boiteTab);
    host.classList.add("ia-aire");
    if (fs.length > 1) bf.firstChild.classList.add("on");
    tabuler(); reinit();
    if (ca) ca.maj();
  }
  window.TypwebLireExpression = lireExpression;

  // Zone hachurée entre f et g (ou l'axe) sur [a ; b] : figure fixe (#zone-aire).
  function zone(host, c) {
    var f = fonction(c.f), g = c.g ? fonction(c.g) : function () { return 0; };
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: "x", ylabel: "y" });
    var n = 240, d = "";
    for (var i = 0; i <= n; i++) { var t = c.a + (c.b - c.a) * i / n; d += (i ? "L" : "M") + R.X(t).toFixed(1) + " " + R.Y(f(t)).toFixed(1); }
    for (var j = n; j >= 0; j--) { var u = c.a + (c.b - c.a) * j / n; d += "L" + R.X(u).toFixed(1) + " " + R.Y(g(u)).toFixed(1); }
    el("path", { d: d + "Z", "class": "ia-aire-pos" }, R.corps);
    R.courbe(f, "ia-courbe");
    if (c.g) R.courbe(g, "ia-courbe");
    (c.etiquettes || []).forEach(function (lab, k) {
      var h = k === 0 ? f : g, xl = c.xmax - (c.xmax - c.xmin) * 0.12, y = Math.max(c.ymin, Math.min(c.ymax, h(xl)));
      var t = el("text", { x: R.X(xl) + 3, y: R.Y(y) - 6, "class": "ia-lab-axe" }, R.corps); t.textContent = lab;
    });
  }

  // Illustration fixe déclarative (#graphique).
  function fleche(R, x1, y1, x2, y2) {
    var ax = R.X(x1), ay = R.Y(y1), bx = R.X(x2), by = R.Y(y2), dx = bx - ax, dy = by - ay, l = Math.sqrt(dx * dx + dy * dy);
    el("line", { x1: ax, y1: ay, x2: bx, y2: by, "class": "ia-seg" }, R.corps);
    if (!l) return;
    var ux = dx / l, uy = dy / l, t = 7;
    el("path", { d: "M" + bx + " " + by + "L" + (bx - t * ux + t * 0.45 * uy) + " " + (by - t * uy - t * 0.45 * ux) +
      "L" + (bx - t * ux - t * 0.45 * uy) + " " + (by - t * uy + t * 0.45 * ux) + "Z", "class": "ia-fleche" }, R.corps);
  }
  function graphique(host, c) {
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: c.ymin, ymax: c.ymax, xlabel: c.xlabel || "x", ylabel: c.ylabel || "y", sansgrad: c.grille === false });
    (c.zones || []).forEach(function (z) {
      var f = fonction(z.f), g = z.g ? fonction(z.g) : function () { return 0; }, n = 200, d = "";
      for (var i = 0; i <= n; i++) { var t = z.a + (z.b - z.a) * i / n; d += (i ? "L" : "M") + R.X(t).toFixed(1) + " " + R.Y(f(t)).toFixed(1); }
      for (var j = n; j >= 0; j--) { var u = z.a + (z.b - z.a) * j / n; d += "L" + R.X(u).toFixed(1) + " " + R.Y(g(u)).toFixed(1); }
      el("path", { d: d + "Z", "class": z.style === "neg" ? "ia-aire-neg" : "ia-aire-pos" }, R.corps);
    });
    (c.rectangles || []).forEach(function (r) {
      el("rect", { x: R.X(r[0]), y: Math.min(R.Y(r[2]), R.Y(0)), width: R.X(r[1]) - R.X(r[0]), height: Math.abs(R.Y(r[2]) - R.Y(0)),
        "class": "ia-rect" + (r[3] === "tirets" ? " ia-rect-exces" : "") }, R.corps);
    });
    (c.courbes || []).forEach(function (k) {
      var f = fonction(k.f); if (f) R.courbe(f, k.style === "tirets" ? "ia-courbe2" : k.style === "fin" ? "ia-courbe ia-fine" : "ia-courbe");
    });
    (c.segments || []).forEach(function (q) {
      if (q[4] === "fleche") fleche(R, q[0], q[1], q[2], q[3]);
      else if (q[4] === "double") { fleche(R, q[0], q[1], q[2], q[3]); fleche(R, q[2], q[3], q[0], q[1]); }
      else R.segment(q[0], q[1], q[2], q[3], q[4] === "tirets" ? "ia-borne" : "ia-seg");
    });
    (c.points || []).forEach(function (p) { R.point(p[0], p[1], "ia-pt", 4); });
    (c.textes || []).forEach(function (t) {
      var e = el("text", { x: R.X(t[0]), y: R.Y(t[1]) + 4, "class": "ia-etiq ia-halo", "text-anchor": "middle" }, R.corps); e.textContent = t[2];
    });
  }

  // Solide de révolution approché par n cylindres, en perspective (#cylindres).
  function cylindres(host, c) {
    var f = fonction(c.f), n = c.n || 4, meth = c.methode || "defaut", rmax = 0;
    for (var i = 0; i <= 200; i++) rmax = Math.max(rmax, Math.abs(f(c.a + (c.b - c.a) * i / 200)) || 0);
    var ym = rmax * 1.2 || 1;
    var R = Repere(host, { xmin: c.xmin, xmax: c.xmax, ymin: -ym, ymax: ym, xlabel: "x", ylabel: "", sansgrad: true, h: 300 });
    var e = 0.22 * (c.xmax - c.xmin) / (2 * ym) * (300 / 520);
    function exact() { var N = 2000, s = 0, d = (c.b - c.a) / N; for (var k = 0; k < N; k++) { var y = f(c.a + (k + 0.5) * d); s += y * y * d; } return Math.PI * s; }
    var V = exact();
    function ellipse(xc, r, cls) {
      var d = "";
      for (var k = 0; k <= 48; k++) { var t = 2 * Math.PI * k / 48; d += (k ? "L" : "M") + R.X(xc + e * r * Math.cos(t)).toFixed(1) + " " + R.Y(r * Math.sin(t)).toFixed(1); }
      el("path", { d: d, "class": cls }, R.corps);
    }
    function dessiner() {
      R.vider();
      var dx = (c.b - c.a) / n, S = 0;
      for (var i = 0; i < n; i++) {
        var u = c.a + i * dx, v = u + dx, lo = Infinity, hi = 0;
        for (var k = 0; k <= 24; k++) { var y = Math.abs(f(u + dx * k / 24)); lo = Math.min(lo, y); hi = Math.max(hi, y); }
        var r = meth === "exces" ? hi : meth === "milieu" ? Math.abs(f(u + dx / 2)) : lo;
        S += Math.PI * r * r * dx;
        if (r > 0) {
          el("rect", { x: R.X(u), y: R.Y(r), width: R.X(v) - R.X(u), height: R.Y(-r) - R.Y(r), "class": "ia-cyl" }, R.corps);
          ellipse(u, r, "ia-cyl-arriere"); ellipse(v, r, "ia-cyl-face");
        }
      }
      R.courbe(f, "ia-courbe", c.a, c.b);
      R.courbe(function (x) { return -f(x); }, "ia-courbe2", c.a, c.b);
      txt.innerHTML = "n = " + n + " · somme des volumes des cylindres = <b>" + fmt(S, 3) + "</b> · volume exact π∫f(x)²dx ≈ " + fmt(V, 3);
    }
    var txt = info(), cc = ctrl(), bs = ctrl();
    var cn = curseur("n =", 1, 60, 1, n, function (v) { n = v; dessiner(); }, function (v) { return String(v); });
    cc.appendChild(cn);
    [["defaut", "par défaut"], ["exces", "par excès"], ["milieu", "au milieu"]].forEach(function (m) {
      var b = bouton(m[1], function () { meth = m[0]; [].forEach.call(bs.children, function (x) { x.classList.toggle("on", x === b); }); dessiner(); });
      if (m[0] === meth) b.classList.add("on");
      bs.appendChild(b);
    });
    host.appendChild(cc); host.appendChild(bs); host.appendChild(txt);
    cn.maj();
  }

  var WIDGETS = { graphique: graphique, cylindres: cylindres, zone: zone, aire: aire, curseurs: fcurseurs, graphe: graphe, suite: suite, droite: droite, rangs: rangs, tangente: tangente, trigo: trigo, log: replog, riemann: riemann, chasles: chasles, constante: constante, somme: sommeFonctions, binomiale: binomiale, normale: normale, galton: galton, densite: densite, approx: approx };
  function construire(host) {
    if (host.dataset.wired) return;
    host.dataset.wired = "1";
    var cfg = {};
    try { cfg = JSON.parse(host.dataset.cfg || "{}"); } catch (e) { host.textContent = "Figure : réglages illisibles."; return; }
    var w = WIDGETS[host.dataset.ia];
    if (!w) { host.textContent = "Figure inconnue : " + host.dataset.ia; return; }
    try { w(host, cfg); legende(host, cfg); } catch (e) { host.textContent = "Figure non disponible (" + e.message + ")."; }
  }
  function setup() { document.querySelectorAll(".ia").forEach(construire); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup); else setup();
  window.TypwebInteractif = { setup: setup };
})();
