/* ============================================================
   coffre.js — clé des données des élèves (étape 0 du suivi des élèves, option B).

   Principe
   - Une clé de données aléatoire (AES-GCM 256 bits) chiffre tout ce qui concerne les élèves.
   - Elle n'est jamais enregistrée en clair : le « coffre » (eleves/coffre.json du dépôt privé) n'en garde que
     des enveloppes, c.-à-d. la même clé chiffrée de plusieurs façons :
       · par la phrase secrète (PBKDF2-SHA256, 600 000 tours) : toujours présente, elle sert de secours ;
       · par l'empreinte d'un appareil (passkey WebAuthn avec l'extension PRF : le secret PRF, passé par HKDF-SHA256,
         donne la clé de l'enveloppe) : une enveloppe par appareil, facultative.
   - Fichiers chiffrés : { format: "typweb.chiffre.v1", coffre, chemin, iv, ct } ; le chemin et l'identifiant du
     coffre sont des données associées (un fichier déplacé ou échangé ne se déchiffre pas).
   - Une session ouverte garde la clé en mémoire (CryptoKey non exportable) et, juste après l'ouverture, ses octets
     (pour ajouter une enveloppe) ; « memoriser » la garde dans IndexedDB jusqu'à une heure donnée, non exportable.
   Aucun réseau ici : la lecture et l'écriture du dépôt passent par sync.js (lireFichierSha, ecrireFichier).
   Fonctionne dans le navigateur (window.TypwebCoffre) et sous Node ≥ 20 (tests : globalThis.crypto).
   ============================================================ */
