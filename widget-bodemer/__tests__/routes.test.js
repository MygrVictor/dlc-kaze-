const fs = require("fs");
const path = require("path");
const express = require("express");
const request = require("supertest");
const { creerRouteur } = require("../routes");
const { _cache } = require("../distance");
const { kmSuperieur } = require("../distance");

const SITE_SG = "renault-saint-gregoire";

const feature = ({ label, type = "housenumber", postcode = "75001", score = 0.9, lng = 2.35, lat = 48.85 }) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [lng, lat] },
  properties: { label, type, postcode, score },
});

const reponse = (corps, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => corps,
});

/**
 * Faux réseau : BAN et ORS. `metres` pilote la distance renvoyée par ORS.
 * Les sites de départ sont reconnus à leur commune ; le reste est une arrivée.
 */
function fauxReseau({ metres = 249_100, arrivee, ors, ban } = {}) {
  const appels = { ban: [], ors: [] };
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes("api-adresse.data.gouv.fr")) {
      const q = decodeURIComponent(u.split("q=")[1]);
      appels.ban.push(q);
      if (ban) return ban(q);
      if (/Saint-Grégoire/.test(q)) {
        return reponse({ features: [feature({ label: "La Brosse 35760 Saint-Grégoire", type: "locality", postcode: "35760", lng: -1.69, lat: 48.14 })] });
      }
      if (/Bruz/.test(q)) {
        return reponse({ features: [feature({ label: "35170 Bruz", type: "municipality", postcode: "35170", lng: -1.75, lat: 48.02 })] });
      }
      return reponse({ features: [arrivee || feature({ label: "10 Rue de Rivoli 75001 Paris" })] });
    }
    if (u.includes("heigit")) {
      appels.ors.push({ url: u, init });
      if (ors) return ors();
      return reponse({ features: [{ properties: { summary: { distance: metres } } }] });
    }
    throw new Error(`appel réseau inattendu : ${u}`);
  };
  return { fetchImpl, appels };
}

function appli(opts = {}) {
  const reseau = fauxReseau(opts);
  const app = express();
  app.use(creerRouteur({ fetchImpl: reseau.fetchImpl, limite: opts.limite }));
  return { app, ...reseau };
}

const estimer = (app, corps) =>
  request(app).post("/api/widget-bodemer/estimation").set("Content-Type", "application/json").send(corps);

beforeEach(() => {
  _cache.clear();
  process.env.ORS_API_KEY = "cle-de-test";
});
afterAll(() => {
  delete process.env.ORS_API_KEY;
});

describe("POST /estimation — cas nominal", () => {
  it("250 km, formule A, nettoyage : 295 € HT, 354 € TTC", async () => {
    const { app } = appli({ metres: 250_000 });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris", options: [] });

    expect(res.status).toBe(200);
    expect(res.body.distance_km).toBe(250);
    expect(res.body.total_ht).toBe(295);
    expect(res.body.total_ttc).toBe(354);
    expect(res.body.complet).toBe(true);
    expect(res.body.depart).toEqual({ code: SITE_SG, nom: "Renault Saint-Grégoire", ville: "Saint-Grégoire (35)" });
    expect(res.body.arrivee.adresse).toBe("10 Rue de Rivoli 75001 Paris");
  });

  it("les options sont facultatives", async () => {
    const { app } = appli({ metres: 80_000 });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" });
    expect(res.status).toBe(200);
    expect(res.body.total_ht).toBe(195);
  });

  it("une option sans prix passe sur devis et le dit", async () => {
    const { app } = appli({ metres: 250_000 });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris", options: ["livraison_express", "recharge_electrique"] });
    expect(res.status).toBe(200);
    expect(res.body.complet).toBe(false);
    expect(res.body.sur_devis.map((o) => o.code)).toEqual(["livraison_express", "recharge_electrique"]);
    expect(res.body.total_ttc).toBe(354);
  });

  it("le site Bruz est utilisable", async () => {
    const { app } = appli({ metres: 120_000 });
    const res = await estimer(app, { site: "bruz-cap", adresse: "10 rue de Rivoli, Paris" });
    expect(res.status).toBe(200);
    expect(res.body.depart.code).toBe("bruz-cap");
    expect(res.body.total_ht).toBe(245);
  });

  it("appelle ORS à la nouvelle adresse, avec la clé en en-tête", async () => {
    const { app, appels } = appli({ metres: 250_000 });
    await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" });
    expect(appels.ors).toHaveLength(1);
    expect(appels.ors[0].url).toContain("api.heigit.org");
    expect(appels.ors[0].url).not.toContain("api.openrouteservice.org");
    expect(appels.ors[0].url).not.toContain("cle-de-test");
    expect(appels.ors[0].init.headers.Authorization).toBe("cle-de-test");
  });

  it("le même trajet n'est demandé qu'une fois à ORS", async () => {
    const { app, appels } = appli({ metres: 250_000 });
    await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" });
    await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris", options: ["livraison_express"] });
    expect(appels.ors).toHaveLength(1);
  });
});

