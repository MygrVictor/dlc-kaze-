/**
 * Simulateur de livraison Bodemer — routeur Express.
 *
 * Monté AVANT helmet dans l'application (voir server/src/index.js, derrière
 * WIDGET_BODEMER_ENABLED) : la page /widget-bodemer doit pouvoir s'afficher
 * en iframe sur bodemerauto.com, ce que l'en-tête global
 * X-Frame-Options: DENY interdit. Seuls /widget-bodemer et
 * /api/widget-bodemer sont concernés ; le reste du site garde ses règles.
 *
 * Aucune base de données, aucun e-mail, aucun appel à Kaze ou Telegram, et
 * aucune simulation conservée : le serveur calcule un prix et le renvoie.
 *
 * Le navigateur n'envoie que le code du site de départ, l'adresse de
 * livraison et les options. Tout le reste est calculé ici, et la réponse ne
 * contient ni grille, ni tarif au km, ni coût interne.
 */
const path = require("path");
const express = require("express");
const rateLimit = require("express-rate-limit");

const tarifs = require("./prix");
const sitesConfig = require("./config/sites.json");
const origines = require("./config/origines.json");
const { distanceRoutiereKm } = require("./distance");
const { geocoder, horsZone } = require("./geocodage");

const TAILLE_MAX_CORPS = "20kb";
const ADRESSE_MAX = 200;
const OPTIONS_MAX = 20;
const SITES = sitesConfig.sites;

const enProduction = () => process.env.NODE_ENV === "production";

/** Origines autorisées à afficher le widget et à recevoir ses messages. */
function origineAutorisees() {
  const extra = String(process.env.WIDGET_BODEMER_ORIGINES || "")
    .split(",")
    .map((o) => o.trim())
    .filter((o) => /^https?:\/\/[^/\s]+$/.test(o));
  return [...origines.origines, ...extra];
}

function enTeteFrameAncestors() {
  const liste = ["'self'", ...origineAutorisees()];
  if (!enProduction()) liste.push("http://localhost:*", "http://127.0.0.1:*");
  return liste.join(" ");
}

const erreur = (res, status, code, message) =>
  res.status(status).json({ code, error: message });

const estTexte = (v) => typeof v === "string";

/**
 * @param {object} [opts]
 * @param {Function} [opts.fetchImpl] remplace fetch (tests)
 * @param {number} [opts.limite] estimations par fenêtre et par IP (60 par défaut)
 * @param {number} [opts.fenetreMs] durée de la fenêtre (15 min par défaut)
 */
