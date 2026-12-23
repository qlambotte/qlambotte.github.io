/* vue-interro.js — montrer l'énoncé d'une question (découpé dans le PDF de l'interro) et la copie scannée d'un élève.
   Commun à la page Interros et à la page élève ; la lecture d'un PDF scanné sert aussi à la page Tickets. Classes CSS attendues dans la page : in-msg, in-ligne.
   TypwebInterroVue.creer({ lire }) ; lire(chemin) → { objet } (fichier déchiffré, objet = null s'il n'existe pas). */
(function () {
  "use strict";
  var R = window.TypwebReport, ici = document.currentScript.src, pdfjs = null;
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function bouton(txt, cls, f) { var b = el("button", cls, txt); b.type = "button"; b.addEventListener("click", f); return b; }
  function msg(z, t, genre) { z.textContent = t || ""; z.className = "in-msg" + (genre ? " " + genre : ""); }
  function message() { var m = el("div", "in-msg"); m.setAttribute("role", "status"); return m; }

  async function chargerPdfjs() {
    if (!pdfjs) { pdfjs = await import(new URL("pdfjs.min.js", ici).href); pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs.worker.min.js", ici).href; }
    return pdfjs;
  }
  async function ouvrirPdf(octets) { return (await chargerPdfjs()).getDocument({ data: octets, isEvalSupported: false }).promise; }
  async function rendrePage(doc, n, dpi, maxi) {
    var p = await doc.getPage(n), v = p.getViewport({ scale: 1 }), e = dpi / 72;
    if (maxi && Math.max(v.width, v.height) * e > maxi) e = maxi / Math.max(v.width, v.height);
    v = p.getViewport({ scale: e });
    var cv = el("canvas"); cv.width = Math.round(v.width); cv.height = Math.round(v.height);
    var x = cv.getContext("2d", { willReadFrequently: true, alpha: false });
    x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height);
    await p.render({ canvasContext: x, viewport: v }).promise; p.cleanup();
    return cv;
  }
  function deB64(t) { var s = atob(t), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
  function decoupe(cv, c) {
    var k = cv.width / 210, L = Math.min(Math.round(c.l * k), cv.width - Math.round(c.x * k)), H = Math.min(Math.round(c.h * k), cv.height - Math.round(c.y * k));
    var im = cv.getContext("2d").getImageData(Math.round(c.x * k), Math.round(c.y * k), L, H), bas = 0;
    for (var i = 0; i < im.data.length; i += 4) if (im.data[i] < 160) bas = (i / 4 / L) | 0;    // blanc du bas retiré
    var r = el("canvas"); r.width = L; r.height = Math.min(H, bas + Math.round(3 * k)); r.getContext("2d").putImageData(im, 0, 0);
    return r;
  }

  /* ---------- pages scannées (Interros, Tickets) ---------- */
  var FLOU = 0.5;
  function gris(cv) { return window.LecteurAruco.versGris(cv.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); }
  function blanche(g, L, H) {                // page sans écriture (verso) : presque aucun point nettement plus sombre que le papier
    var h = new Uint32Array(256), n = 0, i, x, y, a = Math.round(L * 0.04), b = Math.round(H * 0.04);
    for (y = b; y < H - b; y += 2) for (x = a; x < L - a; x += 2) { h[g[y * L + x]]++; n++; }
    for (var s = 0, p = 255; p > 0 && s < n * 0.4; p--) s += h[p];
    for (var e = 0, k = 0; k < p - 45; k++) e += h[k];
    return e < n * 0.0003;
  }
  function image(cv, largeur) {              // niveaux de gris, réduite, WebP (JPEG si le navigateur ne sait pas) → adresse data:
    var k = Math.min(1, largeur / Math.min(cv.width, cv.height)), r = el("canvas"); r.width = Math.round(cv.width * k); r.height = Math.round(cv.height * k);
    var x = r.getContext("2d", { alpha: false }); x.imageSmoothingQuality = "high"; x.drawImage(cv, 0, 0, r.width, r.height);
    var d = x.getImageData(0, 0, r.width, r.height), o = d.data;
    for (var i = 0; i < o.length; i += 4) o[i] = o[i + 1] = o[i + 2] = (o[i] * 77 + o[i + 1] * 150 + o[i + 2] * 29) >> 8;
    x.putImageData(d, 0, 0);
    var u = r.toDataURL("image/webp", FLOU);
    return u.indexOf("data:image/webp") === 0 ? u : r.toDataURL("image/jpeg", FLOU);
  }

  function creer(o) {
    var enonces = {}, copies = {};
    // énoncé de la ligne l, dans la version de l'élève
    async function voirEnonce(vue, interro, l, version) {
      vider(vue); var tour = vue.tour = {}, mo = interro.modele, ver = mo.versions[version] ? version : "A";
      vue.appendChild(el("h3", "", l.nom + " " + (l.detail || "") + " · version " + ver));
      var m = message(); vue.appendChild(m); msg(m, "Énoncé…");
      try {
        if (!enonces[interro.id]) {
          var x = (await o.lire("eleves/interros/" + interro.id + "-enonces.json")).objet;
          if (!x) throw new Error("Énoncés introuvables : ajoute à nouveau le paquet de l'interro.");
          enonces[interro.id] = { A: await ouvrirPdf(deB64(x.A)), B: await ouvrirPdf(deB64(x.B)) };
        }
        var qs = mo.versions[ver].questions.filter(function (q) { return l.question ? q.n === l.question : q.genre === "qcm" && q.comp === l.comp; }), page = 0, cv = null;
        for (var i = 0; i < qs.length; i++) {
          if (qs[i].page !== page) { page = qs[i].page; cv = await rendrePage(enonces[interro.id][ver], page, 150); }
          if (vue.tour !== tour) return;                        // une autre question a été touchée entre-temps
          vue.appendChild(decoupe(cv, qs[i].cadre));
          if (l.genre === "choix") vue.appendChild(el("p", "doux", "Bonne réponse : " + qs[i].ok));
        }
        msg(m, "");
      } catch (e) { msg(m, e.message, "err"); }
    }
    async function lireCopie(r) {
      var c = copies[r.copie] || (copies[r.copie] = (await o.lire("eleves/copies/" + r.copie + ".json")).objet);
      if (!c) throw new Error("Copie introuvable dans le dépôt.");
      return c;
    }
    // page de la copie où se trouve la question l (null : la feuille de report)
    function pageDe(interro, r, l, n) {
      if (!l || n < 2) return 0;
      var ver = interro.modele.versions[r.valeurs.version] || interro.modele.versions.A;
      var q = l.question ? ver.questions[l.question - 1] : ver.questions.filter(function (x) { return x.genre === "qcm" && x.comp === l.comp; })[0];
      return 1 + R.pageCopie(n - 1, ver.pages, q.page);
    }
    async function voirCopie(vue, interro, r, l, page) {
      vider(vue); var tour = vue.tour = {}, m = message(); vue.appendChild(m); msg(m, "Copie…");
      try {
        var c = await lireCopie(r), n = c.pages.length;
        if (vue.tour !== tour) return;
        montrer(page !== undefined ? page : pageDe(interro, r, l, n));
      } catch (e) { msg(m, e.message, "err"); }
      function montrer(j) {
        vider(vue);
        var b = el("div", "in-ligne"), p = bouton("‹", "btn t", function () { montrer(j - 1); }), s = bouton("›", "btn t", function () { montrer(j + 1); });
        p.disabled = j === 0; s.disabled = j === n - 1; p.setAttribute("aria-label", "Page précédente"); s.setAttribute("aria-label", "Page suivante");
        b.appendChild(p); b.appendChild(el("span", "", j ? "Copie, page " + j + " / " + (n - 1) : "Feuille de report")); b.appendChild(s); vue.appendChild(b);
        if (!c.pages[j]) { vue.appendChild(el("p", "doux", "Page blanche (non enregistrée).")); return; }
        var im = el("img"); im.alt = j ? "Page " + j + " de la copie" : "Feuille de report"; im.src = c.pages[j]; vue.appendChild(im);
      }
    }
    return { voirEnonce: voirEnonce, voirCopie: voirCopie, lireCopie: lireCopie,
             oublierEnonces: function () { enonces = {}; }, oublierCopie: function (id) { delete copies[id]; } };
  }
  window.TypwebInterroVue = { creer: creer, ouvrirPdf: ouvrirPdf, rendrePage: rendrePage, gris: gris, blanche: blanche, image: image };
})();
