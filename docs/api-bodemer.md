# Simulateur de livraison à domicile — documentation d'intégration

Destinataire : équipe technique du Groupe Bodemer.
Éditeur : Drive Line Connect (DLC).

Le simulateur affiche, sur la fiche d'un véhicule, le prix d'une livraison à domicile selon l'adresse du client et les options choisies. Il **donne un prix et rien d'autre** : aucune donnée personnelle n'est demandée, aucune simulation n'est conservée, aucune mission n'est créée.

| Légende | Sens |
|---|---|
| ✅ **Disponible en démo** | Fonctionne aujourd'hui sur l'environnement de démonstration. |
| 🕓 **Prévu** | Non réalisé. Décrit pour cadrer la suite, sans engagement de forme. |

---

## 1. Vue d'ensemble ✅

Le simulateur est une page web (`/widget-bodemer/`) affichée dans une **iframe** au-dessus de la fiche véhicule, dans une fenêtre modale. Le visiteur :

1. clique sur « Estimer ma livraison à domicile » ;
2. voit le site de départ, déjà renseigné ;
3. saisit son adresse (suggestions de la Base Adresse Nationale) ;
4. coche ses options ;
5. lit le détail du prix TTC, qui se met à jour à chaque option.

Le navigateur n'envoie que **le code du site de départ, l'adresse de livraison et les codes d'options**. Le serveur géocode l'adresse, calcule la distance routière et le prix. Aucune clé d'API n'est présente dans le navigateur.

## 2. Intégration sur bodemerauto.com ✅

### 2.1 Script d'intégration (recommandé)

```html
<script src="https://<domaine-dlc>/widget-bodemer/embed.js" defer></script>

<button type="button"
        data-bodemer-livraison
        data-site="renault-saint-gregoire"
        data-vehicle-label="Renault Clio — 18 450 km">
  Estimer ma livraison à domicile
</button>
```

Le clic ouvre la modale. Le script :
- ajuste la hauteur de l'iframe selon le contenu ;
- ferme la modale avec la touche Échap, un clic à l'extérieur ou le bouton « Fermer » du simulateur ;
- n'écoute que les messages venant de **la fenêtre de l'iframe et de l'origine DLC**.

| Attribut | Obligatoire | Rôle |
|---|---|---|
| `data-bodemer-livraison` | oui | Désigne le bouton. |
| `data-site` | oui | Code du site de départ (voir § 3). |
| `data-vehicle-label` | non | Texte affiché sous le titre (80 caractères). N'influence jamais le prix. |

### 2.2 Iframe directe

```html
<iframe src="https://<domaine-dlc>/widget-bodemer/?site=bruz-cap&vehicleLabel=Clio&parentOrigin=https%3A%2F%2Fwww.bodemerauto.com"
        title="Simulateur de livraison à domicile" width="100%" height="560"></iframe>
```

| Paramètre | Rôle |
|---|---|
| `site` | Code du site de départ. |
| `vehicleLabel` | Libellé du véhicule (facultatif). |
| `parentOrigin` | Origine de la page hôte (facultatif ; à défaut, le *referrer*). Doit figurer dans la liste autorisée. |

### 2.3 Messages envoyés à la page hôte (`postMessage`) ✅

Toujours adressés à l'**origine exacte** de la page hôte, jamais à `"*"`. Sans origine reconnue, rien n'est envoyé.

| `type` | Données | Usage |
|---|---|---|
| `bodemer:resize` | `height` (px) | Ajuster la hauteur de l'iframe. |
| `bodemer:close` | — | Fermer la modale. |

### 2.4 Affichage en iframe

La page n'est affichable que depuis `https://www.bodemerauto.com` et `https://bodemerauto.com` (`Content-Security-Policy: frame-ancestors`). Toute autre origine reçoit un refus du navigateur. Pour une page de recette, transmettre son origine à DLC.

Le reste de l'application DLC reste interdit d'iframe.

---

## 3. Sites de départ ✅

