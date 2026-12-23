/* interros-ui.js — page « Interros » (interros.html), étape 1 du suivi des élèves : importer le scan d'une classe
   (feuilles de report et copies), vérifier, enregistrer chiffré, consulter et corriger.
   Dépôt privé (dossier eleves/, tout chiffré par le coffre ; noms de fichiers aléatoires, messages neutres) :
     eleves/interros.json               { format: "typweb.interros.v1", interros: [{ id, slug, titre, date, jour, uaa, classes, total }] }
     eleves/interros/<id>.json          { format: "typweb.interro.v1", id, modele, resultats: { <classe>: { <id élève>: résultat } } }
     eleves/interros/<id>-enonces.json  { A, B }   (PDF des énoncés, base64)
     eleves/copies/<id>.json            { format: "typweb.copie.v1", pages: [image, …] }   (page 0 : la feuille de report)
   résultat = { t, source: "scan" | "main", valeurs: { <ligne>: valeur }, points, copie?, pages? } ; l'id de l'élève (eleves.js), jamais le nom.
   Le scan est lu ici (pdf.js), page par page ; rien ne part avant « Enregistrer ». Tout le texte passe par textContent. */
(function () {
  "use strict";
  var K = window.TypwebCoffre, E = window.TypwebEleves, R = window.TypwebReport, IV = window.TypwebInterroVue;
  var INDEX = "eleves/interros.json", DPI = 200, LARGEUR_COPIE = 1240, FLOU = 0.5;
  var S = null;
  try { S = window.TypwebSync.creer({}); } catch (e) { S = null; }
  var etat = { session: null, classes: null, index: null, interro: null, classe: null, scan: null, eleve: null };
  var vues = IV.creer({ lire: lire }), ouvrirPdf = IV.ouvrirPdf, rendrePage = IV.rendrePage, detecteur = window.LecteurAruco.creer({});

  /* ---------- petits outils ---------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function bouton(txt, cls, f, id) { var b = el("button", cls || "btn", txt); b.type = "button"; if (id) b.id = id; b.addEventListener("click", f); return b; }
  function msg(z, t, genre) { z.textContent = t || ""; z.className = "in-msg" + (genre ? " " + genre : ""); }
  function message() { var m = el("div", "in-msg"); m.setAttribute("role", "status"); return m; }
  function carte(titre) { var c = el("section", "carte"); if (titre) c.appendChild(el("h2", "", titre)); $("page").appendChild(c); return c; }
  function ident(p) { var o = crypto.getRandomValues(new Uint8Array(9)), a = "abcdefghijkmnopqrstuvwxyz23456789", s = p; o.forEach(function (x) { s += a.charAt(x % a.length); }); return s; }
  function copie(o) { return JSON.parse(JSON.stringify(o)); }
  function nom(e) { return e.nom + " " + e.prenom; }
  function options(sel, liste, val) { liste.forEach(function (x) { var o = el("option", "", x[1]); o.value = x[0]; sel.appendChild(o); }); if (val !== undefined && val !== null) sel.value = val; return sel; }
  function eleves() { return E.presents(etat.classes, etat.classe).slice().sort(function (a, b) { return nom(a).localeCompare(nom(b), "fr"); }); }
  function eleve(id) { return ((etat.classes.classes[etat.classe] || {}).eleves || []).filter(function (e) { return e.id === id; })[0]; }
  function resultats() { var r = etat.interro.objet.resultats; return r[etat.classe] || {}; }
  function fichier(accept, plusieurs, id, f) {
    var i = el("input"); i.type = "file"; i.accept = accept; i.multiple = plusieurs; i.hidden = true; i.id = id;
    i.addEventListener("change", function () { var fs = Array.prototype.slice.call(i.files); i.value = ""; if (fs.length) f(fs); });
    return i;
  }

  /* ---------- fichiers chiffrés ---------- */
  async function lire(chemin) {
    var r = await S.lireFichierSha(chemin);
    return r ? { objet: await K.dechiffrer(etat.session, chemin, r.texte), sha: r.sha } : { objet: null, sha: null };
  }
  // modifier(objet du dépôt ou null) → objet à écrire ; refait après relecture si un autre appareil a écrit entre-temps.
  async function ecrire(chemin, lu, modifier, texte) {
    for (var essai = 0; ; essai++) {
      var o = modifier(lu.objet ? copie(lu.objet) : null);
      try {
        var r = await S.ecrireFichier(chemin, await K.chiffrer(etat.session, chemin, o), { sha: lu.sha, message: "Données des élèves : " + texte });
        return { objet: o, sha: r.sha };
      } catch (e) {
        if (e.code !== "conflit" || essai >= 2) throw e;
        lu = await lire(chemin);
      }
    }
  }

  /* ---------- démarrage ---------- */
  function arret(texte, lien, href) {
    var c = carte("Interros"); c.appendChild(el("p", "", texte));
    if (lien) { var a = el("a", "btn cu", lien); a.href = href; c.appendChild(a); }
  }
  // Hors temps scolaire (corrections du soir), la clé n'est pas gardée : on déverrouille ici, comme sur la page Élèves.
  function ouverture(coffre) {
    window.TypwebOuverture.coffre({ zone: carte("Déverrouiller les données"), coffre: coffre, prefixe: "in",
      ouvert: async function (s) { etat.session = s; await demarrer(); } });
  }
  async function demarrer() {
    vider($("page"));
    if (!S || !S.lireFichierSha || S.statut().etat === "inactif") return arret("La synchronisation n'est pas configurée sur cet appareil.", "Ouvrir les réglages", "index.html#reglages");
    if (S.infos().verrouille) return window.TypwebOuverture.jeton({ zone: carte("Jeton de synchronisation"), sync: S, prefixe: "in", ouvert: demarrer });
    try {
      var rc = await S.lireFichierSha(K.CHEMIN);
      if (!rc) return arret("La clé des données n'existe pas encore : crée-la sur la page Élèves, puis importe tes classes.", "Ouvrir la page Élèves", "eleves.html");
      if (!etat.session) etat.session = await K.reprendre(K.lire(rc.texte).id);
      if (!etat.session) return ouverture(K.lire(rc.texte));
      $("etat-coffre").textContent = "Ouvert";
      var l = await lire(E.CHEMIN);
      if (!l.objet) return arret("Aucune classe importée.", "Ouvrir la page Élèves", "eleves.html");
      etat.classes = E.valider(l.objet);
      etat.index = await lire(INDEX);
    } catch (e) { return arret("Lecture impossible : " + e.message); }
    accueil();
    var h = location.hash.slice(1).split("/").map(decodeURIComponent), i = liste().filter(function (x) { return x.id === h[0]; })[0];    // #interro/classe/élève (page élève)
    if (i && etat.classes.classes[h[1]]) await ouvrir(i, h[1], $("page").querySelector(".in-msg"), h[2]);
  }

  /* ---------- liste des interros ---------- */
  function liste() { return ((etat.index.objet || {}).interros || []).slice().sort(function (a, b) { return a.jour < b.jour ? 1 : -1; }); }
  function accueil(texte) {
    etat.scan = null; etat.interro = null; etat.eleve = null;
    vider($("page"));
    var c = carte("Interros"), m = message(), is = liste();
    if (!is.length) c.appendChild(el("p", "", "Aucune interro enregistrée."));
    else {
      var t = el("table", "in-tab"), h = el("tr"); ["Interro", "Date", "Cours", "Classe"].forEach(function (x) { h.appendChild(el("th", "", x)); }); t.appendChild(h);
      is.forEach(function (i) {
        var tr = el("tr"), td = el("td"); td.appendChild(el("strong", "", i.titre)); tr.appendChild(td);
        tr.appendChild(el("td", "", i.date)); tr.appendChild(el("td", "", i.uaa));
        var tb = el("td", "in-choix");
        classesDe(i).forEach(function (k) { var b = bouton(k, "btn t", function () { ouvrir(i, k, m); }); b.dataset.ouvrir = i.slug + "|" + k; tb.appendChild(b); });
        tr.appendChild(tb); t.appendChild(tr);
      });
      c.appendChild(t);
    }
    c.appendChild(el("h3", "", "Ajouter une interro"));
    c.appendChild(el("p", "doux", "Le fichier « ….paquet.json » produit avec les feuilles de report (commun/feuilles-report/generer.py) : structure, position des cases, énoncés A et B."));
    var f = fichier(".json,application/json", false, "fichier-paquet", function (fs) { ajouter(fs[0], m); });
    c.appendChild(f); c.appendChild(bouton("Choisir le paquet…", "btn cu", function () { f.click(); }, "choisir-paquet")); c.appendChild(m);
    if (texte) msg(m, texte, "ok");
  }
  function classesDe(i) {
    var toutes = Object.keys(etat.classes.classes).sort(), c = i.classes.filter(function (x) { return toutes.indexOf(x) >= 0; });
    return c.length ? c : toutes;
  }
  async function ajouter(f, m) {
    try {
      msg(m, "Chiffrement et envoi…");
      var p = R.lirePaquet(await f.text()), mo = p.modele, deja = liste().filter(function (i) { return i.slug === mo.slug; })[0];
      var id = deja ? deja.id : ident("i"), ch = "eleves/interros/" + id + ".json", che = "eleves/interros/" + id + "-enonces.json";
      var fiche = { id: id, slug: mo.slug, titre: mo.titre, date: mo.date, jour: mo.jour, uaa: mo.uaa, classes: mo.classes, total: mo.total };
      function lignes(x) { return x.lignes.map(function (l) { return [l.id, l.max]; }); }
      await ecrire(ch, await lire(ch), function (o) {
        if (o && Object.keys(o.resultats).some(function (k) { return Object.keys(o.resultats[k]).length; }) && JSON.stringify(lignes(o.modele)) !== JSON.stringify(lignes(mo)))
          throw new Error("Cette interro a déjà des résultats et ses questions ont changé : le paquet n'est pas remplacé.");
        return { format: "typweb.interro.v1", id: id, modele: mo, resultats: o ? o.resultats : {} };
      }, "interro");
      await ecrire(che, await lire(che), function () { return p.enonces; }, "énoncés");
      etat.index = await ecrire(INDEX, etat.index, function (o) {
        o = o || { format: "typweb.interros.v1", interros: [] };
        o.interros = o.interros.filter(function (i) { return i.id !== id; }).concat([fiche]);
        return o;
      }, "interros");
      accueil("« " + mo.titre + " » " + (deja ? "mise à jour." : "ajoutée."));
    } catch (e) { msg(m, e.message, "err"); }
  }
  async function ouvrir(i, classe, m, id) {
    try {
      msg(m, "Lecture…");
      var l = await lire("eleves/interros/" + i.id + ".json");
      if (!l.objet) throw new Error("Interro introuvable dans le dépôt.");
      etat.interro = l; etat.classe = classe; vues.oublierEnonces();
      if (id && eleve(id)) vueEleve(id); else vueClasse();
    } catch (e) { msg(m, e.message, "err"); }
  }
  function modele() { return etat.interro.objet.modele; }

  /* ---------- résultats d'une classe ---------- */
  function vueClasse(texte) {
    vider($("page")); etat.eleve = null; etat.scan = null;
    var mo = modele(), c = carte(mo.titre + " · " + etat.classe), m = message(), res = resultats(), es = eleves();
    c.appendChild(bouton("← Toutes les interros", "btn discret", function () { accueil(); }));
    var faits = es.filter(function (e) { return res[e.id]; });
    c.appendChild(el("p", "doux", mo.date + " · " + faits.length + " résultat(s) sur " + es.length + " élèves"));
    var l = el("div", "in-ligne"), f = fichier(".pdf,application/pdf", true, "fichier-scan", function (fs) { importer(fs); });
    l.appendChild(f); l.appendChild(bouton("Importer le scan de la classe…", "btn cu", function () { f.click(); }, "importer-scan"));
    l.appendChild(el("span", "doux", "Un PDF : pour chaque élève, la feuille de report puis sa copie. Lu ici, rien n'est envoyé avant « Enregistrer »."));
    c.appendChild(l); c.appendChild(m); if (texte) msg(m, texte, "ok");

    var d = el("div", "in-defile"), t = el("table", "in-tab"), h = el("tr"), comps = R.competences(mo, {}); t.id = "resultats";
    h.appendChild(el("th", "", "Élève")); h.appendChild(el("th", "", "Version"));
    comps.forEach(function (x) { h.appendChild(el("th", "n", x.comp + " /" + R.fr(x.max))); });
    h.appendChild(el("th", "n", "Total /" + R.fr(mo.total))); h.appendChild(el("th", "", "Objectifs non acquis")); t.appendChild(h);
    es.concat(Object.keys(res).map(eleve).filter(function (e) { return e && e.parti; })).forEach(function (e) {
      var r = res[e.id], tr = el("tr", "clic"), td = el("td"), b = el("button", "in-nom", nom(e)); b.type = "button"; td.appendChild(b); tr.appendChild(td);
      tr.addEventListener("click", function () { vueEleve(e.id); });
      if (!r) { var v = el("td", "doux", "pas de résultat — saisir à la main"); v.colSpan = comps.length + 3; tr.appendChild(v); }
      else {
        tr.appendChild(el("td", "", r.valeurs.version || "?"));
        R.competences(mo, r.valeurs).forEach(function (x) { tr.appendChild(el("td", "n", R.fr(x.points))); });
        tr.appendChild(el("td", "n", R.fr(R.total(mo, r.valeurs).points)));
        tr.appendChild(el("td", "", R.objectifs(mo, r.valeurs).filter(function (o) { return o.acquis === false; }).map(function (o) { return o.objectif; }).join(", ") || "—"));
      }
      t.appendChild(tr);
    });
    d.appendChild(t); c.appendChild(d);
  }

  /* ---------- un élève : notes, objectifs, énoncé, copie ---------- */
  function vueEleve(id) {
    vider($("page")); etat.eleve = id;
    var mo = modele(), e = eleve(id), r = resultats()[id], es = eleves(), k = es.map(function (x) { return x.id; }).indexOf(id);
    var valeurs = copie(r ? r.valeurs : {}), c = carte(nom(e) + " · " + mo.titre), m = message();
    var nav = el("div", "in-ligne");
    function aller(f) { return function () { if (!modifie || confirm("Quitter sans enregistrer les corrections ?")) f(); }; }
    var modifie = false;
    nav.appendChild(bouton("← " + etat.classe, "btn discret", aller(function () { vueClasse(); }), "retour-classe"));
    if (k > 0) nav.appendChild(bouton("‹ " + nom(es[k - 1]), "btn discret", aller(function () { vueEleve(es[k - 1].id); })));
    if (k >= 0 && k < es.length - 1) nav.appendChild(bouton(nom(es[k + 1]) + " ›", "btn discret", aller(function () { vueEleve(es[k + 1].id); })));
    var pe = el("a", "btn discret", "Page de l'élève"); pe.id = "page-eleve"; pe.href = "eleve.html#" + [etat.classe, id].map(encodeURIComponent).join("/"); nav.appendChild(pe);
    c.appendChild(nav);
    var g = el("div", "in-detail"), gauche = el("div"), vue = el("div", "in-vue"), bilan = el("div"); bilan.id = "bilan"; vue.id = "vue"; g.appendChild(gauche); g.appendChild(vue); c.appendChild(g);
    vue.appendChild(el("p", "doux", "Touche une question : son énoncé" + (r && r.copie ? " ou la copie de l'élève" : "") + " s'affiche ici."));
    function majBilan() {
      vider(bilan);
      var t = R.total(mo, valeurs), p = el("p"); p.appendChild(el("strong", "", "Total : " + R.fr(t.points) + " / " + R.fr(t.max) + (t.complet ? "" : " (incomplet)"))); bilan.appendChild(p);
      bilan.appendChild(el("p", "doux", R.competences(mo, valeurs).map(function (x) { return x.comp + " " + R.fr(x.points) + "/" + R.fr(x.max); }).join(" · ")));
      var o = el("div", "in-obj"), ob = R.objectifs(mo, valeurs);
      ob.forEach(function (x) { o.appendChild(el("span", "in-etat" + (x.acquis === null ? " nul" : x.acquis ? "" : " non"), x.objectif + (x.acquis === null ? " non mesuré" : (x.acquis ? " acquis " : " non acquis ") + R.fr(x.points) + "/" + R.fr(x.max)))); });
      bilan.appendChild(o);
      if (mo.qcm !== "eleve") bilan.appendChild(el("p", "doux", "Objectifs calculés sur les questions écrites seulement : le nombre de QCM justes ne dit pas lesquels le sont."));
    }
    gauche.appendChild(bilan); majBilan();
    var t = el("table", "in-tab");
    mo.lignes.forEach(function (l) {
      var tr = el("tr"), a = el("td"), b = el("td", "n"), n = el("button", "in-nom", l.nom + (l.detail ? " " + l.detail : "")), s = el("select"); n.type = "button"; n.dataset.enonce = l.id;
      if (l.genre === "version") a.appendChild(el("span", "", l.nom)); else { n.addEventListener("click", function () { vues.voirEnonce(vue, etat.interro.objet, l, valeurs.version); }); a.appendChild(n); }
      var v = valeurs[l.id], opts = [["-1", "—"]].concat(l.cases.map(function (x, i) { return [String(i), x.t]; }));
      if (l.genre === "choix") opts.push(["vide", "sans réponse"]);
      options(s, opts, v === "" ? "vide" : String(l.cases.map(function (x) { return x.v; }).indexOf(v === undefined ? null : v)));
      s.dataset.ligne = l.id; s.setAttribute("aria-label", l.nom + " " + l.detail);
      s.addEventListener("change", function () { valeurs[l.id] = s.value === "vide" ? "" : s.value === "-1" ? null : l.cases[+s.value].v; modifie = true; enr.disabled = false; majBilan(); });
      b.appendChild(s); if (l.max && l.genre !== "choix") b.appendChild(document.createTextNode(" / " + R.fr(l.max)));
      tr.appendChild(a); tr.appendChild(b);
      var cc = el("td"); if (r && r.copie && l.genre !== "version") { var bc = bouton("copie", "btn discret", function () { vues.voirCopie(vue, etat.interro.objet, r, l); }); bc.dataset.copie = l.id; cc.appendChild(bc); } tr.appendChild(cc);
      t.appendChild(tr);
    });
    gauche.appendChild(t);
    var enr = bouton(r ? "Enregistrer les corrections" : "Enregistrer le résultat", "btn cu", async function () {
      var reste = R.manque(mo, valeurs);
      if (reste.length) return msg(m, "Il manque : " + reste.map(function (x) { return mo.lignes.filter(function (l) { return l.id === x; })[0].nom; }).join(", ") + ".", "err");
      enr.disabled = true; msg(m, "Chiffrement et envoi…");
      try {
        await enregistrer([[id, Object.assign({}, r || { source: "main" }, { t: new Date().toISOString(), valeurs: valeurs })]]);
        vueEleve(id); msg($("page").querySelector(".in-msg"), "Enregistré.", "ok");
      } catch (x) { msg(m, x.message, "err"); enr.disabled = false; }
    }, "enregistrer-eleve");
    enr.disabled = true;
    var pied = el("div", "in-ligne"); pied.appendChild(enr);
    if (r && r.copie) pied.appendChild(bouton("Voir la feuille de report", "btn t", function () { vues.voirCopie(vue, etat.interro.objet, r, null); }, "voir-feuille"));
    gauche.appendChild(pied); gauche.appendChild(m);
  }
  async function enregistrer(paires) {
    var ch = "eleves/interros/" + etat.interro.objet.id + ".json", classe = etat.classe;
    paires.forEach(function (p) { p[1].points = R.total(modele(), p[1].valeurs).points; });
    etat.interro = await ecrire(ch, etat.interro, function (o) {
      var r = o.resultats[classe] = o.resultats[classe] || {};
      paires.forEach(function (p) { r[p[0]] = p[1]; });
      return o;
    }, "résultats");
  }

  /* ---------- importer le scan ---------- */
  function tourner(cv, sens) {
    if (!sens) return cv;
    var r = el("canvas"), d = sens % 180 !== 0; r.width = d ? cv.height : cv.width; r.height = d ? cv.width : cv.height;
    var x = r.getContext("2d", { willReadFrequently: true, alpha: false }); x.translate(r.width / 2, r.height / 2); x.rotate(-sens * Math.PI / 180); x.drawImage(cv, -cv.width / 2, -cv.height / 2);
    return r;
  }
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
  async function importer(fs) {
    vider($("page"));
    var c = carte("Lecture du scan"), m = message(); c.appendChild(m);
    var pages = [], sens = 0, mo = modele(), stop = false;
    c.appendChild(bouton("Annuler", "btn", function () { stop = true; }));
    try {
      for (var a = 0; a < fs.length; a++) {
        var doc = await ouvrirPdf(new Uint8Array(await fs[a].arrayBuffer()));
        for (var i = 1; i <= doc.numPages; i++) {
          msg(m, fs[a].name + " : page " + i + " sur " + doc.numPages + "…");
          var cv = await rendrePage(doc, i, DPI, 3200), g = gris(cv), p = R.analyser(g, cv.width, cv.height, mo, detecteur);
          p.n = pages.length + 1;
          if (p.genre === "feuille") {
            sens = p.sens; cv = tourner(cv, sens);
            if (sens) { var q = R.analyser(gris(cv), cv.width, cv.height, mo, detecteur); if (q.genre === "feuille") { q.n = p.n; p = q; } else { p.lignes = {}; p.versPixels = null; } }
            p.image = image(cv, Math.min(cv.width, cv.height)); p.l = cv.width;
          } else p.image = blanche(g, cv.width, cv.height) ? null : image(tourner(cv, sens), LARGEUR_COPIE);
          pages.push(p); cv.width = 0;
          if (stop) { doc.destroy(); return vueClasse(); }
        }
        doc.destroy();
      }
    } catch (e) {
      msg(m, e && e.name === "PasswordException" ? "Ce PDF est protégé par un mot de passe." : "Lecture du PDF impossible : " + e.message, "err");
      c.appendChild(bouton("Retour", "btn cu", function () { vueClasse(); })); return;
    }
    preparer(pages);
  }

  function preparer(pages) {
    var mo = modele(), r = R.grouper(pages, mo, etat.classe, eleves());
    if (!r.groupes.length) {
      vider($("page")); var c = carte("Lecture du scan"), p = el("p", "in-msg err", "Aucune feuille de report reconnue dans ces " + pages.length + " page(s)."); c.appendChild(p);
      c.appendChild(bouton("Retour", "btn cu", function () { vueClasse(); })); return;
    }
    r.groupes.forEach(function (g) {
      g.valeurs = {}; g.aVoir = []; g.confirme = false; g.garder = true;
      mo.lignes.forEach(function (l) {
        var x = g.feuille.lignes[l.id] || { valeur: null, doutes: ["ligne non lue"] };
        g.valeurs[l.id] = x.doutes.length ? null : x.valeur;
        if (x.doutes.length) g.aVoir.push({ genre: "ligne", ligne: l, lu: x.valeur, texte: x.doutes.join(", ") });
      });
    });
    etat.scan = { pages: pages, groupes: r.groupes, avant: r.avant, attendu: r.attendu, avis: r.avis, avantVu: !r.avant.length };
    recontroler(); vueScan();
  }
  // Doutes sur l'élève et sur les pages, recalculés quand on change l'élève d'une feuille.
  function recontroler() {
    var gs = etat.scan.groupes;
    gs.forEach(function (g) {
      g.double = !!g.eleve && g.garder && gs.filter(function (x) { return x.garder && x.eleve && x.eleve.id === g.eleve.id; }).length > 1;
      g.doutes = g.doutes.filter(function (d) { return d !== "deux feuilles pour cet élève"; });
    });
  }
  function points(g) { return (g.eleve ? 0 : 1) + (g.double ? 1 : 0) + (g.eleve && g.doutes.length && !g.vu ? 1 : 0) + g.aVoir.length; }

  function vueScan(texte, genre) {
    vider($("page"));
    var s = etat.scan, mo = modele(), c = carte(mo.titre + " · " + etat.classe + " : contrôle du scan"), m = message(), gs = s.groupes.filter(function (g) { return g.garder; });
    c.appendChild(el("p", "doux", s.pages.length + " page(s), " + s.groupes.length + " feuille(s) de report, " + s.attendu + " page(s) par copie."));
    if (s.avis) { var av = el("p", "in-msg err", s.avis); av.id = "avis"; c.appendChild(av); }
    var g = gs.filter(points)[0], reste = gs.reduce(function (n, x) { return n + points(x); }, s.avantVu ? 0 : 1);
    if (reste) { c.appendChild(el("h3", "", reste + " point(s) à vérifier")); c.appendChild(s.avantVu ? douteux(g) : pagesAvant()); }
    else c.appendChild(el("p", "in-msg ok", "Plus rien à vérifier : contrôle les totaux, puis enregistre."));

    var d = el("div", "in-defile"), t = el("table", "in-tab"), h = el("tr"); t.id = "controle";
    ["Élève", "Version", "Pages", "Écrit à la main", "Total lu", "État", "Confirmé"].forEach(function (x) { h.appendChild(el("th", "", x)); }); t.appendChild(h);
    s.groupes.forEach(function (x, i) {
      var tr = el("tr"), n = points(x), td = el("td"); td.appendChild(el("strong", "", x.eleve ? nom(x.eleve) : "Feuille n° " + (i + 1) + " (élève inconnu)")); tr.appendChild(td);
      tr.appendChild(el("td", "", x.valeurs.version || "?")); tr.appendChild(el("td", "", String(x.copie.length)));
      var ti = el("td"); extrait(x.feuille, { x: 136, y: 24, l: 60, h: 12 }).then(function (cv) { if (cv) ti.appendChild(cv); }); tr.appendChild(ti);
      var to = R.total(mo, x.valeurs); tr.appendChild(el("td", "n", R.fr(to.points) + " / " + R.fr(to.max)));
      var et = el("td"); et.appendChild(el("span", "in-etat" + (!x.garder ? " nul" : n ? " non" : ""), !x.garder ? "écartée" : n ? n + " à vérifier" : resultats()[(x.eleve || {}).id] ? "remplace un résultat" : "prête")); tr.appendChild(et);
      var tc = el("td"), cb = el("input"); cb.type = "checkbox"; cb.checked = x.confirme; cb.disabled = !!n || !x.garder; cb.className = "confirme"; cb.setAttribute("aria-label", "Total confirmé");
      cb.addEventListener("change", function () { x.confirme = cb.checked; majBouton(); }); tc.appendChild(cb); tr.appendChild(tc); t.appendChild(tr);
    });
    d.appendChild(t); c.appendChild(d);
    var pris = {}; gs.forEach(function (x) { if (x.eleve) pris[x.eleve.id] = 1; });
    var manq = eleves().filter(function (e) { return !pris[e.id]; }), avec = manq.filter(function (e) { return resultats()[e.id]; });
    if (manq.length) { var pm = el("p", "", "Sans feuille dans ce scan : " + manq.map(nom).join(", ") + (avec.length ? " (dont " + avec.length + " avec un résultat déjà enregistré, inchangé)" : "") + ". Absents, ou à saisir à la main après l'enregistrement."); pm.id = "manquants"; c.appendChild(pm); }
    var l = el("div", "in-ligne");
    l.appendChild(bouton("Tout confirmer", "btn t", function () { gs.forEach(function (x) { if (!points(x)) x.confirme = true; }); vueScan(); }, "tout-confirmer"));
    var b = bouton("Enregistrer (chiffré)", "btn cu", function () { enregistrerScan(b, m); }, "enregistrer-scan"); l.appendChild(b);
    l.appendChild(bouton("Abandonner ce scan", "btn discret", function () { if (confirm("Abandonner ce scan ? Rien n'est enregistré.")) vueClasse(); }));
    c.appendChild(l); c.appendChild(m); if (texte) msg(m, texte, genre);
    function majBouton() { b.disabled = !!reste || !gs.length || !gs.every(function (x) { return x.confirme; }); }
    majBouton();
  }
  function pagesAvant() {
    var s = etat.scan, z = el("div", "in-doute"); z.id = "doute";
    z.appendChild(el("p", "", s.avant.length + " page(s) avant la première feuille de report (" + s.avant.map(function (p) { return p.raison ? p.n + " : " + p.raison : p.n; }).join(", ") + ") : elles ne seront rattachées à personne. " +
      "Si c'est la copie d'un élève, sa feuille n'a pas été reconnue : rescanne-la."));
    z.appendChild(bouton("Ignorer ces pages", "btn", function () { s.avantVu = true; vueScan(); }, "ignorer-avant"));
    return z;
  }

  function douteux(g) {
    var z = el("div", "in-doute"), mo = modele(); z.id = "doute";
    z.appendChild(el("strong", "", g.eleve ? nom(g.eleve) : "Feuille n° " + (etat.scan.groupes.indexOf(g) + 1)));
    function suite() { recontroler(); vueScan(); }
    if (g.autre) {                                          // les cases d'une autre feuille ne sont pas aux mêmes places : jamais réattribuée
      z.appendChild(el("p", "", g.doutes.join(" ; ") + " (page " + g.feuille.n + " du scan) : elle ne peut pas être enregistrée ici.")); ecarter(); return z;
    }
    function ecarter() { z.appendChild(bouton("Écarter cette feuille", "btn discret", function () { g.garder = false; suite(); }, "ecarter")); }
    if (!g.eleve || g.double) {
      z.appendChild(el("p", "", g.eleve ? "Deux feuilles pour cet élève : corrige l'élève de celle-ci (page " + g.feuille.n + " du scan), ou écarte-la." : g.doutes.join(" ; ") + ". À qui est cette feuille (page " + g.feuille.n + " du scan) ?"));
      extrait(g.feuille, { x: 8, y: 8, l: 194, h: 34 }).then(function (cv) { if (cv) z.insertBefore(cv, z.children[2] || null); });
      var sel = options(el("select"), [["", "Choisir l'élève…"]].concat(eleves().map(function (e) { return [e.id, nom(e)]; })), ""); sel.id = "choisir-eleve"; sel.setAttribute("aria-label", "Élève");
      sel.addEventListener("change", function () { if (sel.value) { g.eleve = eleve(sel.value); g.vu = false; g.confirme = false; g.doutes = g.doutes.filter(function (d) { return /page/.test(d); }); suite(); } });
      z.appendChild(sel); ecarter(); return z;
    }
    if (g.doutes.length && !g.vu) {
      z.appendChild(el("p", "", g.doutes.join(" ; ") + "."));
      z.appendChild(bouton("Vu, garder", "btn", function () { g.vu = true; suite(); }, "vu")); ecarter(); return z;
    }
    var d = g.aVoir[0], l = d.ligne, n = l.cases.length, y0 = l.cases[0].y, y1 = l.cases[n - 1].y;
    z.appendChild(el("p", "", l.nom + " " + (l.detail || "") + " : " + d.texte + (d.lu !== null ? " (lu : " + l.cases.filter(function (x) { return x.v === d.lu; })[0].t + ")" : "") + ". Quelle est la bonne valeur ?"));
    extrait(g.feuille, { x: l.x - 2, y: y0 - 5, l: Math.min(196, l.cases[Math.min(n, 12) - 1].x + 12) - l.x + 2, h: y1 - y0 + mo.case + 8 }).then(function (cv) { if (cv) z.insertBefore(cv, ch); });
    var ch = el("div", "in-choix");
    function choisir(v) { return function () { g.valeurs[l.id] = v; g.aVoir.shift(); suite(); }; }
    l.cases.forEach(function (x) { var b = bouton(x.t, "btn" + (x.v === d.lu ? " cu" : ""), choisir(x.v)); b.dataset.valeur = x.t; ch.appendChild(b); });
    if (l.genre === "choix") ch.appendChild(bouton("sans réponse", "btn", choisir("")));
    z.appendChild(ch); return z;
  }
  // Morceau de la feuille scannée, en mm du modèle → canvas (null si la feuille n'est pas repérée)
  async function extrait(f, r) {
    if (!f.versPixels) return null;
    if (!f.img) { f.img = new Image(); f.img.src = f.image; }
    await f.img.decode();
    var ps = [f.versPixels(r.x, r.y), f.versPixels(r.x + r.l, r.y), f.versPixels(r.x, r.y + r.h), f.versPixels(r.x + r.l, r.y + r.h)], k = f.img.naturalWidth / f.l;
    var x0 = Math.min.apply(0, ps.map(function (p) { return p.x; })) * k, x1 = Math.max.apply(0, ps.map(function (p) { return p.x; })) * k, y0 = Math.min.apply(0, ps.map(function (p) { return p.y; })) * k, y1 = Math.max.apply(0, ps.map(function (p) { return p.y; })) * k;
    var cv = el("canvas"); cv.width = Math.round(x1 - x0); cv.height = Math.round(y1 - y0); cv.getContext("2d").drawImage(f.img, -x0, -y0);
    return cv;
  }

  async function enregistrerScan(b, m) {
    var gs = etat.scan.groupes.filter(function (g) { return g.garder; }), res = resultats(), i, g;
    b.disabled = true;
    Array.prototype.forEach.call($("page").querySelectorAll("button, select, input"), function (x) { x.disabled = true; });
    try {
      for (i = 0; i < gs.length; i++) {
        g = gs[i];
        if (R.manque(modele(), g.valeurs).length) throw new Error("Valeur manquante pour " + nom(g.eleve) + ".");
        if (g.ecrite) continue;                              // déjà partie lors d'un essai précédent
        msg(m, "Copie " + (i + 1) + " sur " + gs.length + " : chiffrement et envoi…");
        var deja = res[g.eleve.id] && res[g.eleve.id].copie, id = deja || ident("c"), ch = "eleves/copies/" + id + ".json";
        var lu = deja ? await S.lireFichierSha(ch) : null, pages = [g.feuille.image].concat(g.copie.map(function (p) { return p.image; }));
        await ecrire(ch, { objet: null, sha: lu ? lu.sha : null }, function () { return { format: "typweb.copie.v1", pages: pages }; }, "copie");
        g.ecrite = id; vues.oublierCopie(id);
      }
      msg(m, "Résultats…");
      var t = new Date().toISOString();
      await enregistrer(gs.map(function (g) { return [g.eleve.id, { t: t, source: "scan", valeurs: g.valeurs, copie: g.ecrite, pages: g.copie.length }]; }));
      vueClasse(gs.length + " résultat(s) enregistré(s), chiffré(s), dans le dépôt.");
    } catch (e) { vueScan("Enregistrement interrompu : " + e.message + " Réessaie : ce qui est déjà parti n'est pas renvoyé.", "err"); }
  }

  window.addEventListener("beforeunload", function (e) { if (etat.scan) { e.preventDefault(); e.returnValue = ""; } });
  window.Pilotage = window.Pilotage || {};
  window.Pilotage.interrosUI = { etat: etat, recharger: demarrer };
  demarrer();
})();
