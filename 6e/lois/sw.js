/* sw.js — GÉNÉRÉ par typweb : NE PAS ÉDITER. Mode hors-ligne du site.
   - pages (HTML) : réseau d'abord (toujours la dernière version), sinon copie
     gardée ; toutes les pages sont mises de côté à la première visite ;
   - le reste (scripts, styles, figures, polices, MathJax) : copie gardée,
     rafraîchie en arrière-plan. Les PDF ne sont pas mis de côté (trop lourds). */
var VERSION = "3868a6a505";
// un cache par cours (tous les cours partagent le même domaine) : chaque cours ne vide que les siens
var PREFIXE = "typweb-lois-";
var CACHE = PREFIXE + VERSION;
var PAGES = ["./", "index.html", "index.json", "autoeval.html", "ch1-variables-aleatoires/1-variable-aleatoire-et-loi-finie.html", "ch1-variables-aleatoires/2-fonction-de-repartition.html", "ch1-variables-aleatoires/3-esperance-mathematique.html", "ch1-variables-aleatoires/4-variance-et-ecart-type.html", "ch1-variables-aleatoires/5-loi-uniforme-le-de.html", "ch1-variables-aleatoires/index.html", "ch2-loi-binomiale/1-epreuve-et-schema-de-bernoulli.html", "ch2-loi-binomiale/2-la-loi-binomiale.html", "ch2-loi-binomiale/3-calculer-au-moins-un-table.html", "ch2-loi-binomiale/4-esperance-et-ecart-type-dune.html", "ch2-loi-binomiale/5-reconnaitre-une-loi-binomiale-problemes.html", "ch2-loi-binomiale/6-pour-aller-plus-loin-depassement.html", "ch2-loi-binomiale/index.html", "ch3-lois-continues-a-den/1-des-batonnets-a-la-courbe.html", "ch3-lois-continues-a-den/2-fonction-de-repartition-puis-loi.html", "ch3-lois-continues-a-den/3-la-loi-normale-n-mu.html", "ch3-lois-continues-a-den/4-la-loi-normale-centree-reduite.html", "ch3-lois-continues-a-den/5-standardiser.html", "ch3-lois-continues-a-den/6-probleme-inverse.html", "ch3-lois-continues-a-den/7-problemes.html", "ch3-lois-continues-a-den/index.html", "essentiel.html", "mode-emploi.html", "nouveautes.html", "objectifs.html", "sources.html"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(PAGES.map(function (p) {
      return c.add(new Request(p, { cache: "reload" })).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf(PREFIXE) === 0 && k !== CACHE; })
                         .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function garder(req, rep) {
  if (rep && (rep.ok || rep.type === "opaque")) {
    var copie = rep.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copie); });
  }
  return rep;
}
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (/\.pdf$/i.test(url.pathname)) return;
  // pages, index.json et tous les scripts du site (js/*.js, js/*.css) : réseau d'abord,
  // copie si hors ligne (sinon, après une publication, la tablette garderait une visite l'ancien écran de vote)
  var page = req.mode === "navigate" || (req.headers.get("accept") || "").indexOf("text/html") >= 0
             || /(\.json|\/js\/[\w.-]+\.(js|css))$/.test(url.pathname);
  if (page) {
    e.respondWith(fetch(req).then(function (r) { return garder(req, r); }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (r) {
        return r || caches.match(new URL("index.html", self.registration.scope).href);
      });
    }));
    return;
  }
  if (url.origin !== location.origin && !/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|fonts\.(googleapis|gstatic)\.com/.test(url.host)) return;
  e.respondWith(caches.match(req).then(function (enCache) {
    var reseau = fetch(req).then(function (r) { return garder(req, r); }).catch(function () { return enCache; });
    return enCache || reseau;
  }));
});