Le site est **choisi par un code**, liste gérée côté serveur. Un code inconnu est refusé.

| Code | Site | État de l'adresse |
|---|---|---|
| `bruz-cap` | Centre Auto de Préparation, Bruz (35) | **À confirmer** (centre de la commune) |
| `renault-saint-gregoire` | Renault Saint-Grégoire, Pôle Automobile (35760) | **À confirmer** |

Pour ajouter un site : transmettre le nom, la ville et l'adresse exacte.

---

## 4. API d'estimation ✅

Utilisée par le simulateur lui-même. Publique (pas de clé), limitée par IP : **60 estimations par 15 minutes** (réponse `429` au-delà ; en-têtes `RateLimit-*`).

### `POST /api/widget-bodemer/estimation`

Corps JSON (20 ko maximum). Les champs doivent avoir exactement les types indiqués ; un objet à la place d'un texte est refusé.

| Champ | Type | Obligatoire | Description |
|---|---|---|---|
| `site` | texte | oui | Code du site de départ. |
| `adresse` | texte, 5 à 200 car. | oui | Adresse de livraison (numéro, rue, code postal, ville). |
| `options` | tableau de textes (20 max) | non | Codes d'options (voir § 4.2). |

Les autres champs éventuels (coordonnées, distance, prix…) sont **ignorés** : le serveur calcule tout.

**Exemple de réponse `200`**

```json
{
  "depart":  { "code": "renault-saint-gregoire", "nom": "Renault Saint-Grégoire", "ville": "Saint-Grégoire (35)" },
  "arrivee": { "adresse": "10 Rue de Rivoli 75001 Paris" },
  "distance_km": 250,
  "inclus": ["Mise en main standard", "Plaques W garage", "Documents du véhicule",
             "Retour du convoyeur", "Péages", "Accompagnement pour les véhicules électriques"],
  "sur_devis_global": false,
  "motif": null,
  "lignes": [
    { "code": "livraison",           "libelle": "Livraison à domicile (250 km)", "categorie": "livraison", "prix_ht": 280, "prix_ttc": 336 },
    { "code": "nettoyage_exterieur", "libelle": "Nettoyage extérieur",           "categorie": "socle",     "prix_ht": 15,  "prix_ttc": 18 }
  ],
  "sur_devis": [ { "code": "livraison_express", "libelle": "Livraison express" } ],
  "total_ht": 295,
  "total_ttc": 354,
  "complet": false
}
```

| Champ | Description |
|---|---|
| `distance_km` | Distance routière, **arrondie au kilomètre supérieur**. |
| `lignes` | Postes chiffrés. `prix_ttc` est arrondi au centime par ligne. |
| `sur_devis` | Postes sans prix fixé : ils ne sont **pas** dans le total. |
| `total_ttc` | Somme des lignes TTC affichées. `total_ht` : somme des lignes HT. |
| `complet` | `false` si au moins un poste est sur devis : le total ne comprend pas tout. |
| `sur_devis_global` | `true` si toute la livraison est sur devis (aucun total, `lignes` vide). |
| `motif` | `corse`, `outre_mer` ou `distance_superieure_grille` quand `sur_devis_global` est vrai. |

**Sur devis** : Corse, outre-mer, trajet de plus de 1 000 km, et toute option dont le prix n'est pas fixé. Aucun prix n'est estimé à la place.

### 4.1 Erreurs

Format : `{ "code": "...", "error": "message affichable" }`.

| Statut | `code` | Cas |
|---|---|---|
| 400 | `requete_invalide` | JSON mal formé, champ de mauvais type, trop d'options. |
| 400 | `site_inconnu` | Code de site absent de la liste. |
| 400 | `option_inconnue` | Code d'option inconnu. |
| 400 | `adresse_invalide` | Adresse trop courte ou trop longue. |
| 413 | `requete_trop_grande` | Corps de plus de 20 ko. |
| 422 | `adresse_introuvable` | Adresse inconnue, trop vague, ou limitée à une commune. |
| 422 | `adresse_non_routable` | Aucune route à proximité de l'adresse. |
| 429 | `trop_de_requetes` | Limite de 60 estimations par 15 minutes dépassée. |
| 503 | `service_indisponible` | Calcul de distance indisponible : **aucune estimation de remplacement n'est donnée**, le client est invité à réessayer. |

