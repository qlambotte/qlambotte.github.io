/* plan.js — page « Plan de classe » (plan.html). Logique pure : plan-logique.js.
   Stockage local seulement (clé typweb.plan.v1) : les noms des élèves ne quittent jamais l'appareil,
   ne passent pas par la synchronisation et ne figurent dans aucun export du journal. */
(function () {
  "use strict";
  var L = window.PlanLogique, CLE = "typweb.plan.v1";
  var $ = function (id) { return document.getElementById(id); };

  function charger() {
    try { var d = JSON.parse(localStorage.getItem(CLE) || "null"); if (d && typeof d === "object") return d; } catch (e) {}
    return {};
  }
  var D = charger();
  ["listes", "separer", "plans", "choix"].forEach(function (k) { if (!D[k] || typeof D[k] !== "object") D[k] = {}; });
  function sauver() {
    try { localStorage.setItem(CLE, JSON.stringify(D)); return true; }
    catch (e) { dire("Impossible d'enregistrer sur cet appareil (stockage refusé ou plein)."); return false; }
  }

  var classe = "", local = "", sel = null, modeSep = null, msgTimer = 0;
  function dire(t) { $("msg").textContent = t || ""; clearTimeout(msgTimer); if (t) msgTimer = setTimeout(function () { $("msg").textContent = ""; }, 6000); }
  function noms() { return D.listes[classe] || []; }
  function cle() { return classe + "|" + local; }
  function plan() { return (D.plans[cle()] || {}).places || {}; }
  function fixerPlan(p) { D.plans[cle()] = { places: p, modifie: new Date().toISOString() }; sauver(); }
  function separer() { return D.separer[classe] || []; }
  function sal() { return L.salle(local); }

  /* ---------- classes et locaux ---------- */
  function locauxDe(c) {
    try {
      var cfg = JSON.parse(localStorage.getItem("pilotage.config.copie") || "null");
      var ls = ((cfg && cfg.creneaux) || []).filter(function (x) { return x.classe === c && L.SALLES[x.local]; })
        .map(function (x) { return x.local; });
      ls = ls.filter(function (v, i) { return ls.indexOf(v) === i; });
      if (ls.length) return ls;
    } catch (e) {}
    return Object.keys(L.SALLES);
  }
  function options(select, valeurs, choisie) {
    select.innerHTML = "";
    valeurs.forEach(function (v) { var o = document.createElement("option"); o.value = v; o.textContent = v; select.appendChild(o); });
    select.value = valeurs.indexOf(choisie) >= 0 ? choisie : valeurs[0] || "";
    return select.value;
  }
  function choisirClasse(c) {
    classe = c; D.choix.classe = c;
    local = options($("local"), locauxDe(c), (D.choix.local || {})[c]);
    choisirLocal(local);
  }
  function choisirLocal(l) {
    local = l; if (!D.choix.local) D.choix.local = {}; D.choix.local[classe] = l;
    sel = null; modeSep = null; sauver();
    $("liste").value = noms().join("\n");
    rendre();
  }

  /* ---------- rendu ---------- */
  function bouton(cls, texte, surClic) {
    var b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = texte;
    b.addEventListener("click", surClic); return b;
  }
  function rendre() {
    var s = sal(), p = L.nettoyer(plan(), noms()), ns = noms(), courts = L.courts(ns), court = {};
    ns.forEach(function (n, i) { court[n] = courts[i]; });
    var conf = L.conflits(p, s, separer()), enConflit = {};
    conf.forEach(function (c) { c.places.forEach(function (id) { enConflit[id] = 1; }); });
    $("titre-salle").textContent = "Local " + local + " · " + s.places.length + " places · " + Object.keys(p).length + " élèves placés";

    var g = $("grille"); g.innerHTML = "";
    // Largeur d'une place : tout le local tient dans la carte (8 places par rang en 1213, smartphone compris).
    var dispo = $("zone").clientWidth || 700, marge = dispo < 560 ? 4 : 9;
    var larg = Math.max(40, Math.min(92, Math.floor((dispo - 8 - s.colonnes * (2 * marge + 12)) / (2 * s.colonnes))));
    g.style.setProperty("--pl-l", larg + "px"); g.style.setProperty("--pl-marge", marge + "px");
    g.style.gridTemplateColumns = "repeat(" + s.colonnes + ", auto)";
    var parBanc = {};
    s.places.forEach(function (pl) { (parBanc[pl.banc] = parBanc[pl.banc] || []).push(pl); });
    Object.keys(parBanc).forEach(function (b) {
      var pls = parBanc[b], div = document.createElement("div");
      div.className = "pl-banc"; div.style.gridRow = pls[0].y + 1; div.style.gridColumn = pls[0].col + 1;
      pls.forEach(function (pl) {
        var n = p[pl.id];
        var btn = bouton("pl-place" + (n ? " occ" : "") + (enConflit[pl.id] ? " conf" : ""), n ? court[n] : "", function () { clicPlace(pl.id); });
        btn.setAttribute("aria-label", n ? court[n] + (enConflit[pl.id] ? " (à séparer)" : "") : "Place libre");
        btn.setAttribute("aria-pressed", String(!!(sel && sel.place === pl.id)));
        div.appendChild(btn);
      });
      g.appendChild(div);
    });
    s.meubles.forEach(function (m) {
      var d = document.createElement("div"), t = document.createElement("span");
      d.className = "pl-meuble" + (m.type === "pp" ? "" : " tab");
      d.style.gridRow = m.y + 1; d.style.gridColumn = m.col + 1; t.textContent = m.nom; d.appendChild(t); g.appendChild(d);
    });

    var r = $("restants"); r.innerHTML = "";
    var places = {}; Object.keys(p).forEach(function (id) { places[p[id]] = 1; });
    var reste = ns.filter(function (n) { return !places[n]; });
    $("nb-restants").textContent = "(" + reste.length + ")";
    reste.forEach(function (n) {
      var b = bouton("pl-puce", court[n], function (e) { e.stopPropagation(); clicNom(n); });
      b.setAttribute("aria-pressed", String(!!(sel && sel.nom === n && !sel.place) || (modeSep || []).indexOf(n) >= 0));
      r.appendChild(b);
    });
    if (!ns.length) { var a = document.createElement("p"); a.className = "pl-aide"; a.textContent = "Aucun élève : ouvre « Liste des élèves » ci-dessous."; r.appendChild(a); }

    var ul = $("separer"); ul.innerHTML = "";
    separer().forEach(function (c, i) {
      var li = document.createElement("li"), t = document.createElement("span");
      t.textContent = (court[c[0]] || c[0]) + " ↔ " + (court[c[1]] || c[1]) + (conf.some(function (x) { return x.a === c[0] && x.b === c[1]; }) ? " ⚠" : "");
      li.appendChild(t);
      var x = bouton("", "✕", function () { D.separer[classe].splice(i, 1); sauver(); rendre(); });
      x.setAttribute("aria-label", "Ne plus séparer " + (court[c[0]] || c[0]) + " et " + (court[c[1]] || c[1]));
      li.appendChild(x); ul.appendChild(li);
    });
    $("ajout-sep").textContent = modeSep ? "Annuler (" + modeSep.length + "/2 choisis)" : "+ Choisir deux élèves";
    if (conf.length && !$("msg").textContent) $("msg").textContent = conf.length + " paire(s) à séparer trop proches (en cuivre).";
  }

  /* ---------- interactions ---------- */
  function choixSep(n) {
    if (modeSep.indexOf(n) >= 0) modeSep = modeSep.filter(function (x) { return x !== n; });
    else modeSep.push(n);
    if (modeSep.length === 2) {
      var paire = modeSep.slice().sort(), liste = D.separer[classe] = separer();
      if (!liste.some(function (c) { return c[0] === paire[0] && c[1] === paire[1]; })) liste.push(paire);
      modeSep = null; sauver();
    }
    rendre();
  }
  function clicNom(n) {
    if (modeSep) return choixSep(n);
    sel = sel && sel.nom === n && !sel.place ? null : { nom: n };
    rendre();
  }
  function clicPlace(id) {
    var p = plan(), occ = p[id];
    if (modeSep) { if (occ) choixSep(occ); return; }
    if (sel && sel.nom && sel.place !== id) { fixerPlan(L.placer(p, id, sel.nom)); sel = null; }
    else if (sel && sel.place === id) sel = null;
    else if (occ) sel = { nom: occ, place: id };
    rendre();
  }
  $("restants").addEventListener("click", function () {
    if (sel && sel.place) { fixerPlan(L.retirer(plan(), sel.nom)); sel = null; rendre(); }
  });
  $("ajout-sep").addEventListener("click", function () { modeSep = modeSep ? null : []; sel = null; rendre(); });
  $("garder-liste").addEventListener("click", function () {
    D.listes[classe] = L.lireListe($("liste").value);
    Object.keys(D.plans).forEach(function (k) { if (k.indexOf(classe + "|") === 0) D.plans[k].places = L.nettoyer(D.plans[k].places, D.listes[classe]); });
    D.separer[classe] = separer().filter(function (c) { return D.listes[classe].indexOf(c[0]) >= 0 && D.listes[classe].indexOf(c[1]) >= 0; });
    if (sauver()) dire(D.listes[classe].length + " élèves enregistrés pour " + classe + ".");
    rendre();
  });
  function auHasard(garder) {
    var r = L.tirer(noms(), sal(), { separer: separer(), fixes: garder ? L.nettoyer(plan(), noms()) : {} });
    fixerPlan(r.plan); sel = null;
    dire((r.restants.length ? r.restants.length + " élève(s) sans place : le local est trop petit. " : "") +
      (r.conflits.length ? "Impossible de séparer toutes les paires." : "Plan tiré."));
    rendre();
  }
  $("hasard").addEventListener("click", function () { auHasard(true); });
  $("hasard-tous").addEventListener("click", function () {
    if (Object.keys(plan()).length && !confirm("Replacer tous les élèves au hasard ?")) return;
    auHasard(false);
  });
  $("vider").addEventListener("click", function () {
    if (Object.keys(plan()).length && !confirm("Retirer tous les élèves de ce plan ?")) return;
    fixerPlan({}); sel = null; rendre();
  });
  $("transposer").addEventListener("click", function () {
    var autres = Object.keys(D.plans).filter(function (k) {
      return k.indexOf(classe + "|") === 0 && k !== cle() && Object.keys(D.plans[k].places || {}).length && L.SALLES[k.split("|")[1]];
    }).sort(function (a, b) { return String(D.plans[b].modifie).localeCompare(String(D.plans[a].modifie)); });
    if (!autres.length) return dire("Aucun plan de " + classe + " dans un autre local.");
    var src = autres[0].split("|")[1];
    if (Object.keys(plan()).length && !confirm("Remplacer ce plan par celui du local " + src + " ?")) return;
    var t = L.transposer(D.plans[autres[0]].places, L.salle(src), sal());
    fixerPlan(t.plan); sel = null;
    dire("Plan repris du local " + src + " (même distance au tableau)." + (t.restants.length ? " " + t.restants.length + " élève(s) sans place." : ""));
    rendre();
  });
  var tailleTimer = 0;
  window.addEventListener("resize", function () { clearTimeout(tailleTimer); tailleTimer = setTimeout(function () { if (local) rendre(); }, 150); });
  $("imprimer").addEventListener("click", function () { window.print(); });
  $("vue-prof").addEventListener("change", function (e) {
    document.body.classList.toggle("pl-tourne", e.target.checked);
    D.choix.tourne = e.target.checked; sauver();
  });
  $("classe").addEventListener("change", function (e) { choisirClasse(e.target.value); });
  $("local").addEventListener("change", function (e) { choisirLocal(e.target.value); });

  /* ---------- liste chiffrée (page Élèves) ---------- */
  // Lit la copie locale chiffrée d'eleves/classes.json (écrite par la page Élèves ou Suivi) avec la clé gardée en temps
  // scolaire, ou avec « session » (déverrouillage sur cette page). Rend { classes } ou null.
  function copieChiffree() {
    try { var c = JSON.parse(localStorage.getItem("pilotage.eleves.cache") || "null"); return c && c.coffre && c.classes ? { coffre: window.TypwebCoffre.lire(c.coffre), classes: c.classes } : null; }
    catch (e) { return null; }
  }
  function coffreOuvert(session) {
    var K = window.TypwebCoffre, E = window.TypwebEleves, c = K && E ? copieChiffree() : null;
    if (!c) return Promise.resolve(null);
    return Promise.resolve(session || K.reprendre(c.coffre.id)).then(function (s) { return s ? K.dechiffrer(s, E.CHEMIN, c.classes) : null; }).catch(function () { return null; });
  }
  function reprendre(d) {
    var E = window.TypwebEleves, el = E.presents(d, classe);
    if (!el.length) return dire("Aucun élève de " + classe + " dans la liste chiffrée.");
    $("liste").value = el.map(function (e) { return e.prenom + " " + e.nom; }).join("\n");
    $("garder-liste").click();
    dire(el.length + " élèves repris de la liste chiffrée pour " + classe + ".");
  }
  $("reprendre-coffre").addEventListener("click", function () {
    var z = $("ouverture"); z.textContent = "";
    coffreOuvert().then(function (d) {
      if (d) return reprendre(d);
      var c = copieChiffree();
      if (!c) return dire("Aucune liste chiffrée sur cet appareil : ouvre une fois la page Élèves, puis reviens.");
      window.TypwebOuverture.coffre({ zone: z, coffre: c.coffre, prefixe: "pl", ouvert: function (s) {
        return coffreOuvert(s).then(function (d2) { if (!d2) throw new Error("La liste ne se déchiffre pas : ouvre la page Élèves."); z.textContent = ""; reprendre(d2); });
      } });
    });
  });

  /* ---------- démarrage ---------- */
  function demarrer(codes) {
    coffreOuvert().then(function (d) {
      var plus = d ? Object.keys(d.classes).filter(function (k) { return codes.indexOf(k) < 0; }) : [];
      demarrer2(codes.concat(plus.sort()));
    });
  }
  function demarrer2(codes) {
    if (D.choix.tourne) { $("vue-prof").checked = true; document.body.classList.add("pl-tourne"); }
    var c = options($("classe"), codes, D.choix.classe || localStorage.getItem("typweb.classe"));
    choisirClasse(c);
  }
  fetch("config.json").then(function (r) { return r.json(); })
    .then(function (cfg) { var cs = (cfg.classes || []).map(function (k) { return k.code; }); demarrer(cs.length ? cs : ["5TTy", "6TTi"]); })
    .catch(function () { demarrer(Object.keys(D.listes).length ? Object.keys(D.listes) : ["5TTy", "6TTi"]); });
})();
