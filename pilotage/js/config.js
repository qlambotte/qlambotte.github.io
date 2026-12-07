/* config.js — validation de config.json et accès à la configuration.
   La source de la configuration (fichier du site aujourd'hui, dépôt privé en P5) est isolée dans
   `sourceFichier` : changer de source = fournir un autre objet { charger(): Promise<texte|objet> }. */
(function (root, fabrique) {
  var m = fabrique(typeof require === "function" ? require("./outils.js") : root.Pilotage.outils);
  if (typeof module === "object" && module.exports) module.exports = m;
  else { root.Pilotage = root.Pilotage || {}; root.Pilotage.config = m; }
})(typeof window !== "undefined" ? window : this, function (O) {
  "use strict";
  var HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
  // niveaux scolaires du secondaire (le « 7e » : 7e professionnelle ou de qualification)
  var NIVEAUX = ["1re", "2e", "3e", "4e", "5e", "6e", "7e"];
  // option de mathématiques : périodes par semaine (math 2, 4, 5 en 4e, 6) ; champ facultatif
  var PERIODES = [2, 3, 4, 5, 6, 8];

  function estObjet(x) { return x && typeof x === "object" && !Array.isArray(x); }
  function liste(x) { return Array.isArray(x) ? x : null; }

  // Renvoie { ok, erreurs: [texte lisible], config }. Ne lève jamais d'exception.
  function valider(brut) {
    var err = [], cfg = brut;
    if (typeof brut === "string") {
      try { cfg = JSON.parse(brut); }
      catch (e) { return { ok: false, erreurs: ["config.json n'est pas un JSON valide (" + e.message + "). Cherche une virgule ou un guillemet en trop ou manquant."], config: null }; }
    }
    if (!estObjet(cfg)) return { ok: false, erreurs: ["config.json doit contenir un objet { … }."], config: null };

    var fuseau = cfg.fuseau === undefined ? O.FUSEAU : cfg.fuseau;
    try { new Intl.DateTimeFormat("fr", { timeZone: fuseau }); }
    catch (e) { err.push("fuseau : « " + fuseau + " » n'est pas un fuseau horaire connu (exemple : Europe/Brussels)."); fuseau = O.FUSEAU; }

    var classes = liste(cfg.classes), codes = [];
    if (!classes || !classes.length) err.push("classes : liste vide ou absente (au moins une classe est nécessaire).");
    else classes.forEach(function (c, i) {
      var p = "classes[" + i + "]";
      if (!estObjet(c)) { err.push(p + " : un objet { code, niveau, effectif, … } est attendu."); return; }
      if (typeof c.code !== "string" || !c.code.trim()) { err.push(p + ".code : texte non vide attendu (exemple : « 5TTy »)."); return; }
      if (codes.indexOf(c.code) >= 0) err.push(p + ".code : « " + c.code + " » apparaît deux fois.");
      codes.push(c.code);
      if (NIVEAUX.indexOf(c.niveau) < 0) err.push(p + ".niveau : « " + c.niveau + " » invalide (attendu : " + NIVEAUX.join(", ") + ").");
      if (c.periodes !== undefined && PERIODES.indexOf(c.periodes) < 0)
        err.push(p + ".periodes : " + JSON.stringify(c.periodes) + " invalide (périodes de maths par semaine : " + PERIODES.join(", ") + " ; ou champ absent).");
      if (!(Number.isInteger(c.effectif) && c.effectif > 0)) err.push(p + ".effectif : entier positif attendu (reçu : " + JSON.stringify(c.effectif) + ").");
      var cours = c.cours === undefined ? [] : liste(c.cours), uaas = [];
      if (!cours) err.push(p + ".cours : liste attendue.");
      else cours.forEach(function (k, j) {
        var q = p + ".cours[" + j + "]";
        if (!estObjet(k)) { err.push(q + " : un objet { uaa, titre, url, index, classe } est attendu."); return; }
        ["uaa", "titre", "url", "index"].forEach(function (champ) {
          if (typeof k[champ] !== "string" || !k[champ].trim()) err.push(q + "." + champ + " : texte non vide attendu.");
        });
        // « classe » (banque publiée avec le site) est facultatif : la banque est lue dans le dépôt privé (banques/<UAA>/)
        if (k.classe !== undefined && (typeof k.classe !== "string" || !k.classe.trim())) err.push(q + ".classe : texte non vide attendu (ou champ absent).");
        if (typeof k.url === "string" && !/^https?:\/\/.+\/$/.test(k.url)) err.push(q + ".url : adresse complète terminée par « / » attendue (exemple : https://qlambotte.github.io/limites-cours/).");
        if (typeof k.uaa === "string") { if (uaas.indexOf(k.uaa) >= 0) err.push(q + ".uaa : « " + k.uaa + " » apparaît deux fois."); uaas.push(k.uaa); }
      });
      if (c.coursFinis !== undefined && !(Array.isArray(c.coursFinis) && c.coursFinis.every(function (u) { return typeof u === "string" && u.trim(); })))
        err.push(p + ".coursFinis : liste de codes d'UAA attendue (exemple : [\"6UAA4\"]) ou champ absent.");
      if (c.coursEnCours !== undefined && c.coursEnCours !== null && uaas.indexOf(c.coursEnCours) < 0)
        err.push(p + ".coursEnCours : « " + c.coursEnCours + " » n'est pas dans la liste des cours de la classe (" + (uaas.join(", ") || "aucun cours") + ").");
    });

    var creneaux = liste(cfg.creneaux);
    if (!creneaux) err.push("creneaux : liste attendue.");
    else creneaux.forEach(function (s, i) {
      var p = "creneaux[" + i + "]";
      if (!estObjet(s)) { err.push(p + " : un objet { jour, debut, fin, classe, local } est attendu."); return; }
      if (O.JOURS.indexOf(s.jour) < 1) err.push(p + ".jour : « " + s.jour + " » invalide (attendu : lundi, mardi, … samedi).");
      if (!HHMM.test(s.debut || "")) err.push(p + ".debut : heure au format HH:MM attendue (reçu : " + JSON.stringify(s.debut) + ").");
      if (!HHMM.test(s.fin || "")) err.push(p + ".fin : heure au format HH:MM attendue (reçu : " + JSON.stringify(s.fin) + ").");
      if (HHMM.test(s.debut || "") && HHMM.test(s.fin || "") && O.minutes(s.debut) >= O.minutes(s.fin)) err.push(p + " : le début (" + s.debut + ") doit précéder la fin (" + s.fin + ").");
      if (codes.indexOf(s.classe) < 0) err.push(p + ".classe : « " + s.classe + " » n'existe pas dans classes (classes connues : " + codes.join(", ") + ").");
      if (typeof s.local !== "string" || !s.local.trim()) err.push(p + ".local : texte non vide attendu.");
    });

    var conges = cfg.conges === undefined ? [] : liste(cfg.conges);
    if (!conges) err.push("conges : liste attendue.");
    else conges.forEach(function (c, i) {
      var p = "conges[" + i + "]";
      if (typeof c === "string") c = { du: c, au: c };
      if (!estObjet(c)) { err.push(p + " : une date « AAAA-MM-JJ » ou { du, au, motif } est attendue."); return; }
      if (!O.dateValide(c.du)) err.push(p + ".du : date AAAA-MM-JJ valide attendue (reçu : " + JSON.stringify(c.du) + ").");
      if (!O.dateValide(c.au)) err.push(p + ".au : date AAAA-MM-JJ valide attendue (reçu : " + JSON.stringify(c.au) + ").");
      if (O.dateValide(c.du) && O.dateValide(c.au) && c.du > c.au) err.push(p + " : « du » (" + c.du + ") est après « au » (" + c.au + ").");
    });

    var interros = cfg.interros === undefined ? [] : liste(cfg.interros);
    if (!interros) err.push("interros : liste attendue.");
    else interros.forEach(function (it, i) {
      var p = "interros[" + i + "]";
      if (!estObjet(it)) { err.push(p + " : un objet { date, classe, uaa, type } est attendu."); return; }
      if (!O.dateValide(it.date)) err.push(p + ".date : date AAAA-MM-JJ valide attendue (reçu : " + JSON.stringify(it.date) + ").");
      if (codes.indexOf(it.classe) < 0) err.push(p + ".classe : « " + it.classe + " » n'existe pas dans classes (" + codes.join(", ") + ").");
      if (typeof it.uaa !== "string" || !it.uaa.trim()) err.push(p + ".uaa : texte non vide attendu.");
      if (typeof it.type !== "string" || !it.type.trim()) err.push(p + ".type : texte non vide attendu (formatif, certificatif, bilan…).");
    });

    // Rappels datés pour le prof (ex. « à la rentrée, appliquer les modifications notées l'an passé ») :
    // { du, au, texte, classe? } ; affichés dans les avis les jours du..au, pour toutes les classes ou une seule.
    var rappels = cfg.rappels === undefined ? [] : liste(cfg.rappels);
    if (!rappels) err.push("rappels : liste attendue.");
    else rappels.forEach(function (r, i) {
      var p = "rappels[" + i + "]";
      if (!estObjet(r)) { err.push(p + " : un objet { du, au, texte, classe? } est attendu."); return; }
      if (!O.dateValide(r.du)) err.push(p + ".du : date AAAA-MM-JJ valide attendue (reçu : " + JSON.stringify(r.du) + ").");
      if (!O.dateValide(r.au)) err.push(p + ".au : date AAAA-MM-JJ valide attendue (reçu : " + JSON.stringify(r.au) + ").");
      if (O.dateValide(r.du) && O.dateValide(r.au) && r.du > r.au) err.push(p + " : « du » (" + r.du + ") est après « au » (" + r.au + ").");
      if (typeof r.texte !== "string" || !r.texte.trim()) err.push(p + ".texte : texte non vide attendu.");
      if (r.classe !== undefined && codes.indexOf(r.classe) < 0) err.push(p + ".classe : « " + r.classe + " » n'existe pas dans classes (" + codes.join(", ") + ").");
    });

    var format = cfg.format === undefined ? {} : cfg.format;
    if (!estObjet(format)) { err.push("format : un objet est attendu."); format = {}; }
    else if (format.devoirs !== undefined && typeof format.devoirs !== "string") err.push("format.devoirs : texte attendu (exemple : « Exercice {num}[ : {titre}] »).");

    if (err.length) return { ok: false, erreurs: err, config: null };
    return { ok: true, erreurs: [], config: {
      fuseau: fuseau, classes: classes, creneaux: creneaux, conges: conges.map(function (c) { return typeof c === "string" ? { du: c, au: c } : c; }),
      interros: interros, rappels: rappels, format: { devoirs: format.devoirs || "Exercice {num}[ : {titre}]" }
    } };
  }

  // Rappels à afficher le jour `jour` (AAAA-MM-JJ) pour la classe `code` : textes, dans l'ordre de la configuration.
  function rappelsDuJour(config, jour, code) {
    return (config.rappels || []).filter(function (r) {
      return r.du <= jour && jour <= r.au && (r.classe === undefined || r.classe === code);
    }).map(function (r) { return r.texte; });
  }

  function classe(config, code) {
    return config.classes.filter(function (c) { return c.code === code; })[0] || null;
  }
  function coursEnCours(c) {
    if (!c || !c.cours || !c.cours.length) return null;
    return c.cours.filter(function (k) { return k.uaa === c.coursEnCours; })[0] || null;
  }
  function adresse(cours, chemin) { return new URL(chemin, cours.url).href; }

  // Site unique : cours.json (généré par « typweb site » à la racine du site) donne l'adresse de chaque
  // cours par UAA. Elle l'emporte sur le champ « url » des configurations (qui peut dater de l'ancienne
  // adresse) ; l'ancienne valeur reste dans « urlConfig ». Sans cours.json : configuration inchangée.
  var CLE_CARTE = "pilotage.cours.copie";
  function appliquerCarte(config, carte, base) {
    if (!carte || !carte.cours || !config || !config.classes) return config;
    config.classes.forEach(function (c) {
      (c.cours || []).forEach(function (k) {
        var e = carte.cours[k.uaa];
        if (!e || typeof e.chemin !== "string") return;
        try {
          var u = new URL(e.chemin, base).href;
          if (u !== k.url) { k.urlConfig = k.url; k.url = u; }
        } catch (err) {}
      });
    });
    return config;
  }
  function chargerCarte(url) {
    url = url || "../cours.json";
    var base = new URL(url, location.href).href;
    var lire = function (txt) { var j = JSON.parse(txt); return j && j.cours ? { carte: j, base: base } : null; };
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.text();
    }).then(function (txt) {
      var res = lire(txt);
      if (res) { try { localStorage.setItem(CLE_CARTE, txt); } catch (e) {} }
      return res;
    }).catch(function () {
      try { var t = localStorage.getItem(CLE_CARTE); return t ? lire(t) : null; } catch (e) { return null; }
    });
  }

  // Source par défaut : config.json à côté de la page. Une copie est gardée sur l'appareil
  // (utile si le service worker est indisponible).
  var CLE_COPIE = "pilotage.config.copie";
  // P5 : si la synchronisation est configurée, la copie du dépôt privé (config/pilotage.json) l'emporte quand elle est valide
  // (modifiable depuis le PC) ; hors ligne, la dernière copie du dépôt gardée sur l'appareil sert ; sinon config.json du site.
  // `origine` : "depot" | "depot-copie" | "site" | "copie" ; `refus` : erreurs de la copie du dépôt si elle a été écartée.
  function depotAvant() {
    var S = typeof window !== "undefined" ? window.typwebSync : null;
    if (!S || !S.estConfigure || !S.estConfigure()) return Promise.resolve(null);
    var local = function () { var t = S.configLocale(); return t ? { texte: t, origine: "depot-copie" } : null; };
    var i = S.infos();
    if (!i.jeton || i.verrouille || (typeof navigator !== "undefined" && navigator.onLine === false)) return Promise.resolve(local());
    var delai = new Promise(function (res) { setTimeout(function () { res(null); }, 4000); });
    var essai = S.configDepot().then(function (r) { return r && r.texte ? { texte: r.texte, origine: "depot" } : null; }, function () { return null; });
    return Promise.race([essai, delai]).then(function (r) { return r || local(); });
  }
  var sourceFichier = {
    nom: "config.json", origine: "site", refus: null,
    charger: function () {
      return depotAvant().then(function (d) {
        sourceFichier.refus = null;
        if (d) {
          var v = valider(d.texte);
          if (v.ok) { try { localStorage.setItem(CLE_COPIE, d.texte); } catch (e) {} sourceFichier.origine = d.origine; return d.texte; }
          sourceFichier.refus = v.erreurs;                      // copie du dépôt invalide : on garde la configuration du site
        }
        return chargerSite();
      });
    }
  };
  function chargerSite() {
    sourceFichier.origine = "site";
    return (function () {
      return fetch("config.json", { cache: "no-cache" }).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      }).then(function (txt) {
        try { localStorage.setItem(CLE_COPIE, txt); } catch (e) {}
        return txt;
      }, function (e) {
        var copie = null;
        try { copie = localStorage.getItem(CLE_COPIE); } catch (e2) {}
        if (copie) { sourceFichier.origine = "copie"; return copie; }
        throw e;
      });
    })();
  }
  // Cours proposés pour une classe : ceux de sa configuration, plus les cours publiés du même niveau (cours.json),
  // pour qu'un nouveau cours (ex. Intégrales) se choisisse sans modifier la configuration à la main.
  function entreeCarte(carte, base, uaa) {
    var e = carte && carte.cours && carte.cours[uaa];
    if (!e || typeof e.chemin !== "string") return null;
    try { return { uaa: uaa, titre: e.titre || uaa, url: new URL(e.chemin, base).href, index: "index.json" }; } catch (err) { return null; }
  }
  function completerCours(config, carte, base) {
    if (!carte || !carte.cours || !config || !config.classes) return config;
    config.classes.forEach(function (c) {
      c.cours = c.cours || [];
      Object.keys(carte.cours).sort().forEach(function (u) {
        if (carte.cours[u].annee !== c.niveau || c.cours.some(function (k) { return k.uaa === u; })) return;
        var k = entreeCarte(carte, base, u);
        if (k) c.cours.push(k);
      });
    });
    return config;
  }
  // Cours qui restent à voir pour une classe : ni celui en cours, ni ceux marqués finis.
  function restantsAVoir(c) {
    var finis = (c && c.coursFinis) || [];
    return ((c && c.cours) || []).filter(function (k) { return k.uaa !== c.coursEnCours && finis.indexOf(k.uaa) < 0; });
  }
  function marquerFini(c, uaa) {
    if (!uaa) return;
    c.coursFinis = c.coursFinis || [];
    if (c.coursFinis.indexOf(uaa) < 0) c.coursFinis.push(uaa);
  }
  // Choix fait sur cet appareil quand il n'a pas pu être écrit dans le dépôt : { code de classe : { en, fini } }.
  var CLE_CHOIX = "pilotage.coursEnCours";
  function lireChoix() { try { return JSON.parse(localStorage.getItem(CLE_CHOIX) || "{}") || {}; } catch (e) { return {}; } }
  function ecrireChoix(code, choix) {                       // choix = { en: uaa | null, fini: uaa | null } ; null : oublier
    var d = lireChoix();
    if (choix) d[code] = choix; else delete d[code];
    try { if (Object.keys(d).length) localStorage.setItem(CLE_CHOIX, JSON.stringify(d)); else localStorage.removeItem(CLE_CHOIX); } catch (e) {}
  }
  function appliquerChoix(config) {
    var d = lireChoix();
    (config.classes || []).forEach(function (c) {
      var x = d[c.code];
      if (!x || typeof x !== "object") return;
      marquerFini(c, x.fini);
      if (x.en === null || (c.cours || []).some(function (k) { return k.uaa === x.en; })) c.coursEnCours = x.en;
    });
    return config;
  }
  // Texte de configuration (JSON) → même texte où le cours `fini` (facultatif) est ajouté à coursFinis et `uaa`
  // devient le cours en cours de la classe (null : aucun) ; le cours est ajouté à la liste de la classe s'il n'y est
  // pas (adresse prise dans cours.json). Lève une Error lisible sinon.
  function changerCoursEnCours(texte, code, uaa, carte, base, fini) {
    var j = JSON.parse(texte), c = (j.classes || []).filter(function (x) { return x.code === code; })[0];
    if (!c) throw new Error("la classe " + code + " n'est pas dans la configuration du dépôt");
    c.cours = c.cours || [];
    if (uaa && !c.cours.some(function (k) { return k.uaa === uaa; })) {
      var k = entreeCarte(carte, base, uaa);
      if (!k) throw new Error("adresse du cours " + uaa + " inconnue");
      c.cours.push(k);
    }
    marquerFini(c, fini);
    if (c.coursFinis && uaa) c.coursFinis = c.coursFinis.filter(function (u) { return u !== uaa; });   // on peut reprendre un cours fini
    c.coursEnCours = uaa || null;
    var m = /\n( +)"/.exec(texte);
    return JSON.stringify(j, null, m ? m[1].length : 2) + "\n";
  }
  return { NIVEAUX: NIVEAUX, PERIODES: PERIODES, valider: valider, rappelsDuJour: rappelsDuJour, classe: classe, coursEnCours: coursEnCours, adresse: adresse, sourceFichier: sourceFichier,
           appliquerCarte: appliquerCarte, chargerCarte: chargerCarte, completerCours: completerCours, appliquerChoix: appliquerChoix,
           ecrireChoix: ecrireChoix, changerCoursEnCours: changerCoursEnCours, restantsAVoir: restantsAVoir };
});
