/**
 * Distance routière entre deux points, par OpenRouteService.
 *
 * Contrairement à Livr'Auto, il n'y a AUCUN repli à vol d'oiseau : le prix
 * annoncé à un client de concession s'appuie sur ce chiffre, et une
 * estimation silencieusement fausse est pire qu'un refus clair. Si ORS ne
 * répond pas, l'erreur remonte et le widget invite à réessayer.
 *
 * Adresse : l'ancienne (api.openrouteservice.org) est coupée depuis le
 * 24/11/2026 (HTTP 410). On utilise la nouvelle, la même que l'application
 * (services/itineraire.service.js), avec la même clé.
 *
 * La distance est arrondie au kilomètre SUPÉRIEUR.
 */
const ORS_URL =
  process.env.ORS_URL ||
  "https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson";
const DELAI_MS = 6000;
const CACHE_MAX = 2000;
const CACHE_TTL_MS = 7 * 24 * 3600 * 1000;

// Un trajet identique (à ~10 m près) n'est demandé qu'une fois : l'offre
// gratuite d'ORS est limitée à 2 000 itinéraires par jour.
const cache = new Map();

class ErreurDistance extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ErreurDistance";
    this.code = code;
  }
}

const cleCache = (a, b) =>
  [a.lat, a.lng, b.lat, b.lng].map((n) => n.toFixed(4)).join(",");

/** Kilomètres entiers, arrondis au supérieur (une tolérance absorbe les flottants). */
const kmSuperieur = (metres) => Math.max(1, Math.ceil(metres / 1000 - 1e-9));

/**
 * @returns {Promise<number>} distance en km entiers
 * @throws {ErreurDistance} DISTANCE_INDISPONIBLE | ADRESSE_NON_ROUTABLE
 */
async function distanceRoutiereKm(from, to, { fetchImpl = fetch, apiKey } = {}) {
  const cle = apiKey ?? process.env.ORS_API_KEY;
  if (!cle) {
    throw new ErreurDistance("DISTANCE_INDISPONIBLE", "Clé OpenRouteService absente.");
  }

  const k = cleCache(from, to);
  const enCache = cache.get(k);
  if (enCache && enCache.expire > Date.now()) return enCache.km;

  let res;
  try {
    res = await fetchImpl(ORS_URL, {
      method: "POST",
      headers: {
        // En en-tête : la clé n'apparaît jamais dans une URL ni un journal.
        Authorization: cle,
        "Content-Type": "application/json",
        Accept: "application/geo+json, application/json",
      },
      body: JSON.stringify({
        coordinates: [
          [from.lng, from.lat],
          [to.lng, to.lat],
        ],
        // Rayon de recherche d'une route autour de chaque point : une
        // maison ou un lieu-dit en retrait reste routable.
        radiuses: [1500, 1500],
        instructions: false,
      }),
      signal: AbortSignal.timeout(DELAI_MS),
    });
  } catch (err) {
    throw new ErreurDistance("DISTANCE_INDISPONIBLE", `ORS injoignable : ${err.name}`);
  }

  const data = await res.json().catch(() => ({}));

  if (res.status === 404) {
    // Aucun point routable à proximité de l'adresse (code ORS 2010).
    throw new ErreurDistance("ADRESSE_NON_ROUTABLE", "Aucune route à proximité.");
  }
  if (!res.ok) {
    throw new ErreurDistance("DISTANCE_INDISPONIBLE", `ORS HTTP ${res.status}`);
  }

  const metres = data?.features?.[0]?.properties?.summary?.distance;
  if (!Number.isFinite(metres)) {
    throw new ErreurDistance("DISTANCE_INDISPONIBLE", "Réponse ORS sans distance.");
  }

  const km = kmSuperieur(metres);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(k, { km, expire: Date.now() + CACHE_TTL_MS });
  return km;
}

module.exports = { distanceRoutiereKm, kmSuperieur, ErreurDistance, _cache: cache };
