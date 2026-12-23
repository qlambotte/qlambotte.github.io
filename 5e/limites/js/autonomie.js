/* ============================================================
   autonomie.js — page « Mode autonomie » (autonomie.html) de chaque site de cours, installable comme application.

   Quatre choix (mode, avec ou sans écran, cours, chapitre), retenus sur l'appareil. « Sur papier » : une tuile par
   animation, au numéro de la pastille ▶ n.m des notes. « Avec écran » : les sections du chapitre.
   Données : anims.json de chaque cours (moteur/anims.py) et cours.json (racine du site) pour les cours de la même année.
   Rien n'est envoyé ; aucun compte, aucun nom.
   ============================================================ */
(function () {
  "use strict";
  var C = window.AUTONOMIE || {}, CLE = "typweb.autonomie.v1", RETOUR = "typweb.autonomie.retour";
  var ici = new URL(".", location.href).href;                              // …/5e/limites/
  var racine = C.chemin && ici.slice(-C.chemin.length) === C.chemin ? ici.slice(0, -C.chemin.length) : null;
  var cours = [{ titre: C.titre, chemin: C.chemin || "", base: ici }], donnees = {}, choix = lire(), demande = 0;

  function lire() {
    var d = {};
    try { d = JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) {}
    return { ecran: d.ecran === true, base: typeof d.base === "string" ? d.base : null,
             chapitres: d.chapitres && typeof d.chapitres === "object" ? d.chapitres : {} };
  }
  function garder() { try { localStorage.setItem(CLE, JSON.stringify(choix)); } catch (e) {} }
  function el(nom, attrs) {
    var e = document.createElement(nom), k;
    for (k in attrs || {}) { if (k === "texte") e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); }
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) e.appendChild(typeof arguments[i] === "string" ? document.createTextNode(arguments[i]) : arguments[i]);
    return e;
  }
  function json(u) { return fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }

  /* ---------- choix ---------- */
  function etape(titre, options, actif, choisir) {
    var d = el("div", { role: "group", "aria-label": titre });
    options.forEach(function (o, i) {
      var b = el("button", { type: "button", "aria-pressed": String(i === actif), texte: o });
      b.addEventListener("click", function () { choisir(i); });
      d.appendChild(b);
    });
    return el("section", { "class": "au-etape" }, el("p", { texte: titre }), d);
  }
  function courant() { return cours.filter(function (c) { return c.base === choix.base; })[0] || cours.filter(function (c) { return c.base === ici; })[0]; }
  function chapitre(c, d) {
    var n = choix.chapitres[c.chemin];
    return d.chapitres.filter(function (x) { return x.n === n; })[0] || d.chapitres[0];
  }

  function dessiner() {
    var c = courant(), d = donnees[c.base], nav = document.getElementById("au-choix"), main = document.getElementById("au-main");
    var actif = document.activeElement, focus = nav.contains(actif) ? [].indexOf.call(nav.querySelectorAll("button"), actif) : -1;
    nav.textContent = "";
    nav.appendChild(etape("1 · Mode", ["En classe", "Autonomie"], 1, function (i) {
      if (i) return;
      try { sessionStorage.removeItem(RETOUR); } catch (e) {}
      location.href = c.base + "index.html";
    }));
    nav.appendChild(etape("2 · Avec ou sans écran ?", ["Avec écran", "Sur papier"], choix.ecran ? 0 : 1, function (i) { choix.ecran = i === 0; garder(); dessiner(); }));
    nav.appendChild(etape("3 · Cours", cours.map(function (x) { return x.titre; }), cours.indexOf(c), function (i) { choix.base = cours[i].base; garder(); charger(); }));
    if (d && d.chapitres.length) {
      var ch = chapitre(c, d);
      nav.appendChild(etape("4 · Chapitre", d.chapitres.map(function (x) { return String(x.n); }), d.chapitres.indexOf(ch), function (i) { choix.chapitres[c.chemin] = d.chapitres[i].n; garder(); dessiner(); }));
      contenu(main, c, ch);
    } else {
      main.textContent = "";
      main.appendChild(el("h2", { texte: c.titre }));
      main.appendChild(d === undefined ? el("p", { texte: "Chargement…" })
        : el("p", { "class": "au-aide" }, "La liste des chapitres n'est pas disponible (pas de réseau, ou cours pas encore mis à jour). ", lien(c, "index.html", "Ouvrir le cours")));
    }
    nav.appendChild(el("p", { "class": "au-note", texte: "Le choix est retenu sur cet appareil : la prochaine fois, la page s'ouvre directement ici." }));
    if (focus >= 0) { var bs = nav.querySelectorAll("button"); if (bs[focus]) bs[focus].focus(); }
  }

  /* ---------- tuiles et sections ---------- */
  function lien(c, url, texte) {                      // vers une page du cours : elle montrera « ← Mode autonomie »
    var a = el("a", { href: c.base + url });
    if (texte) a.textContent = texte;
    a.addEventListener("click", function () { try { sessionStorage.setItem(RETOUR, location.href.split("#")[0]); } catch (e) {} });
    return a;
  }
  function pastille(t) { return el("span", { "class": "au-pastille", texte: "▶ " + t }); }
  function sections(c, ch) {
    var ul = el("ul", { "class": "au-sections" });
    ch.sections.forEach(function (s) {
      var a = lien(c, s.url), n = ch.anims.filter(function (x) { return x.url.split("#")[0] === s.url; });
      a.appendChild(el("span", { "class": "n", texte: s.n }));
      a.appendChild(el("span", { "class": "t", texte: s.titre }));
      if (n.length) a.appendChild(pastille(n.length > 1 ? n[0].n + " à " + n[n.length - 1].n : n[0].n));
      ul.appendChild(el("li", {}, a));
    });
    return ul;
  }
  function contenu(main, c, ch) {
    var nb = ch.anims.length, papier = !choix.ecran && nb > 0;
    main.textContent = "";
    main.appendChild(el("div", { "class": "au-titre" }, el("h2", { texte: "Ch. " + ch.n + " — " + ch.titre }),
      nb ? el("span", { texte: nb + (nb > 1 ? " animations" : " animation") }) : null));
    if (papier) {
      main.appendChild(el("p", { "class": "au-aide" }, "Dans tes notes, la pastille ", pastille(ch.anims[0].n), " te dit quelle tuile ouvrir."));
      var ul = el("ul", { "class": "au-tuiles" });
      ch.anims.forEach(function (x) {
        var a = lien(c, x.url);
        a.appendChild(el("span", { "class": "haut" }, el("span", { "class": "n", texte: x.n }), x.page ? el("span", { "class": "p", texte: "p. " + x.page }) : null));
        a.appendChild(el("span", { "class": "t", texte: x.titre }));
        a.appendChild(el("span", { "class": "s", texte: x.section }));
        ul.appendChild(el("li", {}, a));
      });
      main.appendChild(ul);
    } else {
      main.appendChild(el("p", { "class": "au-aide", texte: choix.ecran ? "Ouvre la section où tu es arrivé(e)." : "Les notes de ce chapitre n'ont pas de pastille ▶ : ouvre la section où tu es arrivé(e), ses figures y sont animées." }));
      main.appendChild(sections(c, ch));
    }
  }

  /* ---------- données ---------- */
  function charger() {
    var c = courant(), moi = ++demande;
    dessiner();
    json(c.base + "anims.json").then(function (d) {
      if (!d || d.format !== "typweb-anims/1" || !Array.isArray(d.chapitres)) throw new Error("format");
      donnees[c.base] = d;
    }).catch(function () { if (!donnees[c.base]) donnees[c.base] = null; }).then(function () { if (moi === demande) dessiner(); });
  }
  document.getElementById("au-annee").textContent = (C.annee ? C.annee + " · " : "") + "Mathématiques";
  try { document.documentElement.setAttribute("data-theme", localStorage.getItem("imsv-theme") === "dark" ? "dark" : "light"); } catch (e) {}
  charger();
  if (racine) json(racine + "cours.json").then(function (d) {
    var l = Object.keys(d.cours || {}).map(function (k) { return d.cours[k]; }).filter(function (x) { return x.annee === C.annee && x.chemin; })
      .map(function (x) { return { titre: x.titre, chemin: x.chemin, base: racine + x.chemin }; });
    if (!l.some(function (x) { return x.base === ici; })) l.unshift(cours[0]);
    cours = l;
    charger();
  }).catch(function () {});

  /* ---------- installation ---------- */
  var bouton = document.getElementById("au-installer"), invite = null;
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); invite = e; bouton.hidden = false; });
  window.addEventListener("appinstalled", function () { invite = null; bouton.hidden = true; });
  bouton.addEventListener("click", function () { if (invite) { invite.prompt(); invite = null; bouton.hidden = true; } });
  if ("serviceWorker" in navigator && C.horsLigne && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) navigator.serviceWorker.register("sw.js").catch(function () {});
})();