describe("arrondi du kilométrage au supérieur", () => {
  it.each([
    [249_001, 250],
    [250_000, 250],
    [250_001, 251],
    [299_990, 300],
    [300_100, 301],
    [100_000, 100],
    [100_050, 101],
    [10, 1],
  ])("%i m → %i km", (metres, km) => {
    expect(kmSuperieur(metres)).toBe(km);
  });

  it("100,05 km est facturé dans la tranche 101-200", async () => {
    const { app } = appli({ metres: 100_050 });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" });
    expect(res.body.distance_km).toBe(101);
    expect(res.body.lignes[0].prix_ht).toBe(230);
  });
});

describe("POST /estimation — hors zone et sur devis", () => {
  it("Corse : sur devis, sans calcul de distance", async () => {
    const { app, appels } = appli({
      arrivee: feature({ label: "1 Rue Fesch 20000 Ajaccio", postcode: "20000" }),
    });
    const res = await estimer(app, { site: SITE_SG, adresse: "1 rue Fesch, Ajaccio" });
    expect(res.status).toBe(200);
    expect(res.body.sur_devis_global).toBe(true);
    expect(res.body.motif).toBe("corse");
    expect(res.body.total_ttc).toBeNull();
    expect(appels.ors).toHaveLength(0);
  });

  it("outre-mer : sur devis", async () => {
    const { app } = appli({ arrivee: feature({ label: "1 Rue X 97400 Saint-Denis", postcode: "97400" }) });
    const res = await estimer(app, { site: SITE_SG, adresse: "1 rue X, Saint-Denis" });
    expect(res.body.sur_devis_global).toBe(true);
    expect(res.body.motif).toBe("outre_mer");
  });

  it("plus de 1 000 km : sur devis, la distance est indiquée", async () => {
    const { app } = appli({ metres: 1_000_001 });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" });
    expect(res.status).toBe(200);
    expect(res.body.distance_km).toBe(1001);
    expect(res.body.sur_devis_global).toBe(true);
    expect(res.body.total_ttc).toBeNull();
  });

  it("exactement 1 000 km : encore dans la grille", async () => {
    const { app } = appli({ metres: 1_000_000 });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" });
    expect(res.body.sur_devis_global).toBe(false);
    expect(res.body.lignes[0].prix_ht).toBe(860);
  });
});

