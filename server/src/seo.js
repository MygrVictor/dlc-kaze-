/**
 * Référencement des pages publiques (SEO) et lisibilité par les moteurs de
 * réponse à base d'IA (GEO).
 *
 * L'application est une SPA : le HTML brut est vide (`<div id="root">`). Google
 * exécute le JavaScript, mais la plupart des robots d'IA et des aperçus de
 * partage (WhatsApp, LinkedIn, Slack) ne le font pas. Le serveur complète donc
 * la page avant de l'envoyer : titre et description propres à chaque adresse,
 * adresse canonique, balises de partage, données structurées (schema.org) et
 * un résumé en texte dans <noscript>.
 *
 * Les faits publiés viennent de `shared/faq-accueil.json`, la même source que
 * la FAQ affichée sur la page d'accueil : Google exige que les questions des
 * données structurées soient visibles par les visiteurs.
 */
const faq = require("../../shared/faq-accueil.json");
const entreprise = require("../../shared/entreprise.json");

const SITE = (process.env.SITE_URL || "https://www.drivelineconnect.com").replace(/\/$/, "");
const NOM = "Drive Line Connect Mobilité";
const TELEPHONE = entreprise.telephoneE164;
const IMAGE = `${SITE}/og-image.png`;

const PAGES = {
  "/": {
    title: `${NOM} — Convoyage, transport et affrètement de véhicules`,
    description:
      "Convoyage, transport sur porte-voitures et affrètement de véhicules pour les professionnels, en France et en Europe. Un interlocuteur unique, une assurance, des délais garantis.",
    titre: "Votre mobilité. Notre priorité.",
    texte:
      "Drive Line Connect Mobilité transfère les véhicules des professionnels partout en France et en Europe : convoyage par des conducteurs formés, transport sur camion porte-voitures (jusqu'à huit véhicules) et affrètement.",
  },
  "/etre-rappele": {
    title: `Être rappelé par un expert convoyage — ${NOM}`,
    description:
      "Demandez un devis de convoyage ou de transport de véhicules : un expert vous rappelle sous 48 heures ouvrées.",
    titre: "Être rappelé par un expert",
    texte:
      "Décrivez votre besoin de convoyage, de transport ou d'affrètement de véhicules : un expert vous rappelle sous 48 heures ouvrées et vous propose un devis.",
  },
  "/devenir-convoyeur": {
    title: `Devenir convoyeur partenaire — ${NOM}`,
    description:
      "Rejoignez le réseau de convoyeurs Drive Line Connect : missions de convoyage de véhicules en France et en Europe, candidature en ligne.",
    titre: "Devenez convoyeur partenaire",
    texte:
      "Rejoignez notre réseau de convoyeurs professionnels : missions de convoyage de véhicules en France et en Europe. Candidature en ligne.",
  },
  "/mentions-legales": {
    title: `Mentions légales — ${NOM}`,
    description: `Informations légales de ${NOM} : éditeur, immatriculation, hébergeur.`,
    titre: "Mentions légales",
    texte: `${entreprise.raisonSociale} (${entreprise.nomCommercial}), ${entreprise.formeJuridique}, SIREN ${entreprise.siren}, ${entreprise.siege.ligne}, ${entreprise.siege.codePostal} ${entreprise.siege.ville}.`,
  },
  "/politique-de-confidentialite": {
    title: `Politique de confidentialité — ${NOM}`,
    description: `Données personnelles collectées par ${NOM}, finalités, durées de conservation, cookies et exercice de vos droits.`,
    titre: "Politique de confidentialité",
    texte: `${entreprise.raisonSociale} est responsable du traitement des données collectées sur ce site. Cette page détaille les données, les finalités, les destinataires, les cookies et vos droits.`,
  },
  "/login": {
    title: `Connexion — ${NOM}`,
    description: "Accédez à votre espace Drive Line Connect Mobilité.",
    titre: "Connexion",
    texte: "Accédez à votre espace client, convoyeur ou administrateur.",
    noindex: true,
  },
};

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** JSON sûr dans un <script> : on neutralise « < » pour ne jamais fermer la balise. */
const jsonSur = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

