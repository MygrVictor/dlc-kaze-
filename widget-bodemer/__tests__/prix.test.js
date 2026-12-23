const {
  calculerEstimation,
  prixTransport,
  validerConfig,
  optionsPubliques,
  configParDefaut,
  ErreurPrix,
} = require("../prix");

const cfg = () => structuredClone(configParDefaut());

describe("prixTransport — prix de contrôle du cahier des charges (HT, hors nettoyage)", () => {
  // [km, formule A, formule B]
  it.each([
    [80, 180, 160],
    [100, 180, 160],
    [101, 230, 210],
    [200, 230, 210],
    [201, 225.12, 201],
    [250, 280, 250],
    [300, 336, 300],
    [301, 325.08, 288.96],
    [650, 637, 552.5],
    [1000, 860, 740],
  ])("%i km → A %f € / B %f €", (km, a, b) => {
    expect(prixTransport(km, "A", cfg())).toBe(a);
    expect(prixTransport(km, "B", cfg())).toBe(b);
  });

  it("au-delà de 1 000 km : sur devis (null)", () => {
    expect(prixTransport(1001, "A", cfg())).toBeNull();
    expect(prixTransport(1001, "B", cfg())).toBeNull();
  });

  it("le tarif au km s'applique à toute la distance, pas par paliers", () => {
    // 650 km à 0,98 €/km = 637 € ; un calcul par paliers donnerait moins.
    expect(prixTransport(650, "A", cfg())).toBe(637);
  });
});

describe("plancher de tranche (réglage, désactivé par défaut)", () => {
  it("est désactivé dans la configuration livrée", () => {
    expect(configParDefaut().plancher_tranche).toBe(false);
  });

  it("désactivé : le prix baisse au changement de tranche, comme la grille", () => {
    expect(prixTransport(300, "A", cfg())).toBe(336);
    expect(prixTransport(301, "A", cfg())).toBe(325.08);
  });

  it("activé : le prix ne descend pas sous la fin de la tranche précédente", () => {
    const c = cfg();
    c.plancher_tranche = true;
    expect(prixTransport(301, "A", c)).toBe(336);
    expect(prixTransport(301, "B", c)).toBe(300);
    expect(prixTransport(201, "A", c)).toBe(230);
    // Au-dessus du plancher, la grille reste inchangée.
    expect(prixTransport(350, "A", c)).toBe(378);
    expect(prixTransport(80, "A", c)).toBe(180);
  });
});

