/**
 * Calcul du prix de livraison Bodemer.
 *
 * Module pur : aucune entrée-sortie, aucun Express, aucun accès réseau. Il
 * ne dépend que de la configuration (config/tarifs.json), ce qui le rend
 * réutilisable tel quel pour un futur écran commercial dans l'application.
 *
 * La grille est celle du Groupe Bodemer. Elle n'a rien en commun avec celle
 * de Livr'Auto (Interenchères) et ne doit pas être confondue avec elle.
 *
 * Règles :
 *  - le tarif au km s'applique à TOUTE la distance, déjà arrondie au km
 *    supérieur par l'appelant ;
 *  - un prix inconnu (`null`) n'est jamais deviné : la ligne est « sur
 *    devis » et le total précise ce qu'il ne comprend pas ;
 *  - au-delà de la dernière tranche, toute la livraison est sur devis.
 */

const FORMULES = ["A", "B"];

/** Arrondi au centime, insensible aux erreurs de virgule flottante. */
const arrondir = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

class ErreurPrix extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ErreurPrix";
    this.code = code;
  }
}

const estNombre = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

function validerPrixLigne(prix, nom) {
  if (prix === null) return;
  const ok =
    prix &&
    ((["forfait", "par_km"].includes(prix.type) && estNombre(prix.ht)) ||
      (prix.type === "pourcentage" && estNombre(prix.pct)));
  if (!ok) throw new Error(`Configuration invalide : prix de « ${nom} ».`);
}

/** Refuse au démarrage une configuration incohérente plutôt qu'un prix faux. */
function validerConfig(cfg) {
  if (!(cfg.tva >= 0 && cfg.tva < 1)) throw new Error("Configuration : tva.");
  if (!FORMULES.includes(cfg.formule_affichee)) {
    throw new Error("Configuration : formule_affichee doit être A ou B.");
  }
  if (!Array.isArray(cfg.tranches) || cfg.tranches.length === 0) {
    throw new Error("Configuration : aucune tranche.");
  }

  let precedent = 0;
  for (const t of cfg.tranches) {
    if (!(t.jusqua_km > precedent)) {
      throw new Error("Configuration : tranches non croissantes.");
    }
    precedent = t.jusqua_km;
    const tarif = t.forfait || t.prix_km;
    if (!!t.forfait === !!t.prix_km) {
      throw new Error(
        `Configuration : la tranche ${t.jusqua_km} km doit avoir un forfait OU un prix_km.`,
      );
    }
    for (const f of FORMULES) {
      if (!estNombre(tarif[f])) {
        throw new Error(`Configuration : tranche ${t.jusqua_km} km, formule ${f}.`);
      }
    }
  }

  const codesSocle = new Set();
  for (const l of cfg.socle) {
    if (codesSocle.has(l.code)) throw new Error(`Code en double : ${l.code}`);
    codesSocle.add(l.code);
    validerPrixLigne(l.prix, l.code);
  }
  const codesOptions = new Set();
  for (const o of cfg.options) {
    if (codesOptions.has(o.code) || codesSocle.has(o.code)) {
      throw new Error(`Code en double : ${o.code}`);
    }
    codesOptions.add(o.code);
    validerPrixLigne(o.prix, o.code);
    for (const r of o.remplace || []) {
      if (!codesSocle.has(r)) {
        throw new Error(`Configuration : « ${o.code} » remplace un code inconnu (${r}).`);
      }
    }
  }
  return cfg;
}

const configParDefaut = () => validerConfig(require("./config/tarifs.json"));

const tarifDeTranche = (tranche, formule, km) =>
  tranche.forfait ? tranche.forfait[formule] : tranche.prix_km[formule] * km;

/**
 * Prix HT de la livraison seule (sans socle ni options).
 * @returns {number|null} null si la distance dépasse la grille (sur devis)
 */
