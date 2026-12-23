/**
 * Cloisonnement des prix : une seule source de vérité.
 *
 *   prix convoyeur (`price_convoyeur`) : le convoyeur concerné et l'admin.
 *   prix client    (`price`)           : le client concerné (et son siège)
 *                                        et l'admin.
 *
 * Un client ne doit jamais lire ce que DLC verse au convoyeur : ce serait
 * sa marge. Un convoyeur ne doit jamais lire ce que paie le client, pour la
 * même raison. Aucun écran n'affiche ces champs interdits, mais une réponse
 * d'API qui les contient se lit en deux clics dans le navigateur : la règle
 * s'applique donc à ce qui sort du serveur, pas à ce que l'interface montre.
 *
 * Toute réponse qui contient une ligne de `missions` doit passer par l'une
 * de ces fonctions. Tout message envoyé à un convoyeur doit tirer son montant
 * de `remunerationConvoyeur`, jamais de `mission.price`.
 */

/** Champs réservés à l'administration (donc retirés pour un client). */
const CHAMPS_ADMIN = [
  "purchase_order_number",
  "comments",
  "convoyeur_comments",
  "price_convoyeur",
  "telegram_chat_id",
  "telegram_message_id",
  "unread_by_admin",
];

/** Ce qu'un convoyeur ne doit jamais recevoir en plus du prix client. */
const CHAMPS_NON_CONVOYEUR = ["comments", "devis_note_client"];

/** Vue d'une mission pour un client : sans prix convoyeur ni donnée interne. */
function pourClient(mission) {
  if (!mission || typeof mission !== "object") return mission;
  const copie = { ...mission };
  for (const champ of CHAMPS_ADMIN) delete copie[champ];
  return copie;
}

/**
 * Vue d'une mission pour un convoyeur : `price` y désigne SA rémunération,
 * jamais le prix payé par le client.
 *
 * Une ligne brute de la table porte les deux prix. Ici le prix client est
 * écarté et `price` reçoit le prix convoyeur — sans repli : s'il est vide,
 * `price` vaut `null`, on n'affiche pas le prix client à la place.
 * Une ligne déjà préparée (`price_convoyeur AS price`) n'est pas touchée.
 */
function pourConvoyeur(mission) {
  if (!mission || typeof mission !== "object") return mission;
  const copie = { ...mission };
  for (const champ of CHAMPS_NON_CONVOYEUR) delete copie[champ];

  if ("price_convoyeur" in copie) {
    copie.price = copie.price_convoyeur ?? null;
    delete copie.price_convoyeur;
  }

  if (copie.raw && typeof copie.raw === "object") {
    const brut = { ...copie.raw };
    delete brut.comments;
    copie.raw = brut;
  }
  return copie;
}

/**
 * Montant à annoncer à un convoyeur (Telegram, push, WhatsApp, e-mail).
 *
 * Uniquement le prix convoyeur. Retomber sur `mission.price` quand il est
 * vide annoncerait le prix payé par le client dans un groupe de convoyeurs.
 * @returns {string|null} montant lisible (« 300 » ou « 287.50 »), ou null
 *   s'il n'est pas défini
 */
function remunerationConvoyeur(mission) {
  const valeur = Number(mission?.price_convoyeur);
  if (!Number.isFinite(valeur) || valeur <= 0) return null;
  return Number.isInteger(valeur) ? String(valeur) : valeur.toFixed(2);
}

module.exports = {
  CHAMPS_ADMIN,
  CHAMPS_NON_CONVOYEUR,
  pourClient,
  pourConvoyeur,
  remunerationConvoyeur,
};
