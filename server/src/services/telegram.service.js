/**
 * Service de notification Telegram — Drive Line Connect
 *
 * Publie les missions disponibles dans un salon Telegram unique, partagé
 * par tous les convoyeurs.
 *
 * ── Pourquoi Telegram ───────────────────────────────────────────
 * Telegram permet la diffusion de missions dans un salon unique,
 * en une seule requête, quel que soit le nombre de convoyeurs.
 *
 * Une mission = un message, avec une traçabilité claire côté équipe.
 *
 * ── Mise en place ──────────────────────────────────────────────
 *   1. Créer le bot via @BotFather sur Telegram → jeton
 *   2. Créer le groupe « Missions DLC », y ajouter le bot
 *   3. Récupérer l'identifiant du salon (négatif pour un groupe) :
 *      https://api.telegram.org/bot<JETON>/getUpdates après un message
 *
 * Variables .env :
 *   TELEGRAM_BOT_TOKEN  Jeton fourni par @BotFather
 *   TELEGRAM_CHAT_ID    Identifiant du salon (ex. -1001234567890)
 */
const axios = require("axios");
const { remunerationConvoyeur } = require("../lib/confidentialite");
const db = require("../db");

const JETON = process.env.TELEGRAM_BOT_TOKEN;
const SALON = process.env.TELEGRAM_CHAT_ID;

const actif = Boolean(JETON && SALON);

// ── Interrupteur admin ──────────────────────────────────────────
// Stocké en base (table app_settings) pour survivre aux redémarrages.
// Absent ou illisible = annonces actives : une panne de lecture ne doit
// pas couper silencieusement la diffusion des missions.
const CLE_ANNONCES = "telegram_annonces_actives";

async function annoncesActivees() {
  try {
    const { rows } = await db.query(
      "SELECT value FROM app_settings WHERE key = $1",
      [CLE_ANNONCES],
    );
    return rows[0] ? rows[0].value !== "false" : true;
  } catch {
    return true;
  }
}

async function definirAnnoncesActivees(valeur) {
  await db.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [CLE_ANNONCES, valeur ? "true" : "false"],
  );
  return Boolean(valeur);
}

if (actif) {
  console.log(`📣 Telegram configuré (salon ${SALON})`);
} else {
  console.log("📣 Telegram en mode dev (console uniquement)");
}

/** Caractères réservés par le mode MarkdownV2 de Telegram. */
const CARACTERES_RESERVES = /[_*[\]()~`>#+\-=|{}.!\\]/g;

/**
 * Échappe une valeur destinée à un message MarkdownV2.
 *
 * Indispensable : une adresse contient presque toujours un tiret ou un
 * point, et Telegram rejette le message entier (400) si un caractère
 * réservé n'est pas échappé. C'est aussi ce qui empêche une donnée
 * client d'injecter du balisage dans l'annonce.
 */
function echapper(valeur) {
  return String(valeur ?? "—")
    .replace(/\s+/g, " ")
    .trim()
    .replace(CARACTERES_RESERVES, "\\$&");
}

/**
 * Compose l'annonce d'une mission.
 *
 * @param {object} mission
 * @param {string} [lienMission] URL vers la fiche, ajoutée en pied.
 * @returns {string} Message au format MarkdownV2.
 */
function composerAnnonce(mission, lienMission) {
  // La plaque n'entre pas dans l'annonce : associée aux adresses et à la
  // date, elle désigne un véhicule identifiable à un endroit connu, à une
  // heure connue. Le convoyeur n'en a pas besoin pour décider s'il prend
  // la mission ; elle lui est communiquée une fois celle-ci attribuée.
  const vehicule =
    [mission.vehicle_brand, mission.vehicle_model].filter(Boolean).join(" ") ||
    "Véhicule non précisé";

  // Jamais `mission.price` : c'est le prix payé par le client, et cette
  // annonce part dans un groupe de convoyeurs.
  const montant = remunerationConvoyeur(mission);
  const remuneration = montant ? `${montant} €` : "à définir";

  const lignes = [
    mission.is_urgent ? "*MISSION URGENTE*" : "*Nouvelle mission disponible*",
    "",
    `*Véhicule* : ${echapper(vehicule)}`,
    `*Départ* : ${echapper(mission.departure_address)}`,
    `*Arrivée* : ${echapper(mission.arrival_address)}`,
  ];

  if (mission.restitution_retour_address) {
    lignes[0] = mission.is_urgent
      ? "*RESTITUTION URGENTE \\(aller \\+ retour\\)*"
      : "*Restitution disponible \\(aller \\+ retour\\)*";
    lignes.push(
      `*Retour* : ${echapper(mission.restitution_retour_address)}`,
      "_Échange de véhicule à l'arrivée, même convoyeur pour les deux trajets\\._",
    );
  }

  lignes.push(`*Rémunération* : ${echapper(remuneration)}`);

  if (mission.departure_date) {
    const date = new Date(mission.departure_date);
    if (!Number.isNaN(date.getTime())) {
      lignes.push(`*Date* : ${echapper(date.toLocaleDateString("fr-FR"))}`);
    }
  }

  if (lienMission) {
    lignes.push("", `[Prendre la mission](${lienMission})`);
  }

  return lignes.join("\n");
}

/**
 * Publie un message dans le salon.
 *
 * @param {string} texte Message au format MarkdownV2.
 * @returns {Promise<{messageId: number}>}
 */
async function publier(texte) {
  if (!actif) {
    console.log("📣 [DEV] Telegram non envoyé (aucun salon configuré) :");
    console.log(texte.replace(/\\(.)/g, "$1"));
    return { messageId: 0 };
  }

  const { data } = await axios.post(
    `https://api.telegram.org/bot${JETON}/sendMessage`,
    {
      chat_id: SALON,
      text: texte,
      parse_mode: "MarkdownV2",
      // Les URL de missions ne méritent pas un encart de prévisualisation
      // qui doublerait la hauteur du message dans le fil.
      disable_web_page_preview: true,
    },
    { timeout: 10_000 },
  );

  return { messageId: data?.result?.message_id };
}