function prixTransport(km, formule, cfg = configParDefaut()) {
  const i = cfg.tranches.findIndex((t) => km <= t.jusqua_km);
  if (i === -1) return null;

  let prix = tarifDeTranche(cfg.tranches[i], formule, km);
  if (cfg.plancher_tranche && i > 0) {
    const precedente = cfg.tranches[i - 1];
    prix = Math.max(
      prix,
      tarifDeTranche(precedente, formule, precedente.jusqua_km),
    );
  }
  return arrondir(prix);
}

function montantLigne(prix, { km, transportHt }) {
  if (prix === null) return null;
  if (prix.type === "forfait") return prix.ht;
  if (prix.type === "par_km") return arrondir(prix.ht * km);
  return arrondir((transportHt * prix.pct) / 100);
}

/** Options exposées au navigateur : jamais de prix, seulement de quoi les afficher. */
function optionsPubliques(cfg = configParDefaut()) {
  return cfg.options.map(({ code, libelle, description }) => ({
    code,
    libelle,
    description,
  }));
}

/**
 * @param {object} p
 * @param {number} p.km distance routière, entière (arrondie au km supérieur)
 * @param {string[]} [p.options] codes des options cochées
 * @param {"A"|"B"} [p.formule] formule tarifaire (A par défaut)
 * @param {object} [p.config]
 */
function calculerEstimation({ km, options = [], formule, config } = {}) {
  const cfg = config || configParDefaut();
  const f = formule || cfg.formule_affichee;

  if (!FORMULES.includes(f)) throw new ErreurPrix("formule_inconnue", "Formule inconnue.");
  if (!Number.isInteger(km) || km < 0) {
    throw new ErreurPrix("distance_invalide", "Distance invalide.");
  }

  const choisies = new Set(options);
  const connues = new Set(cfg.options.map((o) => o.code));
  for (const code of choisies) {
    if (!connues.has(code)) {
      throw new ErreurPrix("option_inconnue", `Option inconnue : ${code}`);
    }
  }

  const base = {
    distance_km: km,
    inclus: cfg.inclus,
  };

  const transportHt = prixTransport(km, f, cfg);
  if (transportHt === null) {
    return {
      ...base,
      sur_devis_global: true,
      motif: "distance_superieure_grille",
      lignes: [],
      sur_devis: [],
      total_ht: null,
      total_ttc: null,
      complet: false,
    };
  }

  const ligne = (code, libelle, categorie, ht) => ({
    code,
    libelle,
    categorie,
    prix_ht: ht,
    prix_ttc: arrondir(ht * (1 + cfg.tva)),
  });

  const lignes = [ligne("livraison", `Livraison à domicile (${km} km)`, "livraison", transportHt)];
  const surDevis = [];

  const remplacees = new Set(
    cfg.options
      .filter((o) => choisies.has(o.code))
      .flatMap((o) => o.remplace || []),
  );

  const contexte = { km, transportHt };
  for (const l of cfg.socle) {
    if (remplacees.has(l.code)) continue;
    const ht = montantLigne(l.prix, contexte);
    if (ht === null) surDevis.push({ code: l.code, libelle: l.libelle });
    else lignes.push(ligne(l.code, l.libelle, "socle", ht));
  }
  for (const o of cfg.options) {
    if (!choisies.has(o.code)) continue;
    const ht = montantLigne(o.prix, contexte);
    if (ht === null) surDevis.push({ code: o.code, libelle: o.libelle });
    else lignes.push(ligne(o.code, o.libelle, "option", ht));
  }

  // Le total TTC est la somme des lignes affichées : ce que le client
  // additionne à l'écran doit tomber juste, au centime.
  return {
    ...base,
    sur_devis_global: false,
    motif: null,
    lignes,
    sur_devis: surDevis,
    total_ht: arrondir(lignes.reduce((s, l) => s + l.prix_ht, 0)),
    total_ttc: arrondir(lignes.reduce((s, l) => s + l.prix_ttc, 0)),
    complet: surDevis.length === 0,
  };
}

module.exports = {
  calculerEstimation,
  prixTransport,
  optionsPubliques,
  validerConfig,
  configParDefaut,
  ErreurPrix,
  FORMULES,
};
