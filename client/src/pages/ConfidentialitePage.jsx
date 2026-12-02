import entreprise from "../../../shared/entreprise.json";

/**
 * Politique de confidentialité (RGPD, art. 13).
 *
 * Elle décrit ce que le site et la plateforme font réellement : formulaires
 * de rappel et de candidature, comptes, missions, notifications, mesure
 * d'audience soumise au consentement. À relire si l'on ajoute un
 * prestataire ou une collecte, et à faire valider avant publication.
 * La section « Cookies » porte l'ancre #cookies, utilisée par le pied de page.
 */
const MAJ = "2 décembre 2026";

function Section({ id, titre, children }) {
  return (
    <section id={id} className="legal__section">
      <h2>{titre}</h2>
      {children}
    </section>
  );
}

export default function ConfidentialitePage() {
  const e = entreprise;
  const adresse = `${e.siege.ligne}, ${e.siege.codePostal} ${e.siege.ville}`;

  return (
    <div className="vitrine">
      <main className="legal">
        <div className="legal__contenu">
          <h1 className="display titre-geant titre-geant--moyen">
            Politique de confidentialité
          </h1>
          <p>
            <em>Dernière mise à jour : {MAJ}.</em>
          </p>
          <p>
            Cette page explique quelles données personnelles {e.nomCommercial} collecte,
            pourquoi, combien de temps nous les gardons et comment exercer vos droits. Notre site
            s'adresse à des professionnels : les données concernées sont celles de leurs
            représentants et interlocuteurs, et des convoyeurs partenaires.
          </p>

          <Section id="responsable" titre="1. Qui est responsable de vos données ?">
            <p>
              Le responsable du traitement est {e.raisonSociale} ({e.sigle}), {e.formeJuridique},
              SIREN {e.siren}, dont le siège est situé {adresse}. Contact : {e.telephone}
              {e.courriel ? ` ou ${e.courriel}` : ""}.
            </p>
          </Section>

          <Section id="donnees" titre="2. Les données que nous collectons, et pourquoi">
            <h3>Demande de rappel ou de devis</h3>
            <p>
              <strong>Données :</strong> prénom, nom, entreprise, adresse électronique, téléphone,
              message. <strong>Finalité :</strong> vous rappeler, comprendre votre besoin et vous
              adresser un devis. <strong>Base légale :</strong> mesures précontractuelles prises à
              votre demande. <strong>Conservation :</strong> trois ans après notre dernier échange,
              si aucun contrat n'est conclu.
            </p>

            <h3>Candidature de convoyeur</h3>
            <p>
              <strong>Données :</strong> identité et coordonnées, entreprise, compagnie
              d'assurance, message, et les justificatifs que vous déposez : pièce d'identité,
              permis de conduire, Kbis, attestations d'assurance, justificatif de domicile,
              certificat W garage le cas échéant. <strong>Finalité :</strong> vérifier que vous
              remplissez les conditions pour effectuer des missions. <strong>Base légale :</strong>{" "}
              mesures précontractuelles. <strong>Conservation :</strong> une candidature non
              retenue est supprimée au plus tard deux ans après notre dernier contact. Pour un
              convoyeur actif, les justificatifs sont conservés pendant la relation, puis archivés
              le temps strictement nécessaire à nos obligations légales.
            </p>

            <h3>Compte client ou convoyeur, et missions</h3>
            <p>
              <strong>Données :</strong> identité, coordonnées, entreprise, identifiants de
              connexion (mot de passe conservé sous forme chiffrée), adresses de départ et
              d'arrivée, informations sur les véhicules (type, immatriculation), photos et
              documents de mission, devis, factures, historique des échanges. Pour les convoyeurs,
              la position géographique pendant une mission, transmise par l'outil de suivi.{" "}
              <strong>Finalité :</strong> organiser et réaliser les missions, les suivre, établir
              les devis et factures. <strong>Base légale :</strong> exécution du contrat ;
              obligations légales pour la facturation. <strong>Conservation :</strong> pendant la
              relation contractuelle, puis dix ans pour les pièces comptables (obligation légale) ;
              les autres données sont supprimées ou anonymisées à l'issue de la prescription.
            </p>

            <h3>Notifications</h3>
            <p>
              Nous vous écrivons par courriel pour les devis, missions et réinitialisations de
              mot de passe. Les convoyeurs reçoivent aussi les missions disponibles par Telegram
              et, s'ils l'activent, par notifications du navigateur. Ces messages sont nécessaires
              au service ; vous pouvez désactiver les notifications du navigateur à tout moment.
            </p>

            <h3>Sécurité et journaux techniques</h3>
            <p>
              Les serveurs conservent des journaux techniques (adresse IP, date, page demandée)
              pour assurer la sécurité, détecter les abus et diagnostiquer les pannes.{" "}
              <strong>Base légale :</strong> intérêt légitime. <strong>Conservation :</strong> au
              plus douze mois.
            </p>

            <h3>Mesure d'audience</h3>
            <p>
              Avec votre accord seulement, Google Analytics mesure la fréquentation du site
              vitrine (pages vues). Nous n'utilisons aucun cookie publicitaire. Voir la section
              « Cookies ».
            </p>
          </Section>

          <Section id="destinataires" titre="3. Qui reçoit vos données ?">
            <p>
              Nous ne vendons pas vos données. Elles sont accessibles à nos équipes habilitées, et
              à nos prestataires dans la limite de ce qu'exige leur mission :
            </p>
            <ul>
              <li>
                <strong>{e.hebergeur.nom}</strong> : hébergement du site et de la base de données
                (France).
              </li>
              <li>
                <strong>Kaze</strong> : plateforme de suivi des missions de convoyage.
              </li>
              <li>
                <strong>Un service d'envoi de courriels</strong> pour les messages automatiques,
                et <strong>Telegram</strong> pour l'annonce des missions aux convoyeurs.
              </li>
              <li>
                <strong>OpenRouteService (HeiGIT)</strong> : calcul des itinéraires, à partir des
                coordonnées géographiques des adresses de mission (sans nom ni contact), et{" "}
                <strong>l'API Adresse de l'État</strong> pour la saisie des adresses.
              </li>
              <li>
                <strong>Google Analytics</strong>, uniquement si vous acceptez les cookies de
                mesure.
              </li>
              <li>
                Le <strong>convoyeur</strong> assigné à une mission reçoit les informations
                nécessaires à son exécution (adresses, véhicule, contact sur place).
              </li>
            </ul>
            <p>
              Certains prestataires (par exemple Google ou Telegram) peuvent traiter des données
              en dehors de l'Union européenne. Dans ce cas, le transfert repose sur une décision
              d'adéquation ou sur les clauses contractuelles types de la Commission européenne.
            </p>
          </Section>

          <Section id="cookies" titre="4. Cookies et stockage dans votre navigateur">
            <ul>
              <li>
                <strong>Cookie de connexion</strong> (<code>dlc_token</code>) : posé quand vous vous
                connectez à votre espace, valable sept jours, inaccessible au JavaScript du
                navigateur. Il est indispensable au service et ne demande pas de consentement.
              </li>
              <li>
                <strong>Préférences</strong> conservées dans le navigateur (thème clair ou sombre,
                masquage d'un message, votre choix sur les cookies) : elles ne quittent pas votre
                appareil.
              </li>
              <li>
                <strong>Google Analytics</strong> (mesure d'audience) : déposé seulement si vous
                cliquez sur « Accepter » dans le bandeau. Sans clic, ou après « Refuser », rien
                n'est chargé. L'adresse IP est anonymisée. Vous pouvez changer d'avis en effaçant
                les données du site dans votre navigateur : le bandeau réapparaîtra.
              </li>
            </ul>
          </Section>

          <Section id="droits" titre="5. Vos droits">
            <p>
              Vous pouvez demander l'accès à vos données, leur rectification, leur effacement, la
              limitation de leur traitement, leur portabilité, vous opposer à un traitement fondé
              sur notre intérêt légitime, retirer un consentement à tout moment et donner des
              directives sur le sort de vos données après votre décès.
            </p>
            <p>
              Pour exercer un droit, contactez-nous par téléphone au {e.telephone}
              {e.courriel ? `, par courriel à ${e.courriel}` : ""} ou par courrier à {adresse}. Nous
              pouvons vous demander un justificatif d'identité en cas de doute. Nous répondons
              sous un mois.
            </p>
            <p>
              Si vous estimez que vos droits ne sont pas respectés, vous pouvez saisir la CNIL :{" "}
              <a href="https://www.cnil.fr/fr/plaintes" rel="noopener noreferrer">
                cnil.fr/fr/plaintes
              </a>
              .
            </p>
          </Section>

          <Section id="securite" titre="6. Sécurité">
            <p>
              Les échanges sont chiffrés (HTTPS), les mots de passe sont stockés sous forme
              hachée, les accès aux espaces connectés sont réservés à des comptes authentifiés et
              limités selon le rôle (client, convoyeur, administrateur), et les justificatifs
              déposés ne sont pas accessibles publiquement.
            </p>
          </Section>

          <Section id="evolutions" titre="7. Évolutions de cette page">
            <p>
              Nous mettons cette politique à jour lorsque nos pratiques changent. La date en haut
              de page indique la dernière version. Notre site n'est pas destiné aux mineurs.
            </p>
          </Section>
        </div>
      </main>
    </div>
  );
}