describe("calculerEstimation", () => {
  it("exemple complet : 250 km, formule A, nettoyage = 295 € HT, 354 € TTC", () => {
    const r = calculerEstimation({ km: 250, config: cfg() });
    expect(r.total_ht).toBe(295);
    expect(r.total_ttc).toBe(354);
    expect(r.complet).toBe(true);
    expect(r.sur_devis_global).toBe(false);
    expect(r.lignes.map((l) => [l.code, l.prix_ht])).toEqual([
      ["livraison", 280],
      ["nettoyage_exterieur", 15],
    ]);
  });

  it("la formule A est celle de l'affichage par défaut", () => {
    expect(calculerEstimation({ km: 250 }).total_ht).toBe(295);
  });

  it("formule B : 250 km → 250 + 15 = 265 € HT", () => {
    expect(calculerEstimation({ km: 250, formule: "B" }).total_ht).toBe(265);
  });

  it("le nettoyage extérieur est ajouté à chaque livraison, forfait compris", () => {
    expect(calculerEstimation({ km: 80 }).total_ht).toBe(195);
  });

  it("au-delà de 1 000 km : tout est sur devis, aucun total", () => {
    const r = calculerEstimation({ km: 1001 });
    expect(r.sur_devis_global).toBe(true);
    expect(r.motif).toBe("distance_superieure_grille");
    expect(r.total_ht).toBeNull();
    expect(r.total_ttc).toBeNull();
    expect(r.lignes).toEqual([]);
    expect(r.complet).toBe(false);
  });

  describe("options", () => {
    it("une option sans prix est sur devis et le total ne la compte pas", () => {
      const r = calculerEstimation({ km: 250, options: ["livraison_express"] });
      expect(r.complet).toBe(false);
      expect(r.sur_devis).toEqual([{ code: "livraison_express", libelle: "Livraison express" }]);
      expect(r.total_ht).toBe(295);
      expect(r.total_ttc).toBe(354);
    });

    it("plusieurs options sur devis sont toutes listées", () => {
      const r = calculerEstimation({
        km: 100,
        options: ["transport_plateau", "recharge_electrique", "appoint_carburant"],
      });
      expect(r.sur_devis.map((o) => o.code)).toEqual([
        "transport_plateau",
        "appoint_carburant",
        "recharge_electrique",
      ]);
    });

    it("« nettoyage complet » remplace le nettoyage extérieur à 15 €", () => {
      const r = calculerEstimation({ km: 250, options: ["nettoyage_complet"] });
      expect(r.lignes.map((l) => l.code)).toEqual(["livraison"]);
      expect(r.sur_devis.map((o) => o.code)).toEqual(["nettoyage_complet"]);
      expect(r.total_ht).toBe(280);
    });

    it("une option dont le prix est renseigné est chiffrée", () => {
      const c = cfg();
      c.options.find((o) => o.code === "transport_plateau").prix = { type: "forfait", ht: 100 };
      c.options.find((o) => o.code === "livraison_express").prix = { type: "pourcentage", pct: 10 };
      c.options.find((o) => o.code === "appoint_carburant").prix = { type: "par_km", ht: 0.1 };
      const r = calculerEstimation({
        km: 250,
        options: ["transport_plateau", "livraison_express", "appoint_carburant"],
        config: c,
      });
      const ht = Object.fromEntries(r.lignes.map((l) => [l.code, l.prix_ht]));
      expect(ht).toMatchObject({ transport_plateau: 100, livraison_express: 28, appoint_carburant: 25 });
      expect(r.total_ht).toBe(280 + 15 + 100 + 28 + 25);
      expect(r.complet).toBe(true);
    });

    it("une option cochée deux fois n'est comptée qu'une fois", () => {
      const r = calculerEstimation({ km: 250, options: ["livraison_express", "livraison_express"] });
      expect(r.sur_devis).toHaveLength(1);
    });

    it("une option inconnue est refusée", () => {
      expect(() => calculerEstimation({ km: 250, options: ["gratuit"] })).toThrow(ErreurPrix);
      expect(() => calculerEstimation({ km: 250, options: ["gratuit"] })).toThrow(/inconnue/);
    });
  });

  describe("TTC", () => {
    it("le total TTC est la somme des lignes affichées, au centime", () => {
      const r = calculerEstimation({ km: 201 });
      const somme = Math.round(r.lignes.reduce((s, l) => s + l.prix_ttc, 0) * 100) / 100;
      expect(r.total_ttc).toBe(somme);
      expect(r.lignes[0].prix_ttc).toBe(270.14);
    });
  });

  it("refuse une distance ou une formule invalide", () => {
    expect(() => calculerEstimation({ km: -1 })).toThrow(ErreurPrix);
    expect(() => calculerEstimation({ km: 12.5 })).toThrow(ErreurPrix);
    expect(() => calculerEstimation({ km: "250" })).toThrow(ErreurPrix);
    expect(() => calculerEstimation({ km: 250, formule: "C" })).toThrow(/Formule/);
  });
});

describe("configuration livrée", () => {
  it("est valide", () => {
    expect(() => validerConfig(cfg())).not.toThrow();
  });

  it("est la grille Bodemer, pas celle de Livr'Auto", () => {
    // Livr'Auto : forfait de 200 € jusqu'à 143 km, 1,40 €/km à 200 km.
    expect(prixTransport(100, "A", cfg())).toBe(180);
    expect(prixTransport(143, "A", cfg())).toBe(230);
    expect(cfg().tranches).toHaveLength(10);
  });

  it("n'invente aucun prix d'option : toutes sont sur devis tant que non renseignées", () => {
    expect(cfg().options).toHaveLength(7);
    expect(cfg().options.every((o) => o.prix === null)).toBe(true);
  });

  it("n'expose aucun prix dans la liste publique des options", () => {
    optionsPubliques().forEach((o) => expect(Object.keys(o).sort()).toEqual(["code", "description", "libelle"]));
  });

  it.each([
    ["tranches non croissantes", (c) => { c.tranches[1].jusqua_km = 50; }],
    ["tranche sans formule B", (c) => { delete c.tranches[0].forfait.B; }],
    ["tranche sans tarif", (c) => { delete c.tranches[0].forfait; }],
    ["prix négatif", (c) => { c.tranches[2].prix_km.A = -1; }],
    ["tva invalide", (c) => { c.tva = 20; }],
    ["formule affichée inconnue", (c) => { c.formule_affichee = "Z"; }],
    ["code en double", (c) => { c.options[0].code = c.options[1].code; }],
    ["remplace un code inconnu", (c) => { c.options[4].remplace = ["fantome"]; }],
    ["type de prix inconnu", (c) => { c.options[0].prix = { type: "gratuit" }; }],
  ])("refuse une configuration incohérente : %s", (_nom, abimer) => {
    const c = cfg();
    abimer(c);
    expect(() => validerConfig(c)).toThrow();
  });
});