describe("POST /estimation — erreurs", () => {
  it("site inconnu → 400", async () => {
    const { app } = appli();
    const res = await estimer(app, { site: "inconnu", adresse: "10 rue de Rivoli, Paris" });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("site_inconnu");
  });

  it("option inconnue → 400", async () => {
    const { app } = appli();
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris", options: ["remise_90"] });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("option_inconnue");
  });

  it.each([
    ["adresse objet", { site: SITE_SG, adresse: { $ne: null } }],
    ["adresse tableau", { site: SITE_SG, adresse: ["a", "b"] }],
    ["adresse nombre", { site: SITE_SG, adresse: 12345678 }],
    ["site objet", { site: { $ne: null }, adresse: "10 rue de Rivoli, Paris" }],
    ["site absent", { adresse: "10 rue de Rivoli, Paris" }],
    ["options non tableau", { site: SITE_SG, adresse: "10 rue de Rivoli, Paris", options: "livraison_express" }],
    ["options contenant un objet", { site: SITE_SG, adresse: "10 rue de Rivoli, Paris", options: [{}] }],
    ["trop d'options", { site: SITE_SG, adresse: "10 rue de Rivoli, Paris", options: Array(21).fill("livraison_express") }],
  ])("types invalides (%s) → 400 sans appel réseau", async (_nom, corps) => {
    const { app, appels } = appli();
    const res = await estimer(app, corps);
    expect(res.status).toBe(400);
    expect(appels.ban).toHaveLength(0);
    expect(appels.ors).toHaveLength(0);
  });

  it("corps absent ou JSON mal formé → 400", async () => {
    const { app } = appli();
    const vide = await request(app).post("/api/widget-bodemer/estimation").send();
    expect(vide.status).toBe(400);
    const casse = await request(app)
      .post("/api/widget-bodemer/estimation")
      .set("Content-Type", "application/json")
      .send("{pas du json");
    expect(casse.status).toBe(400);
    expect(casse.body.code).toBe("requete_invalide");
  });

  it("corps trop volumineux → 413", async () => {
    const { app } = appli();
    const res = await estimer(app, { site: SITE_SG, adresse: "x".repeat(30_000) });
    expect(res.status).toBe(413);
  });

  it("adresse trop courte ou trop longue → 400", async () => {
    const { app } = appli();
    expect((await estimer(app, { site: SITE_SG, adresse: "ab" })).status).toBe(400);
    expect((await estimer(app, { site: SITE_SG, adresse: "x".repeat(201) })).status).toBe(400);
  });

  it("adresse introuvable → 422", async () => {
    const { app } = appli({ arrivee: undefined, ban: async (q) => (/Saint-Grégoire/.test(q) ? reponse({ features: [feature({ label: "La Brosse", type: "locality", postcode: "35760" })] }) : reponse({ features: [] })) });
    const res = await estimer(app, { site: SITE_SG, adresse: "zzzz qqqq introuvable" });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("adresse_introuvable");
  });

  it("correspondance trop vague (score faible) → 422", async () => {
    const { app } = appli({ arrivee: feature({ label: "Quelque part", score: 0.2 }) });
    const res = await estimer(app, { site: SITE_SG, adresse: "n'importe quoi 12345" });
    expect(res.status).toBe(422);
  });

  it("une simple commune n'est pas une adresse de livraison → 422", async () => {
    const { app } = appli({ arrivee: feature({ label: "Paris", type: "municipality" }) });
    const res = await estimer(app, { site: SITE_SG, adresse: "Paris" });
    expect(res.status).toBe(422);
  });

  it("aucune route près de l'adresse → 422", async () => {
    const { app } = appli({ ors: () => reponse({ error: { code: 2010 } }, 404) });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("adresse_non_routable");
  });
});