function creerRouteur({ fetchImpl = fetch, limite = 60, fenetreMs = 15 * 60 * 1000 } = {}) {
  const router = express.Router();
  const coordsSites = new Map(); // code → coordonnées, géocodées à la première demande

  // ── Page du widget : seule autorisée en iframe ─────────────
  router.use("/widget-bodemer", (_req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self' data:",
        "connect-src 'self' https://api-adresse.data.gouv.fr",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'none'",
        `frame-ancestors ${enTeteFrameAncestors()}`,
      ].join("; "),
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    next();
  });
  router.use("/widget-bodemer", express.static(path.join(__dirname, "public")));

  // ── API ─────────────────────────────────────────────────────
  router.use("/api/widget-bodemer", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  router.use("/api/widget-bodemer", express.json({ limit: TAILLE_MAX_CORPS }));

  /** Ce dont la page a besoin pour s'afficher : aucun prix, aucune grille. */
  router.get("/api/widget-bodemer/config", (_req, res) => {
    res.json({
      sites: SITES.map(({ code, nom, ville }) => ({ code, nom, ville })),
      options: tarifs.optionsPubliques(),
      inclus: tarifs.configParDefaut().inclus,
      origines: origineAutorisees(),
      dev: !enProduction(),
    });
  });

  const limiteur = rateLimit({
    windowMs: fenetreMs,
    limit: limite,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      code: "trop_de_requetes",
      error: "Trop d'estimations depuis cette connexion. Réessayez dans quelques minutes.",
    },
  });

  async function coordonneesDuSite(site) {
    if (!coordsSites.has(site.code)) {
      const g = await geocoder(site.recherche || site.adresse, { fetchImpl, exigerRue: false });
      if (!g) throw Object.assign(new Error("Site non géocodable."), { code: "SITE_NON_GEOCODABLE" });
      coordsSites.set(site.code, { lat: g.lat, lng: g.lng });
    }
    return coordsSites.get(site.code);
  }

  router.post("/api/widget-bodemer/estimation", limiteur, async (req, res) => {
    const { site: codeSite, adresse, options = [] } = req.body || {};

    // Types stricts : un objet à la place d'un texte est refusé net.
    if (
      !estTexte(codeSite) ||
      !estTexte(adresse) ||
      !Array.isArray(options) ||
      options.length > OPTIONS_MAX ||
      !options.every(estTexte)
    ) {
      return erreur(res, 400, "requete_invalide", "Requête invalide.");
    }

    const site = SITES.find((s) => s.code === codeSite);
    if (!site) return erreur(res, 400, "site_inconnu", "Site de départ inconnu.");

    const adresseSaisie = adresse.trim();
    if (adresseSaisie.length < 5 || adresseSaisie.length > ADRESSE_MAX) {
      return erreur(res, 400, "adresse_invalide", "Indiquez une adresse de livraison complète.");
    }

    const config = tarifs.configParDefaut();
    const connues = new Set(config.options.map((o) => o.code));
    if (!options.every((code) => connues.has(code))) {
      return erreur(res, 400, "option_inconnue", "Option inconnue.");
    }

    try {
      const arrivee = await geocoder(adresseSaisie, { fetchImpl });
      if (!arrivee) {
        return erreur(
          res,
          422,
          "adresse_introuvable",
          "Adresse introuvable. Vérifiez le numéro, la rue et le code postal.",
        );
      }

      const entete = {
        depart: { code: site.code, nom: site.nom, ville: site.ville },
        arrivee: { adresse: arrivee.label },
      };

      const zone = horsZone(arrivee.codePostal);
      if (zone) {
        return res.json({
          ...entete,
          distance_km: null,
          inclus: config.inclus,
          sur_devis_global: true,
          motif: zone,
          lignes: [],
          sur_devis: [],
          total_ht: null,
          total_ttc: null,
          complet: false,
        });
      }

      const depart = await coordonneesDuSite(site);
      const km = await distanceRoutiereKm(depart, arrivee, { fetchImpl });
      const estimation = tarifs.calculerEstimation({ km, options, config });

      return res.json({ ...entete, ...estimation });
    } catch (err) {
      if (err.code === "ADRESSE_NON_ROUTABLE") {
        return erreur(
          res,
          422,
          "adresse_non_routable",
          "Cette adresse n'est pas desservie par la route. Précisez-la ou demandez un devis.",
        );
      }
      if (
        ["DISTANCE_INDISPONIBLE", "GEOCODAGE_INDISPONIBLE", "SITE_NON_GEOCODABLE"].includes(
          err.code,
        )
      ) {
        console.warn(`[widget-bodemer] ${err.code} — ${err.message}`);
        return erreur(
          res,
          503,
          "service_indisponible",
          "Le calcul de la distance est momentanément indisponible. Réessayez dans quelques minutes.",
        );
      }
      console.error("[widget-bodemer] erreur inattendue :", err);
      return erreur(res, 500, "erreur_interne", "Erreur interne du serveur.");
    }
  });

  // JSON mal formé ou corps trop gros : réponse nette, sans trace d'erreur.
  router.use("/api/widget-bodemer", (err, _req, res, next) => {
    if (err.type === "entity.too.large") {
      return erreur(res, 413, "requete_trop_grande", "Requête trop volumineuse.");
    }
    if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
      return erreur(res, 400, "requete_invalide", "Requête invalide.");
    }
    return next(err);
  });

  return router;
}

module.exports = creerRouteur();
module.exports.creerRouteur = creerRouteur;
