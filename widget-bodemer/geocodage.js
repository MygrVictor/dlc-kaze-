/**
 * Géocodage par la Base Adresse Nationale, côté serveur.
 *
 * Les coordonnées ne viennent jamais du navigateur : un visiteur pourrait
 * les modifier pour payer moins. Il envoie une adresse en texte, le serveur
 * la géocode lui-même.
 */
const URL_BAN = "https://api-adresse.data.gouv.fr/search/";
const DELAI_MS = 5000;
const SCORE_MINIMAL = 0.5;

// Une livraison à domicile vise une rue ou un lieu-dit : le centre d'une
// commune n'est pas une adresse et fausserait la distance de plusieurs km.
const TYPES_LIVRAISON = new Set(["housenumber", "street", "locality"]);

class ErreurGeocodage extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ErreurGeocodage";
    this.code = code;
  }
}

/**
 * @param {string} adresse
 * @param {{fetchImpl?: Function, exigerRue?: boolean}} [opts]
 * @returns {Promise<{lat:number,lng:number,label:string,codePostal:string}|null>}
 *   null si l'adresse est introuvable ou trop vague
 * @throws {ErreurGeocodage} GEOCODAGE_INDISPONIBLE
 */
async function geocoder(adresse, { fetchImpl = fetch, exigerRue = true } = {}) {
  let res;
  try {
    res = await fetchImpl(`${URL_BAN}?limit=1&q=${encodeURIComponent(adresse)}`, {
      signal: AbortSignal.timeout(DELAI_MS),
    });
  } catch (err) {
    throw new ErreurGeocodage("GEOCODAGE_INDISPONIBLE", `BAN injoignable : ${err.name}`);
  }
  if (!res.ok) {
    throw new ErreurGeocodage("GEOCODAGE_INDISPONIBLE", `BAN HTTP ${res.status}`);
  }

  const data = await res.json().catch(() => null);
  const f = data?.features?.[0];
  const p = f?.properties;
  const [lng, lat] = f?.geometry?.coordinates || [];

  if (!p || typeof lat !== "number" || typeof lng !== "number") return null;
  if (typeof p.score === "number" && p.score < SCORE_MINIMAL) return null;
  if (exigerRue && !TYPES_LIVRAISON.has(p.type)) return null;

  return { lat, lng, label: String(p.label || ""), codePostal: String(p.postcode || "") };
}

/**
 * La Corse (20xxx) et l'outre-mer (97x, 98x) sont hors de la grille.
 * @returns {"corse"|"outre_mer"|null}
 */
function horsZone(codePostal) {
  if (/^20\d{3}$/.test(codePostal)) return "corse";
  if (/^9[78]\d{3}$/.test(codePostal)) return "outre_mer";
  return null;
}

module.exports = { geocoder, horsZone, ErreurGeocodage };