describe("ORS indisponible : aucun prix inventé", () => {
  const attendreRefus = (res) => {
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("service_indisponible");
    expect(res.body).not.toHaveProperty("total_ttc");
    expect(res.body).not.toHaveProperty("lignes");
  };

  beforeEach(() => jest.spyOn(console, "warn").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("erreur 500 d'ORS → 503", async () => {
    const { app } = appli({ ors: () => reponse({}, 500) });
    attendreRefus(await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" }));
  });

  it("ancienne adresse coupée (410) → 503, pas d'estimation à vol d'oiseau", async () => {
    const { app } = appli({ ors: () => reponse({}, 410) });
    attendreRefus(await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" }));
  });

  it("quota dépassé (429) → 503", async () => {
    const { app } = appli({ ors: () => reponse({}, 429) });
    attendreRefus(await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" }));
  });

  it("réseau coupé → 503", async () => {
    const { app } = appli({ ors: () => { throw new Error("ECONNRESET"); } });
    attendreRefus(await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" }));
  });

  it("réponse sans distance → 503", async () => {
    const { app } = appli({ ors: () => reponse({ features: [] }) });
    attendreRefus(await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" }));
  });

  it("clé ORS absente → 503", async () => {
    delete process.env.ORS_API_KEY;
    const { app } = appli();
    attendreRefus(await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" }));
  });

  it("BAN indisponible → 503", async () => {
    const { app } = appli({ ban: async () => reponse({}, 502) });
    attendreRefus(await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" }));
  });

  it("un échec n'est pas mis en cache", async () => {
    let echec = true;
    const { app } = appli({
      ors: () => (echec ? reponse({}, 500) : reponse({ features: [{ properties: { summary: { distance: 250_000 } } }] })),
    });
    expect((await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" })).status).toBe(503);
    echec = false;
    expect((await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" })).status).toBe(200);
  });
});

describe("rien d'interne ne sort", () => {
  it("la réponse ne contient ni grille, ni tarif au km, ni coût convoyeur", async () => {
    const { app } = appli({ metres: 250_000 });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris", options: ["livraison_express"] });
    // « Retour du convoyeur » figure légitimement dans la liste « inclus »
    // (texte commercial) : on contrôle tout le reste de la réponse.
    const { inclus, ...reste } = res.body;
    expect(inclus).toContain("Retour du convoyeur");
    const texte = JSON.stringify(reste).toLowerCase();
    for (const interdit of ["convoyeur", "ratio", "prix_km", "forfait", "tranche", "formule", "grille", "marge", "commission"]) {
      expect(texte).not.toContain(interdit);
    }
  });

  it("la réponse sur devis non plus", async () => {
    const { app } = appli({ metres: 2_000_000 });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" });
    const { inclus, ...reste } = res.body;
    expect(inclus).toBeDefined();
    const texte = JSON.stringify(reste).toLowerCase();
    for (const interdit of ["convoyeur", "ratio", "prix_km", "forfait", "tranche", "formule"]) {
      expect(texte).not.toContain(interdit);
    }
  });

  it("les coordonnées envoyées par le navigateur sont ignorées", async () => {
    const { app } = appli({ metres: 250_000 });
    const res = await estimer(app, {
      site: SITE_SG,
      adresse: "10 rue de Rivoli, Paris",
      lat: 1,
      lng: 1,
      distance_km: 5,
      prix: 1,
      formule: "B",
    });
    expect(res.status).toBe(200);
    expect(res.body.total_ttc).toBe(354);
  });
});

describe("GET /config", () => {
  it("expose les sites et les options, jamais de prix", async () => {
    const { app } = appli();
    const res = await request(app).get("/api/widget-bodemer/config");
    expect(res.status).toBe(200);
    expect(res.body.sites.map((s) => s.code)).toEqual(["bruz-cap", SITE_SG]);
    expect(res.body.options).toHaveLength(7);
    const texte = JSON.stringify(res.body);
    expect(texte).not.toMatch(/prix|tarif|forfait|adresse_a_confirmer|"adresse"/i);
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});

describe("limite de requêtes", () => {
  it("refuse au-delà de la limite, par IP", async () => {
    const { app } = appli({ metres: 250_000, limite: 3 });
    const corps = { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" };
    for (let i = 0; i < 3; i++) expect((await estimer(app, corps)).status).toBe(200);
    const res = await estimer(app, corps);
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("trop_de_requetes");
  });

  it("la limite par défaut est de 60 estimations par quart d'heure", async () => {
    const { app } = appli({ metres: 250_000 });
    const res = await estimer(app, { site: SITE_SG, adresse: "10 rue de Rivoli, Paris" });
    expect(res.headers["ratelimit-limit"]).toBe("60");
    expect(res.headers["ratelimit-policy"]).toMatch(/900/);
  });
});

describe("en-têtes de la page du widget", () => {
  it("n'est affichable en iframe que sur les origines Bodemer (et la sienne)", async () => {
    const { app } = appli();
    const res = await request(app).get("/widget-bodemer/");
    expect(res.status).toBe(200);
    const csp = res.headers["content-security-policy"];
    const ancetres = csp.match(/frame-ancestors ([^;]+)/)[1];
    expect(ancetres).toContain("'self'");
    expect(ancetres).toContain("https://www.bodemerauto.com");
    expect(ancetres).toContain("https://bodemerauto.com");
    expect(ancetres).not.toContain("*.");
    expect(ancetres.split(" ")).not.toContain("*");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-robots-tag"]).toMatch(/noindex/);
  });

  it("autorise localhost hors production, pas en production", async () => {
    const avant = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "test";
      let res = await request(appli().app).get("/widget-bodemer/");
      expect(res.headers["content-security-policy"]).toContain("http://localhost:*");

      process.env.NODE_ENV = "production";
      res = await request(appli().app).get("/widget-bodemer/");
      expect(res.headers["content-security-policy"]).not.toContain("localhost");
    } finally {
      process.env.NODE_ENV = avant;
    }
  });

  it("accepte une origine de recette via l'environnement, et seulement si elle est valide", async () => {
    process.env.WIDGET_BODEMER_ORIGINES = "https://recette.exemple.fr, javascript:alert(1), *, https://x.fr/chemin";
    try {
      const res = await request(appli().app).get("/widget-bodemer/");
      const ancetres = res.headers["content-security-policy"].match(/frame-ancestors ([^;]+)/)[1];
      expect(ancetres).toContain("https://recette.exemple.fr");
      expect(ancetres).not.toContain("javascript");
      expect(ancetres.split(" ")).not.toContain("*");
      expect(ancetres).not.toContain("/chemin");
    } finally {
      delete process.env.WIDGET_BODEMER_ORIGINES;
    }
  });

  it("sert la page, le script d'intégration et la démo", async () => {
    const { app } = appli();
    expect((await request(app).get("/widget-bodemer/")).text).toContain("Estimer ma livraison à domicile");
    expect((await request(app).get("/widget-bodemer/embed.js")).status).toBe(200);
    expect((await request(app).get("/widget-bodemer/demo/")).status).toBe(200);
  });

  it("ne sert rien d'autre que ce qui est public", async () => {
    const { app } = appli();
    expect((await request(app).get("/widget-bodemer/../config/tarifs.json")).status).toBe(404);
    expect((await request(app).get("/widget-bodemer/config/tarifs.json")).status).toBe(404);
    expect((await request(app).get("/widget-bodemer/prix.js")).status).toBe(404);
  });
});

describe("scripts du navigateur", () => {
  const lire = (f) => fs.readFileSync(path.join(__dirname, "../public", f), "utf8");

  it("postMessage ne vise jamais « * »", () => {
    for (const f of ["widget.js", "embed.js"]) {
      expect(lire(f)).not.toMatch(/postMessage\([^)]*["']\*["']/);
    }
  });

  it("le widget ne calcule aucun prix et ne contient aucune clé", () => {
    const js = lire("widget.js");
    expect(js).not.toMatch(/ORS_API_KEY|api_key|apikey|Authorization/i);
    expect(js).not.toMatch(/\*\s*1[.,]2|1\.2\b/);
  });

  it("l'intégration n'écoute que l'origine et la fenêtre de l'iframe", () => {
    const js = lire("embed.js");
    expect(js).toMatch(/e\.origin !== ORIGINE/);
    expect(js).toMatch(/e\.source !== cadre\.contentWindow/);
  });

  it("aucun script ni style en ligne (la CSP les interdit)", () => {
    for (const f of ["index.html", "demo/index.html"]) {
      const html = lire(f);
      expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
      expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/i);
    }
  });
});

describe("sites de départ", () => {
  const { sites } = require("../config/sites.json");

  it("les deux sites connus sont marqués « adresse à confirmer »", () => {
    expect(sites.map((s) => s.code)).toEqual(["bruz-cap", SITE_SG]);
    expect(sites.every((s) => s.adresse_a_confirmer === true)).toBe(true);
    expect(sites.find((s) => s.code === SITE_SG).adresse).toContain("Lieu-Dit la Brosse");
  });
});