(function (racine, fabrique) {
  var m = fabrique(racine);
  if (typeof module === "object" && module.exports) module.exports = m;
  else racine.TypwebCoffre = m;
})(typeof window !== "undefined" ? window : globalThis, function (racine) {
  "use strict";

  var FORMAT = "typweb.coffre.v1", FORMAT_CHIFFRE = "typweb.chiffre.v1";
  var ITERATIONS = 600000, MIN_PHRASE = 10, CHEMIN_COFFRE = "eleves/coffre.json";
  var INFO_HKDF = "typweb.coffre.v1 empreinte";
  var BASE_IDB = "typweb-coffre", MAGASIN = "sessions";

  function Erreur(code, message) { var e = new Error(message); e.name = "CoffreErreur"; e.code = code; return e; }
  function C() {
    var c = racine.crypto || (typeof crypto !== "undefined" ? crypto : null);
    if (!c || !c.subtle) throw Erreur("crypto", "Le chiffrement n'est pas disponible dans ce navigateur (page non sécurisée ?).");
    return c;
  }
  var enc = function (t) { return new TextEncoder().encode(t); };
  function hasard(n) { return C().getRandomValues(new Uint8Array(n)); }
  function b64(o) { o = new Uint8Array(o); var s = ""; for (var i = 0; i < o.length; i++) s += String.fromCharCode(o[i]); return btoa(s); }
  function deB64(t) { var s = atob(String(t)), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
  function b64url(o) { return b64(o).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function deB64url(t) { t = String(t).replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return deB64(t); }
  function ident(n) { return b64url(hasard(n || 9)); }
  function maintenant() { return new Date().toISOString(); }
  function copie(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------- clés d'enveloppe ---------- */
  async function clePhrase(phrase, sel, iter) {
    var base = await C().subtle.importKey("raw", enc(String(phrase).normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    return C().subtle.deriveKey({ name: "PBKDF2", salt: sel, iterations: iter, hash: "SHA-256" }, base,
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function clePrf(secret, sel) {
    var base = await C().subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
    return C().subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: sel, info: enc(INFO_HKDF) }, base,
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  function adEnveloppe(coffre, env) { return enc([FORMAT, coffre.id, env.id, env.type].join("|")); }
  async function fermer(cle, brut, ad) {
    var iv = hasard(12);
    var ct = await C().subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: ad }, cle, brut);
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function ouvrirEnv(cle, env, ad) {
    try { return new Uint8Array(await C().subtle.decrypt({ name: "AES-GCM", iv: deB64(env.iv), additionalData: ad }, cle, deB64(env.ct))); }
    catch (e) { return null; }
  }
  async function session(coffre, brut, par) {
    var cle = await C().subtle.importKey("raw", brut, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
    return { coffre: coffre.id, cle: cle, brut: brut, par: par };
  }
  function oublierOctets(s) { if (s && s.brut) { s.brut.fill(0); s.brut = null; } }

  /* ---------- coffre ---------- */
  function lire(texte) {
    var k = null;
    try { k = typeof texte === "string" ? JSON.parse(texte) : texte; } catch (e) { k = null; }
    if (!k || k.format !== FORMAT || typeof k.id !== "string" || !Array.isArray(k.enveloppes))
      throw Erreur("format", "Ce fichier n'est pas un coffre des données des élèves.");
    var ok = k.enveloppes.every(function (e) {
      return e && typeof e.id === "string" && typeof e.iv === "string" && typeof e.ct === "string" && typeof e.sel === "string" &&
        (e.type === "phrase" ? e.iter >= 100000 && e.iter <= 10000000 : e.type === "empreinte" ? typeof e.credId === "string" : false);
    });
    if (!ok || !k.enveloppes.some(function (e) { return e.type === "phrase"; })) throw Erreur("format", "Coffre abîmé : enveloppe illisible ou phrase secrète absente.");
    return k;
  }
  function texte(coffre) { return JSON.stringify(coffre, null, 1) + "\n"; }
  function controlerPhrase(phrase) {
    if (!phrase || String(phrase).length < MIN_PHRASE) throw Erreur("phrase", "Phrase secrète trop courte (" + MIN_PHRASE + " caractères au moins).");
  }
  async function envPhrase(coffre, brut, phrase) {
    var env = { id: ident(6), type: "phrase", kdf: "PBKDF2-SHA256", iter: ITERATIONS, sel: b64(hasard(16)), cree: maintenant() };
    Object.assign(env, await fermer(await clePhrase(phrase, deB64(env.sel), env.iter), brut, adEnveloppe(coffre, env)));
    return env;
  }

  // Nouveau coffre → { coffre, session } (session ouverte, octets de la clé disponibles).
  async function creer(phrase) {
    controlerPhrase(phrase);
    var coffre = { format: FORMAT, id: ident(9), cree: maintenant(), enveloppes: [] };
    var brut = hasard(32);
    coffre.enveloppes.push(await envPhrase(coffre, brut, phrase));
    return { coffre: coffre, session: await session(coffre, brut, "phrase") };
  }

  async function ouvrirParPhrase(coffre, phrase) {
    coffre = lire(coffre);
    var envs = coffre.enveloppes.filter(function (e) { return e.type === "phrase"; });
    for (var i = 0; i < envs.length; i++) {
      var brut = await ouvrirEnv(await clePhrase(phrase, deB64(envs[i].sel), envs[i].iter), envs[i], adEnveloppe(coffre, envs[i]));
      if (brut) return session(coffre, brut, "phrase");
    }
    throw Erreur("phrase", "Phrase secrète incorrecte.");
  }

  // Remplace l'enveloppe « phrase » (il n'y en a qu'une) → nouveau coffre.
  async function changerPhrase(coffre, s, nouvelle) {
    controlerPhrase(nouvelle);
    if (!s || !s.brut) throw Erreur("rouvrir", "Déverrouille d'abord le coffre (phrase ou empreinte) pour changer la phrase.");
    var c = copie(lire(coffre));
    c.enveloppes = c.enveloppes.filter(function (e) { return e.type !== "phrase"; });
    c.enveloppes.unshift(await envPhrase(c, s.brut, nouvelle));
    return c;
  }

  /* ---------- empreinte (WebAuthn + PRF) ---------- */
  function webauthn(o) {
    var w = (o && o.webauthn) || (racine.navigator && racine.navigator.credentials);
    if (!w || !racine.PublicKeyCredential && !(o && o.webauthn)) throw Erreur("empreinte", "Ce navigateur ne gère pas les passkeys : utilise la phrase secrète.");
    return w;
  }
  function secretPrf(cred) {
    var x = cred && cred.getClientExtensionResults ? cred.getClientExtensionResults() : {};
    var r = x && x.prf && x.prf.results && x.prf.results.first;
    return { active: !!(x && x.prf && x.prf.enabled), secret: r ? new Uint8Array(r) : null };
  }
  function nonPrf() { return Erreur("prf", "Ce navigateur ou cet appareil accepte la passkey, mais sans l'extension PRF : l'empreinte ne peut pas protéger la clé ici. Garde la phrase secrète sur cet appareil."); }
  function refus(e) {
    if (e && e.name === "CoffreErreur") return e;
    if (e && e.name === "NotAllowedError") return Erreur("annule", "Empreinte annulée ou refusée.");
    if (e && e.name === "InvalidStateError") return Erreur("empreinte", "Une passkey du pilotage existe déjà sur cet appareil pour ce coffre.");
    return Erreur("empreinte", "Empreinte impossible : " + (e && e.name ? e.name : "erreur") + (e && e.message ? " — " + e.message : ""));
  }

  // Crée une passkey sur cet appareil et ajoute son enveloppe → { coffre, credId }.
  async function ajouterEmpreinte(coffre, s, o) {
    o = o || {};
    if (!s || !s.brut) throw Erreur("rouvrir", "Déverrouille d'abord le coffre par la phrase secrète pour ajouter une empreinte.");
    var c = copie(lire(coffre)), w = webauthn(o), sel = hasard(32), appareil = String(o.appareil || "appareil").slice(0, 40);
    var deja = c.enveloppes.filter(function (e) { return e.type === "empreinte"; }).map(function (e) { return { type: "public-key", id: deB64url(e.credId) }; });
    var cred, prf;
    try {
      cred = await w.create({ publicKey: {
        rp: { name: "Pilotage de classe" },
        user: { id: hasard(16), name: "pilotage-" + appareil, displayName: "Pilotage · données des élèves (" + appareil + ")" },
        challenge: hasard(32),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        excludeCredentials: deja, timeout: 120000,
        extensions: { prf: { eval: { first: sel } } }
      } });
      prf = secretPrf(cred);
      if (!prf.secret) {
        if (!prf.active) throw nonPrf();
        // Android (et d'autres) n'évaluent PRF qu'au déverrouillage : une deuxième demande d'empreinte.
        var a = await w.get({ publicKey: { challenge: hasard(32), timeout: 120000, userVerification: "required",
          allowCredentials: [{ type: "public-key", id: cred.rawId }], extensions: { prf: { eval: { first: sel } } } } });
        prf = secretPrf(a);
        if (!prf.secret) throw nonPrf();
      }
    } catch (e) { throw refus(e); }
    var env = { id: ident(6), type: "empreinte", appareil: appareil, credId: b64url(cred.rawId), sel: b64(sel), cree: maintenant() };
    Object.assign(env, await fermer(await clePrf(prf.secret, sel), s.brut, adEnveloppe(c, env)));
    prf.secret.fill(0);
    c.enveloppes.push(env);
    return { coffre: c, credId: env.credId };
  }

  // Demande l'empreinte (une passkey de ce coffre) → session. o.credId : celle de cet appareil, si on la connaît.
  async function ouvrirParEmpreinte(coffre, o) {
    o = o || {};
    coffre = lire(coffre);
    var envs = coffre.enveloppes.filter(function (e) { return e.type === "empreinte" && (!o.credId || e.credId === o.credId); });
    if (!envs.length) throw Erreur("empreinte", "Aucune empreinte enregistrée pour ce coffre" + (o.credId ? " sur cet appareil" : "") + ".");
    var w = webauthn(o), parCred = {};
    envs.forEach(function (e) { parCred[e.credId] = { first: deB64(e.sel) }; });
    var a;
    try {
      a = await w.get({ publicKey: { challenge: hasard(32), timeout: 120000, userVerification: "required",
        allowCredentials: envs.map(function (e) { return { type: "public-key", id: deB64url(e.credId) }; }),
        extensions: { prf: { evalByCredential: parCred } } } });
    } catch (e) { throw refus(e); }
    var id = b64url(a.rawId), env = envs.filter(function (e) { return e.credId === id; })[0], prf = secretPrf(a);
    if (!env) throw Erreur("empreinte", "Passkey inconnue de ce coffre.");
    if (!prf.secret) throw nonPrf();
    var brut = await ouvrirEnv(await clePrf(prf.secret, deB64(env.sel)), env, adEnveloppe(coffre, env));
    prf.secret.fill(0);
    if (!brut) throw Erreur("empreinte", "L'empreinte ne déverrouille pas ce coffre (passkey recréée ?) : utilise la phrase secrète, puis réenregistre l'empreinte.");
    var s = await session(coffre, brut, "empreinte");
    s.credId = id;
    return s;
  }

  // Retire une enveloppe d'empreinte (jamais la phrase) → nouveau coffre. La passkey reste dans l'appareil : la supprimer
  // dans le gestionnaire de mots de passe si on le souhaite.
  function retirerEnveloppe(coffre, idEnv) {
    var c = copie(lire(coffre)), e = c.enveloppes.filter(function (x) { return x.id === idEnv; })[0];
    if (!e) throw Erreur("absent", "Enveloppe introuvable.");
    if (e.type === "phrase") throw Erreur("phrase", "La phrase secrète ne se retire pas : c'est le secours de toutes les empreintes.");
    c.enveloppes = c.enveloppes.filter(function (x) { return x.id !== idEnv; });
    return c;
  }
  // Fusion après conflit d'écriture : le coffre du dépôt + les enveloppes d'empreinte ajoutées ici.
  function fusionner(depot, local) {
    var d = copie(lire(depot)), l = lire(local);
    if (d.id !== l.id) throw Erreur("coffre", "Deux coffres différents : rien n'est fusionné.");
    var connus = {}; d.enveloppes.forEach(function (e) { connus[e.id] = 1; });
    l.enveloppes.forEach(function (e) { if (e.type === "empreinte" && !connus[e.id]) d.enveloppes.push(e); });
    return d;
  }

  /* ---------- fichiers chiffrés ---------- */
  function adFichier(idCoffre, chemin) { return enc([FORMAT_CHIFFRE, idCoffre, chemin].join("|")); }
  async function chiffrer(s, chemin, objet) {
    if (!s || !s.cle) throw Erreur("verrouille", "Coffre verrouillé.");
    var iv = hasard(12);
    var ct = await C().subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: adFichier(s.coffre, chemin) }, s.cle, enc(JSON.stringify(objet)));
    return JSON.stringify({ format: FORMAT_CHIFFRE, coffre: s.coffre, chemin: chemin, iv: b64(iv), ct: b64(ct) }) + "\n";
  }
  async function dechiffrer(s, chemin, t) {
    if (!s || !s.cle) throw Erreur("verrouille", "Coffre verrouillé.");
    var f = null;
    try { f = typeof t === "string" ? JSON.parse(t) : t; } catch (e) { f = null; }
    if (!f || f.format !== FORMAT_CHIFFRE || typeof f.iv !== "string" || typeof f.ct !== "string") throw Erreur("format", "« " + chemin + " » n'est pas un fichier chiffré du pilotage.");
    if (f.coffre !== s.coffre) throw Erreur("coffre", "« " + chemin + " » a été chiffré avec un autre coffre.");
    try {
      var clair = await C().subtle.decrypt({ name: "AES-GCM", iv: deB64(f.iv), additionalData: adFichier(s.coffre, chemin) }, s.cle, deB64(f.ct));
      return JSON.parse(new TextDecoder().decode(clair));
    } catch (e) { throw Erreur("abime", "« " + chemin + " » ne se déchiffre pas (fichier abîmé, déplacé ou modifié)."); }
  }

  /* ---------- rester déverrouillé sur cet appareil (IndexedDB, clé non exportable) ---------- */
  function idb() {
    var I = racine.indexedDB;
    if (!I) return Promise.resolve(null);
    return new Promise(function (ok) {
      var r;
      try { r = I.open(BASE_IDB, 1); } catch (e) { return ok(null); }
      r.onupgradeneeded = function () { r.result.createObjectStore(MAGASIN); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { ok(null); };
    });
  }
  function tx(db, mode, f) {
    return new Promise(function (ok) {
      try {
        var t = db.transaction(MAGASIN, mode), st = t.objectStore(MAGASIN), r = f(st);
        t.oncomplete = function () { ok(r && "result" in r ? r.result : true); };
        t.onerror = t.onabort = function () { ok(null); };
      } catch (e) { ok(null); }
    });
  }
  async function memoriser(s, jusque) {
    var db = await idb(); if (!db) return false;
    var r = await tx(db, "readwrite", function (st) { return st.put({ coffre: s.coffre, cle: s.cle, par: s.par, credId: s.credId || null, jusque: +jusque }, s.coffre); });
    db.close(); return r !== null;
  }
  async function reprendre(idCoffre) {
    var db = await idb(); if (!db) return null;
    var v = await tx(db, "readonly", function (st) { return st.get(idCoffre); });
    db.close();
    if (!v || !v.cle || !(v.jusque > Date.now())) { if (v) await oublier(idCoffre); return null; }
    return { coffre: v.coffre, cle: v.cle, brut: null, par: v.par, credId: v.credId, jusque: v.jusque };
  }
  async function oublier(idCoffre) {
    var db = await idb(); if (!db) return;
    await tx(db, "readwrite", function (st) { return idCoffre ? st.delete(idCoffre) : st.clear(); });
    db.close();
  }
  // Temps scolaire : on reste déverrouillé de 8 h à 16 h (heure locale). Fin de la plage du jour, en millisecondes,
  // ou null en dehors (avant 8 h ou après 16 h : la clé ne vit qu'en mémoire de la page).
  var DEBUT_SCOLAIRE = 8, FIN_SCOLAIRE = 16;
  function finScolaire(d) {
    d = d ? new Date(d) : new Date();
    var h = d.getHours();
    if (h < DEBUT_SCOLAIRE || h >= FIN_SCOLAIRE) return null;
    d.setHours(FIN_SCOLAIRE, 0, 0, 0); return d.getTime();
  }

  return {
    FORMAT: FORMAT, FORMAT_CHIFFRE: FORMAT_CHIFFRE, CHEMIN: CHEMIN_COFFRE, ITERATIONS: ITERATIONS, MIN_PHRASE: MIN_PHRASE,
    lire: lire, texte: texte, creer: creer, ouvrirParPhrase: ouvrirParPhrase, changerPhrase: changerPhrase,
    ajouterEmpreinte: ajouterEmpreinte, ouvrirParEmpreinte: ouvrirParEmpreinte, retirerEnveloppe: retirerEnveloppe, fusionner: fusionner,
    chiffrer: chiffrer, dechiffrer: dechiffrer, oublierOctets: oublierOctets,
    memoriser: memoriser, reprendre: reprendre, oublier: oublier, finScolaire: finScolaire,
    _b64url: b64url, _deB64url: deB64url
  };
});
