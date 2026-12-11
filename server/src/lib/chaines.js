/**
 * Contrôle de type des champs de formulaire.
 *
 * `express.json()` et Multer restituent ce que l'appelant envoie : un
 * objet (`{"$ne": null}`), un tableau (`email[]=a&email[]=b`), un nombre.
 * Un `!email` laisse passer tout cela, puis `email.toLowerCase()` ou
 * `bcrypt.compare()` lève une exception et la route répond 500 — et
 * déclenche une alerte pour ce qui n'est qu'une requête mal formée.
 * Les requêtes SQL sont paramétrées : il n'y a pas d'injection possible,
 * mais la réponse doit être un refus net (400), pas une panne.
 */

/**
 * Vrai si chaque champ listé, lorsqu'il est présent, est une chaîne.
 * `undefined` et `null` restent permis : l'absence relève de la validation
 * métier de chaque route.
 */
function champsTextuels(corps, noms) {
  if (corps === null || typeof corps !== "object") return false;
  return noms.every((nom) => {
    const v = corps[nom];
    return v === undefined || v === null || typeof v === "string";
  });
}

module.exports = { champsTextuels };
