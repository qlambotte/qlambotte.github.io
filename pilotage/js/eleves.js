/* ============================================================
   eleves.js — liste des élèves par classe (étape 0 du suivi des élèves). Logique pure, sans réseau ni chiffrement.

   Source : le fichier des cartes de vote, commun/prive/cartes-eleves/eleves-<classe>.csv (numero;nom;prenom;classe ;
   en-tête facultatif ; séparateur ; , ou tabulation ; UTF-8 avec ou sans BOM), lu dans le navigateur.
   Données : { format: "typweb.eleves.v1", maj, classes: { <code>: { eleves: [ { id, numero, nom, prenom, parti? } ] } } },
   enregistrées chiffrées (js/coffre.js) dans eleves/classes.json du dépôt privé.
   - id : identifiant stable et aléatoire (« e » + 10 caractères) ; toutes les données futures (interros, suivi en
     classe) citent l'id, jamais le nom ;
   - un import ne touche que les classes présentes dans le fichier ; un élève absent du nouveau fichier n'est pas
     effacé : il reçoit « parti » (date), pour garder son historique ; il revient s'il réapparaît.
   ============================================================ */
(function (racine, fabrique) {
  var m = fabrique();
  if (typeof module === "object" && module.exports) module.exports = m;
  else racine.TypwebEleves = m;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var FORMAT = "typweb.eleves.v1", CHEMIN = "eleves/classes.json";
  var RE_CLASSE = /^[0-9][A-Za-z0-9-]{1,11}$/;

  function propre(t) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim(); }
  function cle(t) { return propre(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

  // Une ligne CSV, guillemets compris (« "VAN DER; X" »).
  function cellules(ligne, sep) {
    var res = [], cur = "", q = false;
    for (var i = 0; i < ligne.length; i++) {
      var c = ligne.charAt(i);
      if (q) { if (c === '"') { if (ligne.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"' && !cur.trim()) q = true;
      else if (c === sep) { res.push(cur); cur = ""; }
      else cur += c;
    }
    res.push(cur);
    return res.map(propre);
  }

  // texte du fichier → { lignes: [{ numero, nom, prenom, classe, ligne }], erreurs: [texte], classes: [codes] }
  // o.classe : classe à utiliser quand le fichier n'a pas de 4e colonne.
  function lireCSV(texte, o) {
    o = o || {};
    texte = String(texte || "").replace(/^\uFEFF/, "");
    var brutes = texte.split(/\r\n|\r|\n/);
    var sep = texte.indexOf(";") >= 0 ? ";" : texte.indexOf("\t") >= 0 ? "\t" : ",";
    var lignes = [], erreurs = [], vus = {};
    brutes.forEach(function (l, i) {
      if (!l.trim()) return;
      var c = cellules(l, sep), n = i + 1;
      if (!/^\d+$/.test(c[0] || "")) {
        if (n === 1 || /^num/i.test(c[0] || "")) return;           // en-tête
        erreurs.push("Ligne " + n + " : le n° de carte manque ou n'est pas un nombre (« " + (c[0] || "") + " »).");
        return;
      }
      var e = { numero: String(parseInt(c[0], 10)), nom: c[1] || "", prenom: c[2] || "", classe: c[3] || propre(o.classe), ligne: n };
      if (!e.nom || !e.prenom) { erreurs.push("Ligne " + n + " : nom ou prénom manquant."); return; }
      if (!e.classe) { erreurs.push("Ligne " + n + " : classe manquante (4e colonne)."); return; }
      if (!RE_CLASSE.test(e.classe)) { erreurs.push("Ligne " + n + " : classe « " + e.classe + " » illisible (ex. 5TTy)."); return; }
      var k = e.classe + "|" + e.numero;
      if (vus[k]) { erreurs.push("Ligne " + n + " : n° de carte " + e.numero + " déjà donné en " + e.classe + " (ligne " + vus[k] + ")."); return; }
      vus[k] = n;
      lignes.push(e);
    });
    if (!lignes.length && !erreurs.length) erreurs.push("Aucun élève dans ce fichier (une ligne par élève : numero;nom;prenom;classe).");
    var classes = []; lignes.forEach(function (e) { if (classes.indexOf(e.classe) < 0) classes.push(e.classe); });
    return { lignes: lignes, erreurs: erreurs, classes: classes.sort() };
  }

  function vide() { return { format: FORMAT, maj: null, classes: {} }; }
  function valider(d) {
    if (!d || d.format !== FORMAT || !d.classes || typeof d.classes !== "object") throw new Error("Liste des élèves illisible (format inattendu).");
    Object.keys(d.classes).forEach(function (c) {
      var ids = {};
      (d.classes[c].eleves || []).forEach(function (e) {
        if (!e || !/^e[A-Za-z0-9_-]{6,}$/.test(e.id || "") || ids[e.id]) throw new Error("Liste des élèves abîmée (" + c + ").");
        ids[e.id] = 1;
      });
    });
    return d;
  }
  function nouvelId(pris, hasard) {
    hasard = hasard || function (n) { var o = new Uint8Array(n); (globalThis.crypto || crypto).getRandomValues(o); return o; };
    var abc = "abcdefghijkmnopqrstuvwxyz23456789";
    for (;;) {
      var o = hasard(10), s = "e";
      for (var i = 0; i < 10; i++) s += abc.charAt(o[i] % abc.length);
      if (!pris[s]) { pris[s] = 1; return s; }
    }
  }

  // Fusion d'un import → { donnees, bilan: { <classe>: { ajoutes, modifies, partis, revenus, inchanges } } } ; rien n'est modifié en place.
  function fusionner(donnees, lignes, o) {
    o = o || {};
    var d = JSON.parse(JSON.stringify(donnees && donnees.classes ? donnees : vide()));
    var jour = o.jour || new Date().toISOString().slice(0, 10), pris = {}, bilan = {};
    Object.keys(d.classes).forEach(function (c) { (d.classes[c].eleves || []).forEach(function (e) { pris[e.id] = 1; }); });
    var parClasse = {};
    lignes.forEach(function (l) { (parClasse[l.classe] = parClasse[l.classe] || []).push(l); });
    Object.keys(parClasse).sort().forEach(function (c) {
      var anciens = (d.classes[c] && d.classes[c].eleves) || [], restants = anciens.slice(), b = { ajoutes: [], modifies: [], partis: [], revenus: [], inchanges: 0 };
      var res = [];
      function prendre(f) { for (var i = 0; i < restants.length; i++) if (f(restants[i])) return restants.splice(i, 1)[0]; return null; }
      parClasse[c].forEach(function (l) {
        var nomP = cle(l.nom) + "|" + cle(l.prenom);
        // 1) même nom et prénom ; 2) même n° de carte et nom ou prénom inchangé (orthographe corrigée)
        var a = prendre(function (x) { return cle(x.nom) + "|" + cle(x.prenom) === nomP; }) ||
                prendre(function (x) { return x.numero === l.numero && (cle(x.nom) === cle(l.nom) || cle(x.prenom) === cle(l.prenom)); });
        var e = { id: a ? a.id : nouvelId(pris, o.hasard), numero: l.numero, nom: l.nom, prenom: l.prenom };
        if (!a) b.ajoutes.push(e);
        else {
          var ch = [];
          if (a.numero !== l.numero) ch.push("carte " + a.numero + " → " + l.numero);
          if (a.nom !== l.nom || a.prenom !== l.prenom) ch.push((a.prenom + " " + a.nom) + " → " + (l.prenom + " " + l.nom));
          if (a.parti) b.revenus.push(e);
          if (ch.length) b.modifies.push({ eleve: e, changements: ch });
          else if (!a.parti) b.inchanges++;
        }
        res.push(e);
      });
      restants.forEach(function (x) {
        var e = Object.assign({}, x);
        if (!e.parti) { e.parti = jour; b.partis.push(e); }
        res.push(e);
      });
      res.sort(function (x, y) { return (x.parti ? 1 : 0) - (y.parti ? 1 : 0) || (+x.numero) - (+y.numero); });
      d.classes[c] = { eleves: res };
      bilan[c] = b;
    });
    d.maj = o.maintenant || new Date().toISOString();
    return { donnees: d, bilan: bilan };
  }
  function changements(bilan) {
    return Object.keys(bilan).some(function (c) { var b = bilan[c]; return b.ajoutes.length || b.modifies.length || b.partis.length || b.revenus.length; });
  }

  function presents(d, classe) { return ((d.classes[classe] && d.classes[classe].eleves) || []).filter(function (e) { return !e.parti; }); }

  // « Prénom N. » ; si deux élèves de la liste se confondent, l'initiale s'allonge, puis le nom complet.
  function courts(eleves) {
    var res = {};
    eleves.forEach(function (e) {
      function part(x, n) { return n >= x.nom.length ? x.nom : x.nom.slice(0, n) + "."; }
      var n = 1;
      while (n < e.nom.length && eleves.some(function (x) { return x !== e && x.prenom === e.prenom && part(x, n) === part(e, n); })) n++;
      res[e.id] = e.prenom + " " + part(e, n);
    });
    return res;
  }

  return { FORMAT: FORMAT, CHEMIN: CHEMIN, lireCSV: lireCSV, vide: vide, valider: valider, fusionner: fusionner,
           changements: changements, presents: presents, courts: courts };
});