### 4.2 Options

| Code | Libellé |
|---|---|
| `mise_en_main_complete` | Mise en main complète |
| `reprise_ancien_vehicule` | Reprise de votre ancien véhicule |
| `livraison_express` | Livraison express |
| `transport_plateau` | Transport sur plateau |
| `nettoyage_complet` | Nettoyage complet (extérieur et intérieur) — remplace le nettoyage extérieur |
| `appoint_carburant` | Appoint de carburant |
| `recharge_electrique` | Recharge électrique |

**Prix des options : en attente de validation.** Tant qu'un prix n'est pas fixé, l'option s'affiche « sur devis » et le total précise qu'il ne la comprend pas.

### `GET /api/widget-bodemer/config`

Renvoie les sites, les options (code, libellé, description) et la liste « inclus », pour l'affichage. Aucun prix.

---

## 5. Règles de calcul ✅

- Le prix est celui de la grille Bodemer, formule A (tout compris), affiché **TTC** (TVA 20 %).
- Un **nettoyage extérieur** est ajouté à chaque livraison.
- Sont inclus : mise en main standard, plaques W garage, documents, retour du convoyeur, péages, accompagnement électrique.
- La distance est la distance routière (OpenRouteService), arrondie au km supérieur.
- La grille, les tarifs au kilomètre et les coûts internes ne sont **jamais** renvoyés par l'API.

---

## 6. Sécurité ✅

- Aucune clé d'API dans le navigateur ; le serveur calcule tout.
- Coordonnées et prix envoyés par le navigateur ignorés.
- Types de champs contrôlés strictement ; liste blanche de sites et d'options.
- Limitation à 60 estimations / 15 min / IP.
- Affichage en iframe limité aux origines Bodemer ; `postMessage` vers l'origine exacte.
- Aucune donnée personnelle collectée, aucune simulation stockée, aucun cookie.
- Si le service de distance ne répond pas, le simulateur refuse de chiffrer plutôt que de donner un prix approximatif.
- La Base Adresse Nationale (api-adresse.data.gouv.fr) est interrogée par le navigateur pour les suggestions, et par le serveur pour le calcul.

---

## 7. Prévu 🕓

Ces éléments **ne sont pas réalisés** ; ils sont décrits pour préparer l'échange du second temps.

| Élément | Intention |
|---|---|
| **Appel serveur à serveur** | Une clé d'API par partenaire, en en-tête `Authorization: Bearer`, pour appeler l'estimation depuis le serveur de Bodemer et construire sa propre interface. |
| **Validation et transmission de la simulation** | Quand le client valide, DLC transmet à Bodemer toutes les informations nécessaires par API (véhicule, site de départ, adresse, options, prix). Format, adresse de réception, authentification et données personnelles éventuelles : **à définir ensemble**. |
| **Relecture d'une simulation validée** | `GET` d'une simulation par identifiant. Suppose un stockage, donc une décision explicite sur les données conservées. |
| **Création de la mission** | Au-delà de la simulation, hors de cette première version. |
| **Prix des options, tarif au-delà de 1 000 km** | À fournir par Bodemer. |
| **Prix affiché au client** | Tarif DLC + TVA (actuel), ou prix fixé par Bodemer : à confirmer. |

---

## 8. Environnement de démonstration ✅

- Page de démonstration (fiche véhicule fictive) : `https://<domaine-de-demonstration>/widget-bodemer/demo/`
- Simulateur seul : `https://<domaine-de-demonstration>/widget-bodemer/?site=renault-saint-gregoire`

La démo est une maquette générique : elle n'utilise ni logo ni contenu du site de Bodemer.