function donneesStructurees(chemin) {
  const organisation = {
    "@type": "Organization",
    "@id": `${SITE}/#organisation`,
    name: NOM,
    legalName: entreprise.raisonSociale,
    alternateName: ["Drive Line Connect", entreprise.sigle],
    taxID: entreprise.siren.replace(/ /g, ""),
    foundingDate: "2023-12-08",
    address: {
      "@type": "PostalAddress",
      streetAddress: entreprise.siege.ligne,
      postalCode: entreprise.siege.codePostal,
      addressLocality: entreprise.siege.ville,
      addressCountry: entreprise.siege.pays,
    },
    url: `${SITE}/`,
    logo: `${SITE}/logo-mobilite.png`,
    telephone: TELEPHONE,
    areaServed: [{ "@type": "Country", name: "France" }, { "@type": "Place", name: "Europe" }],
    contactPoint: {
      "@type": "ContactPoint",
      telephone: TELEPHONE,
      contactType: "customer service",
      availableLanguage: "fr",
    },
  };
  if (chemin !== "/") return { "@context": "https://schema.org", "@graph": [organisation] };

  const service = (nom, description) => ({
    "@type": "Service",
    name: nom,
    description,
    provider: { "@id": `${SITE}/#organisation` },
    areaServed: ["France", "Europe"],
    audience: { "@type": "BusinessAudience", audienceType: "Entreprises, concessions, gestionnaires de flottes" },
  });
  return {
    "@context": "https://schema.org",
    "@graph": [
      organisation,
      { "@type": "WebSite", "@id": `${SITE}/#site`, url: `${SITE}/`, name: NOM, inLanguage: "fr", publisher: { "@id": `${SITE}/#organisation` } },
      service("Convoyage de véhicules", "Un convoyeur professionnel conduit le véhicule du client de porte à porte, en France et en Europe."),
      service("Transport et affrètement de véhicules", "Transport sur camion porte-voitures (jusqu'à huit véhicules), en lot ou à l'unité."),
      {
        "@type": "FAQPage",
        mainEntity: faq.map(({ q, r }) => ({
          "@type": "Question",
          name: q,
          acceptedAnswer: { "@type": "Answer", text: r },
        })),
      },
    ],
  };
}

function resume(chemin, page) {
  const questions =
    chemin === "/"
      ? `<h2>Questions fréquentes</h2>${faq.map(({ q, r }) => `<h3>${esc(q)}</h3><p>${esc(r)}</p>`).join("")}`
      : "";
  return (
    `<noscript><main><h1>${esc(page.titre)}</h1><p>${esc(page.texte)}</p>` +
    `<p>Contact : <a href="tel:${TELEPHONE}">02 40 82 42 31</a>. ` +
    `<a href="/etre-rappele">Être rappelé</a> · <a href="/devenir-convoyeur">Devenir convoyeur</a></p>` +
    `${questions}</main></noscript>`
  );
}

/** Normalise une adresse : sans paramètres ni barre finale. */
const normaliser = (p) => (p.length > 1 ? p.replace(/\/+$/, "") : p) || "/";

/**
 * Complète le HTML de la SPA pour une adresse publique. Pour une adresse
 * inconnue, le HTML est renvoyé tel quel.
 */
function injecterSeo(html, chemin) {
  const cle = normaliser(chemin);
  const page = PAGES[cle];
  if (!page) return html;

  const url = `${SITE}${cle === "/" ? "/" : cle}`;
  const tete = [
    page.noindex ? '<meta name="robots" content="noindex, follow" />' : "",
    `<link rel="canonical" href="${esc(url)}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="fr_FR" />',
    `<meta property="og:site_name" content="${esc(NOM)}" />`,
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(IMAGE)}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${esc(page.title)}" />`,
    `<meta name="twitter:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:image" content="${esc(IMAGE)}" />`,
    `<script type="application/ld+json">${jsonSur(donneesStructurees(cle))}</script>`,
  ]
    .filter(Boolean)
    .join("\n    ");

  return html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(page.title)}</title>`)
    .replace(
      /<meta\s+name="description"[\s\S]*?\/>/,
      () => `<meta name="description" content="${esc(page.description)}" />`,
    )
    .replace("</head>", () => `    ${tete}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root"></div>\n    ${resume(cle, page)}`);
}

module.exports = { injecterSeo, PAGES, normaliser };
