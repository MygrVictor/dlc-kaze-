import entreprise from "../../../shared/entreprise.json";

/**
 * Mentions légales (LCEN, art. 6). Les informations viennent de
 * `shared/entreprise.json`, lu aussi par le serveur pour les données
 * structurées. Une ligne dont la donnée est absente du fichier n'est pas
 * affichée : mieux vaut une mention de moins qu'un « à compléter » public.
 */
function Ligne({ libelle, valeur }) {
  if (!valeur) return null;
  return (
    <li>
      <strong>{libelle} :</strong> {valeur}
    </li>
  );
}

export default function MentionsLegalesPage() {
  const e = entreprise;
  const adresse = `${e.siege.ligne}, ${e.siege.codePostal} ${e.siege.ville}`;

  return (
    <div className="vitrine">
      <main className="legal">
        <div className="legal__contenu">
          <h1 className="display titre-geant titre-geant--moyen">Mentions légales</h1>

          <h2>Éditeur du site</h2>
          <ul>
            <Ligne libelle="Dénomination" valeur={`${e.raisonSociale} (${e.sigle}), nom commercial « ${e.nomCommercial} »`} />
            <Ligne libelle="Forme juridique" valeur={e.formeJuridique} />
            <Ligne libelle="Siège social" valeur={adresse} />
            <Ligne libelle="SIREN" valeur={e.siren} />
            <Ligne libelle="SIRET (siège)" valeur={e.siret} />
            <Ligne libelle="Immatriculation" valeur={e.rcs} />
            <Ligne libelle="Activité (APE)" valeur={e.ape} />
            <Ligne libelle="Capital social" valeur={e.capital} />
            <Ligne libelle="N° de TVA intracommunautaire" valeur={e.tva} />
            <Ligne libelle="Directeur de la publication" valeur={e.directeurPublication} />
            <Ligne libelle="Téléphone" valeur={e.telephone} />
            <Ligne libelle="Courriel" valeur={e.courriel} />
          </ul>

          <h2>Hébergement</h2>
          <p>
            Le site est hébergé par {e.hebergeur.nom} ({e.hebergeur.forme}), {e.hebergeur.adresse} —{" "}
            <a href={e.hebergeur.site} rel="noopener noreferrer">
              {e.hebergeur.site.replace("https://www.", "")}
            </a>
            .
          </p>

          <h2>Propriété intellectuelle</h2>
          <p>
            Les textes, illustrations, logos et éléments graphiques du site sont la propriété de{" "}
            {e.raisonSociale} ou de ses partenaires, et protégés par le droit de la propriété
            intellectuelle. Les logos de nos clients et partenaires appartiennent à leurs titulaires
            respectifs et sont affichés à titre de référence. Toute reproduction sans autorisation
            écrite est interdite.
          </p>

          <h2>Responsabilité</h2>
          <p>
            Nous veillons à l'exactitude des informations publiées, sans pouvoir garantir qu'elles
            soient exhaustives ou à jour en permanence. Les devis et conditions applicables à une
            mission sont ceux communiqués par écrit après échange avec un expert.
          </p>

          <h2>Droit applicable</h2>
          <p>
            Le site et ses mentions sont soumis au droit français. En cas de litige, les tribunaux
            français sont compétents.
          </p>
        </div>
      </main>
    </div>
  );
}