/**
 * Extrait le message d'erreur utile d'une réponse Telegram.
 */
function messageErreur(err) {
  const description = err.response?.data?.description;
  return description ? `${description}` : err.message;
}

/**
 * Annonce une mission disponible dans le salon des convoyeurs.
 *
 * Cette fonction envoie **un seul** message quel que soit le nombre
 * de convoyeurs.
 *
 * L'échec est signalé mais jamais propagé : une annonce manquée ne doit
 * pas faire échouer l'acceptation d'un devis.
 *
 * @param {object} mission
 * @param {string} [lienMission]
 * @returns {Promise<{publie: boolean}>}
 */
async function annoncerMissionDisponible(mission, lienMission) {
  if (!mission) return { publie: false };

  if (!(await annoncesActivees())) {
    console.log("📣 Annonces Telegram désactivées par l'admin — rien publié.");
    return { publie: false, desactive: true };
  }

  // Restitution : une seule annonce par paire, portée par l'aller. Le
  // retour n'est jamais annoncé seul : il suit l'aller chez le même
  // convoyeur.
  if (mission.paire_id) {
    if (Number(mission.ordre_trajet) === 2) {
      return { publie: false, retourDePaire: true };
    }
    try {
      const { rows } = await db.query(
        `SELECT arrival_address, price_convoyeur, desired_delivery_date
           FROM missions
          WHERE paire_id = $1 AND ordre_trajet = 2
          LIMIT 1`,
        [mission.paire_id],
      );
      if (rows[0]) {
        const aller = Number(mission.price_convoyeur || 0);
        const retour = Number(rows[0].price_convoyeur || 0);
        mission = {
          ...mission,
          restitution_retour_address: rows[0].arrival_address,
          price_convoyeur: aller + retour || mission.price_convoyeur,
        };
      }
    } catch (err) {
      console.warn("⚠️ Telegram : retour de paire illisible —", err.message);
    }
  }

  try {
    const { messageId } = await publier(composerAnnonce(mission, lienMission));
    return { publie: true, messageId: messageId || null };
  } catch (err) {
    console.error("⚠️ Telegram non publié :", messageErreur(err));
    return { publie: false };
  }
}

/**
 * Supprime une annonce déjà publiée dans le salon convoyeurs.
 *
 * @param {number|string} messageId
 * @param {string} [chatId] Identifiant du salon ; défaut: TELEGRAM_CHAT_ID.
 * @returns {Promise<{supprime: boolean}>}
 */
async function supprimerMessageAnnonce(messageId, chatId = SALON) {
  const id = Number(messageId);
  if (!Number.isInteger(id) || id <= 0) return { supprime: false };

  if (!actif) {
    console.log(`📣 [DEV] Telegram suppression ignorée (message ${id})`);
    return { supprime: false };
  }

  try {
    await axios.post(
      `https://api.telegram.org/bot${JETON}/deleteMessage`,
      {
        chat_id: chatId,
        message_id: id,
      },
      { timeout: 10_000 },
    );
    return { supprime: true };
  } catch (err) {
    console.error("⚠️ Telegram non supprimé :", messageErreur(err));
    return { supprime: false };
  }
}

/**
 * Vérifie que le jeton et le salon sont exploitables.
 * Utilisé par le script de diagnostic.
 */
async function verifierConfiguration() {
  if (!actif) {
    return {
      actif: false,
      message: "TELEGRAM_BOT_TOKEN ou TELEGRAM_CHAT_ID absent",
    };
  }

  try {
    const { data } = await axios.get(
      `https://api.telegram.org/bot${JETON}/getMe`,
      { timeout: 10_000 },
    );
    return {
      actif: true,
      bot: data?.result?.username,
      salon: SALON,
    };
  } catch (err) {
    return { actif: false, message: messageErreur(err) };
  }
}

module.exports = {
  annoncerMissionDisponible,
  supprimerMessageAnnonce,
  verifierConfiguration,
  annoncesActivees,
  definirAnnoncesActivees,
  // Exportés pour les tests
  composerAnnonce,
  echapper,
  actif,
};
