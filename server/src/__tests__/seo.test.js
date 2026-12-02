const fs = require("fs");
const path = require("path");
const { injecterSeo, normaliser } = require("../seo");

const HTML = fs.readFileSync(path.resolve(__dirname, "../../../client/index.html"), "utf8");

describe("injecterSeo", () => {
  test("la page d'accueil reçoit titre, canonique, partage et données structurées", () => {
    const out = injecterSeo(HTML, "/");
    expect(out.match(/<title>/g)).toHaveLength(1);
    expect(out).toContain('<link rel="canonical" href="https://www.drivelineconnect.com/" />');
    expect(out).toContain('property="og:image"');
    expect(out).toContain("application/ld+json");
    expect(out).toContain('"FAQPage"');
    expect(out).toContain("<noscript>");
    expect(out).not.toContain('content="noindex');
  });

  test("les données structurées sont du JSON valide", () => {
    const out = injecterSeo(HTML, "/");
    const bloc = out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
    const json = JSON.parse(bloc);
    expect(json["@graph"].map((n) => n["@type"])).toEqual(
      expect.arrayContaining(["Organization", "WebSite", "Service", "FAQPage"]),
    );
  });

  test("la FAQ des données structurées reprend toutes les questions", () => {
    const faq = require("../../../shared/faq-accueil.json");
    const out = injecterSeo(HTML, "/");
    const bloc = out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
    const faqLd = JSON.parse(bloc)["@graph"].find((n) => n["@type"] === "FAQPage");
    expect(faqLd.mainEntity.map((e) => e.name)).toEqual(faq.map((f) => f.q));
  });

  test("la page de connexion est en noindex", () => {
    expect(injecterSeo(HTML, "/login")).toContain('<meta name="robots" content="noindex, follow" />');
  });

  test("une adresse inconnue renvoie le HTML tel quel", () => {
    expect(injecterSeo(HTML, "/client/missions")).toBe(HTML);
  });

  test("la barre finale est ignorée", () => {
    expect(normaliser("/etre-rappele/")).toBe("/etre-rappele");
    expect(injecterSeo(HTML, "/etre-rappele/")).toContain("/etre-rappele");
  });

  test("un « < » dans les données ne ferme pas la balise script", () => {
    const out = injecterSeo(HTML, "/");
    const bloc = out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
    expect(bloc).not.toContain("</");
  });
});
