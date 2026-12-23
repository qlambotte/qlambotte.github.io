/* tickets-ui.js — page « Tickets de sortie » (tickets.html), étape 4b du suivi des élèves : lire un scan en série, montrer ce qui
   n'est pas net, enregistrer chiffré, consulter et corriger. Logique pure et format des fichiers : js/ticket.js.
   Le code de chaque ticket dit la classe, l'élève, le cours, le chapitre et le jour : un même scan peut mêler classes et jours.
   Adresse : #<classe>/<jour>/<id élève> (page élève) ; jamais de nom. Rien ne part avant « Enregistrer ». Texte par textContent. */
(function () {
  "use strict";
  var K = window.TypwebCoffre, E = window.TypwebEleves, T = window.TypwebTicket, V = window.TypwebSuivi, IV = window.TypwebInterroVue, Pi = window.Pilotage, O = Pi.outils;
  var DPI = 200, ETATS_AE = [0, 1, 2, 3, 4, "non", ""], S = null;
  try { S = window.TypwebSync.creer({}); } catch (e) { S = null; }
  var etat = { session: null, classes: null, carte: null, index: {}, mois: {}, suivi: {}, images: {}, classe: null, scan: null };
  var detecteur = window.LecteurAruco.creer({});

  /* ---------- petits outils ---------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function bouton(txt, cls, f, id) { var b = el("button", cls || "btn", txt); b.type = "button"; if (id) b.id = id; b.addEventListener("click", f); return b; }
  function msg(z, t, genre) { z.textContent = t || ""; z.className = "in-msg" + (genre ? " " + genre : ""); }
  function message() { var m = el("div", "in-msg"); m.setAttribute("role", "status"); return m; }
  function carte(titre) { var c = el("section", "carte"); c.appendChild(el("h2", "", titre)); $("page").appendChild(c); return c; }
  function ident() { var o = crypto.getRandomValues(new Uint8Array(9)), a = "abcdefghijkmnopqrstuvwxyz23456789", s = "t"; o.forEach(function (x) { s += a.charAt(x % a.length); }); return s; }
  function copie(o) { return JSON.parse(JSON.stringify(o)); }
  function nom(e) { return e.nom + " " + e.prenom; }
  function options(sel, liste, val) { liste.forEach(function (x) { var o = el("option", "", x[1]); o.value = x[0]; sel.appendChild(o); }); sel.value = val; return sel; }
  function champ(type, id, val, libelle) { var i = el("input"); i.type = type; if (id) i.id = id; i.setAttribute("aria-label", libelle); if (type === "checkbox") i.checked = val; else i.value = val; return i; }
  function aujourdhui() { return O.jourDe(Date.now()); }
  function dateLongue(j) { return O.JOURS[O.jourSemaine(j)].slice(0, 3) + ". " + O.dateFr(j) + "/" + j.slice(0, 4); }
  function eleves(c) { return E.presents(etat.classes, c).slice().sort(function (a, b) { return nom(a).localeCompare(nom(b), "fr"); }); }
  function fiche(c, id) { return ((etat.classes.classes[c] || {}).eleves || []).filter(function (e) { return e.id === id; })[0]; }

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
        if (e.code !== "conflit" || essai >= 3) throw e;
        lu = await lire(chemin);
      }
    }
  }
  async function lireMois(mo) { var l = await lire(T.chemin(mo)); if (l.objet) T.valider(l.objet, mo); etat.mois[mo] = l; }
  async function lireSuivi(mo) {                              // absents du jour ; sans lui, la page marche quand même
    try { var l = await lire(V.chemin(mo)); etat.suivi[mo] = l.objet && V.valider(l.objet, mo); } catch (e) { etat.suivi[mo] = null; }
  }
  function objets() { return Object.keys(etat.mois).map(function (m) { return etat.mois[m].objet; }); }
  function ticketsDu(c, j) { return T.jour((etat.mois[T.mois(j)] || {}).objet, c, j); }
  async function enregistrer(ops) {                           // ops : [{ c, j, e, v }]
    var par = {}, t = Date.now();
    ops.forEach(function (o) { var m = T.mois(o.j); (par[m] = par[m] || []).push(o); });
    for (var m of Object.keys(par)) {
      etat.mois[m] = await ecrire(T.chemin(m), etat.mois[m] || await lire(T.chemin(m)), function (o) {
        o = o || T.vide(m);
        par[m].forEach(function (x) { var a = ((o.classes[x.c] || {})[x.j] || {})[x.e]; T.appliquer(o, { c: x.c, j: x.j, e: x.e, v: x.v, t: Math.max(t, a ? a.t + 1 : 0) }); });
        return o;
      }, "tickets");
    }
  }

  /* ---------- cours ---------- */
  async function lireIndex(uaa) {
    if (etat.index[uaa] !== undefined) return;
    etat.index[uaa] = null;
    var c = etat.carte && etat.carte.carte.cours[uaa];
    if (c) try { etat.index[uaa] = (await Pi.donnees.chargerJson(new URL(c.chemin + "index.json", etat.carte.base).href)).json; } catch (e) { /* numéros seuls */ }
  }
  function titreCours(v) { var c = etat.carte && etat.carte.carte.cours[v.uaa]; return (c ? c.titre : v.uaa || "Cours inconnu") + ", ch. " + v.ch; }
  function sectionsDe(uaa, ch) {                              // du chapitre tel qu'il est aujourd'hui
    var i = etat.index[uaa], c = i && i.elements.filter(function (e) { return e.type === "chapitre" && e.num === String(ch); })[0];
    return c ? i.elements.filter(function (e) { return e.type === "section" && e.parent === c.id; }).map(function (e) { return { id: e.id, num: e.num, t: e.titre }; }) : [];
  }

  /* ---------- démarrage ---------- */
  function arret(texte, lien, href) {
    vider($("page")); var c = carte("Tickets de sortie"); c.appendChild(el("p", "", texte));
    if (lien) { var a = el("a", "btn cu", lien); a.href = href; c.appendChild(a); }
  }
  async function demarrer() {
    vider($("page"));
    if (!S || !S.lireFichierSha || S.statut().etat === "inactif") return arret("La synchronisation n'est pas configurée sur cet appareil.", "Ouvrir les réglages", "index.html#reglages");
    if (S.infos().verrouille) return window.TypwebOuverture.jeton({ zone: carte("Jeton de synchronisation"), sync: S, prefixe: "in", ouvert: demarrer });
    try {
      var rc = await S.lireFichierSha(K.CHEMIN);
      if (!rc) return arret("La clé des données n'existe pas encore : crée-la sur la page Élèves, puis importe tes classes.", "Ouvrir la page Élèves", "eleves.html");
      if (!etat.session) etat.session = await K.reprendre(K.lire(rc.texte).id);
      if (!etat.session) return window.TypwebOuverture.coffre({ zone: carte("Déverrouiller les données"), coffre: K.lire(rc.texte), prefixe: "in",
        ouvert: async function (s) { etat.session = s; await demarrer(); } });
      $("etat-coffre").textContent = "Ouvert";
      var l = await lire(E.CHEMIN);
      if (!l.objet || !Object.keys(l.objet.classes).length) return arret("Aucune classe importée.", "Ouvrir la page Élèves", "eleves.html");
      etat.classes = E.valider(l.objet); etat.carte = await Pi.config.chargerCarte();
      var a = aujourdhui(), an = +a.slice(0, 4) - (a.slice(5, 7) >= "08" ? 0 : 1), ms = [];
      for (var i = 0; i < 12; i++) { var m = i < 5 ? an + "-" + O.p2(8 + i) : (an + 1) + "-" + O.p2(i - 4); if (m <= T.mois(a)) ms.push(m); }
      await Promise.all(ms.map(lireMois));
    } catch (e) { return arret("Lecture impossible : " + e.message); }
    var h = location.hash.slice(1).split("/").map(function (x) { try { return decodeURIComponent(x); } catch (e) { return ""; } });     // #classe/jour/élève
    if (fiche(h[0], h[2]) && O.dateValide(h[1]) && ticketsDu(h[0], h[1])[h[2]]) return vueTicket(h[0], h[1], h[2]);
    accueil();
  }

  /* ---------- accueil : scanner, jours enregistrés ---------- */
  function accueil(texte) {
    etat.scan = null; vider($("page"));
    var c = carte("Scanner des tickets"), m = message(), f = el("input"); f.type = "file"; f.accept = ".pdf,application/pdf,image/*"; f.multiple = true; f.hidden = true; f.id = "fichier-tickets";
    f.addEventListener("change", function () { var fs = Array.prototype.slice.call(f.files); f.value = ""; if (fs.length) importer(fs); });
    c.appendChild(el("p", "", "Un PDF (ou des photos) avec tous les tickets : découpés, à plusieurs par page, dans tous les sens. Chaque ticket retrouve seul sa classe, son élève et son cours."));
    c.appendChild(f); c.appendChild(bouton("Choisir le scan…", "btn cu", function () { f.click(); }, "choisir-scan"));
    c.appendChild(el("p", "doux", "Lu sur cet appareil ; rien n'est envoyé avant « Enregistrer ». Tickets à imprimer : commun/feuilles-report/tickets.py.")); c.appendChild(m);
    if (texte) msg(m, texte, "ok");
    var cs = Object.keys(etat.classes.classes).sort(), avec = cs.filter(function (x) { return T.jours(objets(), x).length; });
    if (cs.indexOf(etat.classe) < 0) etat.classe = avec[0] || cs[0];
    var d = carte("Tickets enregistrés"), s = options(el("select"), cs.map(function (x) { return [x, x]; }), etat.classe), js = T.jours(objets(), etat.classe);
    s.id = "classe"; s.setAttribute("aria-label", "Classe"); s.addEventListener("change", function () { etat.classe = s.value; accueil(); }); d.appendChild(s);
    if (!js.length) { d.appendChild(el("p", "doux", "Aucun ticket pour cette classe.")); return; }
    var t = tableau(["Jour", "Cours", "Tickets"]); t.id = "jours";
    js.forEach(function (x) {
      var tr = el("tr", "clic"), td = el("td"), ids = Object.keys(x.tickets), cours = {};
      ids.forEach(function (i) { cours[titreCours(x.tickets[i])] = 1; });
      td.appendChild(bouton(dateLongue(x.jour), "in-nom", function () {})); tr.appendChild(td);
      tr.appendChild(el("td", "", Object.keys(cours).join(" · "))); tr.appendChild(el("td", "", ids.length + " sur " + eleves(etat.classe).length));
      tr.addEventListener("click", function () { vueJour(etat.classe, x.jour); }); t.appendChild(tr);
    });
    d.appendChild(defile(t));
  }
  function tableau(titres) { var t = el("table", "in-tab"), h = el("tr"); titres.forEach(function (x) { h.appendChild(el("th", "", x)); }); t.appendChild(h); return t; }
  function defile(t) { var d = el("div", "in-defile"); d.appendChild(t); return d; }

  /* ---------- un jour d'une classe, un ticket ---------- */
  function vueJour(c, j, texte) {
    vider($("page")); etat.classe = c;
    var z = carte(c + " · " + dateLongue(j)), m = message(), l = ticketsDu(c, j), t = tableau(["Élève", "Arrivé(e) à", "Fini", "Autoéval.", "Je bloque sur", "Signé"]); t.id = "du-jour";
    z.appendChild(bouton("← Tous les tickets", "btn discret", function () { accueil(); }, "retour")); z.appendChild(m); if (texte) msg(m, texte, "ok");
    eleves(c).concat(Object.keys(l).map(function (i) { return fiche(c, i); }).filter(function (e) { return e && e.parti; })).forEach(function (e) {
      var v = l[e.id], tr = el("tr", "clic"), td = el("td"); td.appendChild(bouton(nom(e), "in-nom", function () {})); tr.appendChild(td);
      (v ? [T.texteSection(v.s), T.texteFini(v.fini), T.texteAe(v.ae), v.bt || (v.b ? "écrit (voir le ticket)" : "—"), v.sig ? "oui" : "non"] : ["pas de ticket — saisir à la main", "", "", "", ""]).forEach(function (x) { tr.appendChild(el("td", v ? "" : "doux", x)); });
      tr.addEventListener("click", function () { vueTicket(c, j, e.id); }); t.appendChild(tr);
    });
    z.appendChild(defile(t));
  }
  async function vueTicket(c, j, id) {
    vider($("page")); etat.classe = c;
    var e = fiche(c, id), l = ticketsDu(c, j), a = l[id], modele = a || l[Object.keys(l)[0]], z = carte(nom(e) + " · " + dateLongue(j)), m = message();
    if (!modele) return accueil();
    var v = a ? copie(a) : { uaa: modele.uaa, ch: modele.ch, s: null, fini: [], ae: "", b: "", bt: "", sig: false, src: "main" };
    var nav = el("div", "in-ligne"), pe = el("a", "btn discret", "Page de l'élève"); pe.id = "page-eleve"; pe.href = "eleve.html#" + [c, id].map(encodeURIComponent).join("/");
    nav.appendChild(bouton("← " + c + ", " + dateLongue(j), "btn discret", function () { vueJour(c, j); }, "retour")); nav.appendChild(pe); z.appendChild(nav);
    z.appendChild(el("p", "doux", titreCours(v) + (a ? a.src === "main" ? " · saisi à la main" : " · scanné" : " · pas de ticket")));
    var g = el("div", "in-detail"), f = el("div", "tk-form"), vue = el("div", "in-vue"); vue.id = "vue"; g.appendChild(f); g.appendChild(vue); z.appendChild(g);
    await lireIndex(v.uaa);
    var ss = sectionsDe(v.uaa, v.ch);
    if (!ss.length) for (var i = 1; i <= 10; i++) ss.push({ id: null, num: v.ch + "." + i, t: "" });      // cours pas en ligne : numéros seuls
    if (v.s && !ss.some(function (s) { return s.num === v.s.num && s.id === v.s.id; })) ss.unshift(v.s);
    var s = options(el("select"), [["", "pas de réponse"]].concat(ss.map(function (x, i) { return [String(i), T.texteSection(x)]; })), "");
    s.id = "f-section"; if (v.s) s.value = String(ss.map(function (x) { return x.num + x.id; }).indexOf(v.s.num + v.s.id));
    s.addEventListener("change", function () { v.s = s.value === "" ? null : ss[+s.value]; });
    function bloc(titre, n) { var b = el("div", "haut"); b.appendChild(el("strong", "", titre)); [].concat(n).forEach(function (x) { b.appendChild(x); }); f.appendChild(b); }
    s.setAttribute("aria-label", "Arrivé(e) à"); bloc("Arrivé(e) à", s);
    bloc("A fini", Object.keys(T.FINI).map(function (k) {
      var x = el("label"), i = champ("checkbox", "f-" + k, v.fini.indexOf(k) >= 0, T.FINI[k]); i.addEventListener("change", function () { v.fini = v.fini.filter(function (y) { return y !== k; }).concat(i.checked ? [k] : []); });
      x.appendChild(i); x.appendChild(document.createTextNode(T.FINI[k])); return x;
    }));
    var ae = options(el("select"), ETATS_AE.map(function (x) { return [String(x), x === "" ? "pas de réponse" : T.texteAe(x)]; }), String(v.ae)); ae.id = "f-ae"; ae.setAttribute("aria-label", "Autoévaluation");
    ae.addEventListener("change", function () { v.ae = /^\d$/.test(ae.value) ? +ae.value : ae.value; }); bloc("Autoévaluation", ae);
    var bt = champ("text", "f-bloque", v.bt, "Je bloque sur"); bt.maxLength = 200; bt.addEventListener("input", function () { v.bt = bt.value.trim(); }); bloc("Bloque sur (recopié)", bt);
    var sg = el("label"), si = champ("checkbox", "f-signature", v.sig, "Signé"); si.addEventListener("change", function () { v.sig = si.checked; }); sg.appendChild(si); sg.appendChild(document.createTextNode("signé")); f.appendChild(sg);
    async function envoyer(val, dit) {
      b.disabled = true; msg(m, "Chiffrement et envoi…");
      try { await enregistrer([{ c: c, j: j, e: id, v: val }]); if (Object.keys(ticketsDu(c, j)).length) vueJour(c, j, dit); else accueil(dit); }
      catch (x) { b.disabled = false; msg(m, "Pas enregistré : " + x.message, "err"); }
    }
    var p = el("div", "in-ligne"), b = bouton(a ? "Enregistrer les corrections" : "Enregistrer", "btn cu", function () { envoyer(v, "Enregistré."); }, "enregistrer-ticket"); p.appendChild(b);
    if (a) p.appendChild(bouton("Supprimer ce ticket", "btn discret", function () { if (confirm("Supprimer ce ticket ?")) envoyer(null, "Ticket supprimé."); }, "supprimer-ticket"));
    f.appendChild(p); f.appendChild(m);
    if (!v.img) return vue.appendChild(el("p", "doux", "Pas d'image : ticket saisi à la main."));
    var mi = message(); vue.appendChild(mi); msg(mi, "Ticket…");
    try {
      if (!etat.images[v.img]) etat.images[v.img] = (await lire(T.cheminImages(v.img))).objet;
      var src = etat.images[v.img] && etat.images[v.img].images[id]; if (!src) throw new Error("Image introuvable dans le dépôt.");
      vider(vue); var im = el("img"); im.alt = "Ticket scanné"; im.src = src; vue.appendChild(im);
    } catch (x) { msg(mi, x.message, "err"); }
  }

  /* ---------- lire le scan ---------- */
  function toile(r, z) {                                      // ticket redressé (ou un morceau, en mm) → canvas
    var k = T.PPMM, x0 = z ? Math.round(z.x * k) : 0, y0 = z ? Math.round(z.y * k) : 0, l = z ? Math.round(z.l * k) : r.l, h = z ? Math.round(z.h * k) : r.h;
    var cv = el("canvas"); cv.width = l; cv.height = h; var x = cv.getContext("2d", { alpha: false, willReadFrequently: true }), d = x.createImageData(l, h);
    for (var j = 0; j < h; j++) for (var i = 0; i < l; i++) { var o = 4 * (j * l + i); d.data[o] = d.data[o + 1] = d.data[o + 2] = r.gris[(y0 + j) * r.l + x0 + i]; d.data[o + 3] = 255; }
    x.putImageData(d, 0, 0); return cv;
  }
  async function pages(f, chaque) {                           // chaque(canvas, n, total) → false pour arrêter
    if (/^image\//.test(f.type)) {
      var b = await createImageBitmap(f), k = Math.min(1, 3200 / Math.max(b.width, b.height)), cv = el("canvas"); cv.width = Math.round(b.width * k); cv.height = Math.round(b.height * k);
      cv.getContext("2d", { alpha: false, willReadFrequently: true }).drawImage(b, 0, 0, cv.width, cv.height); b.close(); await chaque(cv, 1, 1); return;
    }
    var doc = await IV.ouvrirPdf(new Uint8Array(await f.arrayBuffer()));
    for (var i = 1; i <= doc.numPages; i++) if (await chaque(await IV.rendrePage(doc, i, DPI, 3200), i, doc.numPages) === false) break;
    doc.destroy();
  }
  async function importer(fs) {
    vider($("page"));
    var c = carte("Lecture du scan"), m = message(), stop = false, tk = [], sans = [], n = 0, encours = ""; c.appendChild(m);
    c.appendChild(bouton("Annuler", "btn", function () { stop = true; }));
    try {
      for (var f of fs) {
        encours = f.name;
        await pages(f, async function (cv, i, total) {
          n++; msg(m, f.name + " : page " + i + " sur " + total + "…"); await new Promise(function (r) { setTimeout(r, 0); });
          var g = IV.gris(cv), l = T.lirePage(g, cv.width, cv.height, detecteur);
          if (!l.length && !IV.blanche(g, cv.width, cv.height)) sans.push({ n: n, image: IV.image(cv, 500) });
          l.forEach(function (t) { t.page = n; if (t.genre === "suspect") t.image = IV.image(cv, 700); tk.push(t); });
          cv.width = 0; return !stop;
        });
        if (stop) return accueil();
      }
      if (tk.some(function (t) { return t.genre === "ticket"; })) { msg(m, "Contrôle…"); await preparer(tk, sans); return vueScan(); }
      msg(m, "Aucun ticket de sortie reconnu dans ces " + n + " page(s).", "err");
    } catch (e) { msg(m, e && e.name === "PasswordException" ? "Ce PDF est protégé par un mot de passe." : "Lecture impossible (" + encours + ") : " + e.message, "err"); }
    vider(c.querySelector(".btn")).appendChild(document.createTextNode("Retour")); c.querySelector(".btn").onclick = function () { accueil(); };
  }
  async function preparer(tk, sans) {
    var ts = tk.filter(function (t) { return t.genre === "ticket"; }), ref = ts.filter(function (t) { return t.code; })[0], uaas = Object.keys((etat.carte && etat.carte.carte.cours) || {}), notes = {};
    for (var t of ts) {
      var i = T.identifier(t.code, etat.classes.classes);
      t.classe = i.classe; t.eleve = i.eleve; t.doute = i.doute; t.garder = true; t.illisible = !t.code;
      if (!t.code && ref) t.code = Object.assign({}, ref.code);              // lu comme les autres ; le prof voit l'en-tête et dit à qui il est
      if (!t.code) { t.v = null; t.aVoir = []; continue; }
      var u = T.coursDe(t.code, uaas); if (u) await lireIndex(u);
      var s = T.sections(t.code, u && etat.index[u]), r = T.interpreter(t, s.liste);
      if (!s.sure) notes[titreCours({ uaa: u, ch: t.code.ch })] = 1;
      t.liste = s.liste; t.v = r.v; t.v.uaa = u; t.aVoir = r.aVoir; t.jour = t.code.jour || ""; t.imprime = t.jour;
    }
    etat.scan = { tickets: ts, suspects: tk.filter(function (t) { return t.genre === "suspect"; }), sans: sans, notes: Object.keys(notes), images: {} };
    await chargerJours();
  }
  async function chargerJours() {                             // tickets déjà enregistrés et absents, pour les jours du scan
    var ms = {}; etat.scan.tickets.forEach(function (t) { if (t.jour) ms[T.mois(t.jour)] = 1; });
    await Promise.all(Object.keys(ms).map(async function (m) { if (!etat.mois[m]) await lireMois(m); if (etat.suivi[m] === undefined) await lireSuivi(m); }));
  }

  /* ---------- contrôle ---------- */
  function gardes() { return etat.scan.tickets.filter(function (t) { return t.garder; }); }
  function enDouble(t) { return !!t.eleve && t.garder && gardes().some(function (x) { return x !== t && x.eleve && x.eleve.id === t.eleve.id && x.jour === t.jour; }); }
  function points(t) { return !t.garder ? 0 : (t.eleve && t.v ? 0 : 1) + (enDouble(t) ? 1 : 0) + t.aVoir.length; }
  function dateFausse(j) { return !O.dateValide(j) || j > aujourdhui(); }
  function vueScan(texte, genre) {
    vider($("page"));
    var s = etat.scan, c = carte("Contrôle des tickets"), m = message(), gs = gardes(), g = gs.filter(points)[0], reste = gs.reduce(function (n, t) { return n + points(t); }, s.suspects.length + (s.sans.length ? 1 : 0));
    c.appendChild(el("p", "doux", s.tickets.length + " ticket(s) lu(s)."));
    s.notes.forEach(function (x) { c.appendChild(el("p", "in-msg", x + " : le chapitre a changé depuis l'impression, ou son cours n'est pas en ligne. Les numéros imprimés sont gardés, sans le titre des sections.")); });
    if (reste) { c.appendChild(el("h3", "", reste + " point(s) à vérifier")); c.appendChild(s.suspects.length ? suspect() : s.sans.length ? sansTicket() : douteux(g)); }
    else c.appendChild(el("p", "in-msg ok", "Plus rien à vérifier : relis le tableau, puis enregistre."));

    var js = {}, ld = el("div", "in-ligne"); ld.id = "dates"; gs.forEach(function (t) { js[t.imprime + "|" + (t.jour || "")] = (js[t.imprime + "|" + (t.jour || "")] || 0) + 1; });
    Object.keys(js).sort().forEach(function (k) {
      var imp = k.split("|")[0], j = k.split("|")[1], i = champ("date", "", j, "Jour des tickets"), l = el("label", "", js[k] + " ticket(s) " + (imp ? "imprimés pour le " + O.dateFr(imp) : "sans date imprimée") + ", rendus le "); i.max = aujourdhui();
      i.addEventListener("change", async function () {
        gs.forEach(function (t) { if (t.imprime === imp && t.jour === j) t.jour = O.dateValide(i.value) ? i.value : ""; });
        try { await chargerJours(); vueScan(); } catch (e) { vueScan("Lecture impossible : " + e.message, "err"); }
      });
      l.appendChild(i); if (dateFausse(j)) l.appendChild(el("span", "in-etat non", j ? "jour à venir" : "date à donner")); ld.appendChild(l);
    });
    c.appendChild(ld);

    var t = tableau(["Élève", "Arrivé(e) à", "Fini", "Autoéval.", "Je bloque sur (à recopier si utile)", "Signé", "État"]); t.id = "controle";
    s.tickets.forEach(function (x, i) {
      var tr = el("tr"), td = el("td"), n = points(x), doute = {}; x.aVoir.forEach(function (d) { doute[d.champ] = 1; });
      td.appendChild(el("strong", "", x.eleve ? nom(x.eleve) : "Ticket n° " + (i + 1))); td.appendChild(el("div", "doux", (x.classe || "?") + (x.jour ? " · " + dateLongue(x.jour) : ""))); tr.appendChild(td);
      tr.appendChild(el("td", "", !x.v || doute.s ? "?" : T.texteSection(x.v.s))); tr.appendChild(el("td", "", !x.v || doute.fini ? "?" : T.texteFini(x.v.fini))); tr.appendChild(el("td", "", !x.v || doute.ae ? "?" : T.texteAe(x.v.ae)));
      var tb = el("td"), deja = x.eleve && x.jour && ticketsDu(x.classe, x.jour)[x.eleve.id];
      if (x.v && deja && x.v.b && !x.v.bt && !x.repris) { x.v.bt = deja.bt; x.repris = true; }     // texte déjà recopié : gardé si on rescanne
      if (x.v && x.v.b) { tb.appendChild(toile(x.image, T.ZONES.bloque)); var it = champ("text", "", x.v.bt, "Je bloque sur, " + (x.eleve ? nom(x.eleve) : "ticket " + (i + 1))); it.className = "bloque"; it.maxLength = 200; it.addEventListener("input", function () { x.v.bt = it.value.trim(); }); tb.appendChild(it); }
      else tb.textContent = "—";
      tr.appendChild(tb); var ts = el("td"); if (x.v) ts.appendChild(el("span", x.v.sig ? "" : "in-etat non", x.v.sig ? "oui" : "pas signé")); tr.appendChild(ts);
      var et = el("td");
      et.appendChild(el("span", "in-etat" + (!x.garder ? " nul" : n ? " non" : ""), !x.garder ? "écarté" : n ? n + " à vérifier" : deja ? "remplace un ticket" : "prêt")); tr.appendChild(et); t.appendChild(tr);
    });
    c.appendChild(defile(t)); c.appendChild(manquants());
    var l = el("div", "in-ligne"), b = bouton("Enregistrer (chiffré)", "btn cu", function () { enregistrerScan(m); }, "enregistrer-scan"); l.appendChild(b);
    l.appendChild(bouton("Abandonner ce scan", "btn discret", function () { if (confirm("Abandonner ce scan ? Rien n'est enregistré.")) accueil(); }));
    b.disabled = !!reste || !gs.length || gs.some(function (x) { return dateFausse(x.jour); });
    c.appendChild(l); c.appendChild(m); if (texte) msg(m, texte, genre);
  }
  function manquants() {                                      // par classe et par jour : élèves sans ticket, absents à part
    var par = {}, z = el("div"); z.id = "manquants";
    gardes().forEach(function (t) { if (t.eleve && t.jour) (par[t.classe + "|" + t.jour] = par[t.classe + "|" + t.jour] || {})[t.eleve.id] = 1; });
    Object.keys(par).sort().forEach(function (k) {
      var c = k.split("|")[0], j = k.split("|")[1], deja = ticketsDu(c, j), sv = V.seance(etat.suivi[T.mois(j)], c, j), sans = eleves(c).filter(function (e) { return !par[k][e.id] && !deja[e.id]; });
      function abs(e) { return V.valeur(sv, e.id, "p") === "absent"; }
      var a = sans.filter(abs), r = sans.filter(function (e) { return !abs(e); });
      z.appendChild(el("p", "", c + ", " + dateLongue(j) + " : " + (r.length ? "sans ticket : " + r.map(nom).join(", ") + "." : "tous les élèves présents ont un ticket.") + (a.length ? " Absents d'après le Suivi : " + a.map(nom).join(", ") + "." : "")));
    });
    return z;
  }

  function question(texte, r, zone) { var z = el("div", "in-doute"); z.id = "doute"; z.appendChild(el("p", "", texte)); if (r) z.appendChild(toile(r, zone)); return z; }
  function photo(z, src) { var i = el("img"); i.src = src; i.alt = "Page du scan"; i.style.maxWidth = "min(100%, 420px)"; z.appendChild(i); }
  function suspect() {
    var t = etat.scan.suspects[0], z = question("Page " + t.page + " du scan : un ticket est mal scanné (" + t.raison + "), il n'est pas lu. Rescanne-le ensuite, ou saisis-le à la main."); photo(z, t.image);
    z.appendChild(el("br")); z.appendChild(bouton("Vu, continuer sans lui", "btn", function () { etat.scan.suspects.shift(); vueScan(); }, "ignorer-suspect")); return z;
  }
  function sansTicket() {
    var s = etat.scan.sans, z = question("Page(s) sans ticket reconnu : " + s.map(function (p) { return p.n; }).join(", ") + ". Si un ticket s'y trouve, rescanne-le."); photo(z, s[0].image);
    z.appendChild(el("br")); z.appendChild(bouton("Ignorer ces pages", "btn", function () { etat.scan.sans = []; vueScan(); }, "ignorer-sans")); return z;
  }
  function douteux(t) {
    function ecarter(z) { z.appendChild(bouton("Écarter ce ticket", "btn discret", function () { t.garder = false; vueScan(); }, "ecarter")); return z; }
    var z, ch = el("div", "in-choix"), qui = t.eleve ? nom(t.eleve) + ", page " + t.page : "page " + t.page;
    if (!t.v) return ecarter(question("Page " + t.page + " : code illisible, et aucun autre ticket pour savoir de quel chapitre il s'agit. Rescanne-le.", t.image, T.ZONES.tete));
    if (!t.eleve || enDouble(t)) {
      z = question(t.eleve ? "Deux tickets pour " + nom(t.eleve) + " le même jour (" + "page " + t.page + ") : corrige l'élève de celui-ci, ou écarte-le." :
        "Page " + t.page + " : " + t.doute + ". À qui est ce ticket ?" + (t.illisible ? " Il est lu comme un ticket de « " + titreCours(t.v) + " »" + (t.jour ? " du " + dateLongue(t.jour) : "") + " : si c'est faux, écarte-le." : ""), t.image, t.eleve ? null : T.ZONES.tete);
      var l = [["", "Choisir l'élève…"]]; Object.keys(etat.classes.classes).sort().forEach(function (c) { eleves(c).forEach(function (e) { l.push([c + "|" + e.id, c + " · " + nom(e)]); }); });
      var s = options(el("select"), l, ""); s.id = "choisir-eleve"; s.setAttribute("aria-label", "Élève");
      s.addEventListener("change", function () { if (!s.value) return; var x = s.value.split("|"); t.classe = x[0]; t.eleve = fiche(x[0], x[1]); t.doute = null; vueScan(); });
      z.appendChild(s); return ecarter(z);
    }
    var d = t.aVoir[0];
    function fait() { t.aVoir.shift(); vueScan(); }
    function choix(txt, val, lu, f) { var b = bouton(txt, "btn" + (lu ? " cu" : ""), f); b.dataset.valeur = val; ch.appendChild(b); return b; }
    z = question(qui + " · " + { s: "Arrivé(e) à", fini: "J'ai fini", ae: "Autoévaluation" }[d.champ] + " : " + d.texte + ". Quelle est la bonne réponse ?", t.image, T.ZONES[d.champ]);
    if (d.champ === "s") {
      t.liste.forEach(function (x, i) { choix(T.texteSection(x), x.num, d.lu === i, function () { t.v.s = x; fait(); }); });
      choix("pas de réponse", "", false, function () { t.v.s = null; fait(); });
    } else if (d.champ === "ae") {
      ETATS_AE.forEach(function (x) { choix(x === "" ? "pas de réponse" : x === "non" ? "pas faite" : String(x), x, d.lu === x, function () { t.v.ae = x; if (x === "non") t.v.fini = t.v.fini.filter(function (y) { return y !== "autoeval"; }); fait(); }); });
    } else {
      Object.keys(T.FINI).forEach(function (k) {
        var b = choix(T.FINI[k], k, false, function () { var i = t.v.fini.indexOf(k); if (i >= 0) t.v.fini.splice(i, 1); else t.v.fini.push(k); b.setAttribute("aria-pressed", String(i < 0)); }); b.setAttribute("aria-pressed", String(t.v.fini.indexOf(k) >= 0));
      });
      ch.appendChild(bouton("Valider", "btn cu", function () { t.aVoir.shift(); if (t.v.ae === "non" && t.v.fini.indexOf("autoeval") >= 0 && !t.aVoir.length) t.aVoir.push({ champ: "ae", texte: "« pas faite », mais « l'autoévaluation » est cochée dans « j'ai fini »", lu: "non" }); vueScan(); }, "valider-fini"));
    }
    z.appendChild(ch); return z;
  }

  async function enregistrerScan(m) {
    var gs = gardes(), par = {}, sc = etat.scan;
    Array.prototype.forEach.call($("page").querySelectorAll("button, select, input"), function (x) { x.disabled = true; });
    try {
      gs.forEach(function (t) { var k = t.classe + "|" + t.jour; (par[k] = par[k] || []).push(t); });
      for (var k of Object.keys(par)) {
        var sig = par[k].map(function (t) { return t.eleve.id; }).join();
        if (sc.images[k] && sc.images[k].sig === sig) continue;     // déjà parties lors d'un essai précédent
        msg(m, "Images des tickets : chiffrement et envoi…");
        var l = ticketsDu.apply(null, k.split("|")), id = Object.keys(l).map(function (e) { return l[e].img; }).filter(Boolean)[0] || ident(), ch = T.cheminImages(id);
        etat.images[id] = (await ecrire(ch, await lire(ch), function (o) {
          o = o || { format: T.FORMAT_IMAGES, images: {} }; par[k].forEach(function (t) { o.images[t.eleve.id] = IV.image(toile(t.image), 10000); }); return o;
        }, "tickets")).objet;
        sc.images[k] = { id: id, sig: sig };
      }
      msg(m, "Tickets…");
      await enregistrer(gs.map(function (t) { return { c: t.classe, j: t.jour, e: t.eleve.id, v: Object.assign({}, t.v, { img: sc.images[t.classe + "|" + t.jour].id }) }; }));
      etat.classe = gs[0].classe; accueil(gs.length + " ticket(s) enregistré(s), chiffré(s), dans le dépôt.");
    } catch (e) { vueScan("Enregistrement interrompu : " + e.message + " Réessaie : ce qui est déjà parti n'est pas renvoyé.", "err"); }
  }

  window.addEventListener("beforeunload", function (e) { if (etat.scan) { e.preventDefault(); e.returnValue = ""; } });
  window.Pilotage.ticketsUI = { etat: etat };                 // pour les tests
  demarrer();
})();
