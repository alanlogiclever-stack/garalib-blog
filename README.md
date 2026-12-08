# Blog Garalib — contenu

Articles et images du blog de [garalib.fr](https://garalib.fr/blog). Ce dépôt ne contient **que du contenu** : le site (dev, recette et production) lit `index.json`, `articles/*.json` et `images/*` directement ici, toutes les 15 minutes environ. **Publier un article = le pousser sur `main`** : il apparaît sur les trois environnements, sans déploiement.

## Ajouter un article

1. Créer `articles/<slug>.json` (format ci-dessous) et son image dans `images/`.
2. Lancer `node scripts/verifier.mjs` : vérifie tous les articles et régénère `index.json`.
3. Pousser sur `main`.

Un article dont `publieLe` est dans le futur est **programmé** : le site ne l'affiche qu'à partir de cette date et heure.
Pour retirer un article : supprimer son fichier, relancer le script, pousser.

## Format d'un article

| Champ | Règle |
|---|---|
| `slug` | identique au nom du fichier, minuscules, chiffres et tirets |
| `titre` | 60 caractères au plus, contient le mot-clé |
| `description` | 160 caractères au plus (affichée par Google) |
| `categorie` | Entretien, Pannes et voyants, Devis et factures, Contrôle technique, Pneus et freins, Budget, Réglementation, Pour les garages |
| `motCle` | la recherche visée |
| `publieLe` / `misAJourLe` | ISO avec fuseau, ex. `2026-12-08T08:00:00+01:00` |
| `image` | `{ fichier, alt, type }` : `bibliotheque/<fichier>` et `photo` (de préférence), ou `images/<slug>.svg` et `illustration` ; 1200 × 630 |
| `enBref` | exactement 5 phrases complètes (majuscule, point final, 8 mots au moins, 140 caractères au plus, sans lien ni « : ») qui résument l'article |
| `sections` | 4 au moins : `{ titre, paragraphes[], liste? }`, titres sous forme de questions |
| `aRetenir` | 3 points au moins |
| `faq` | 2 questions au moins : `{ q, r }` |
| `sources` | `{ titre, url }` officielles (Service-Public, DGCCRF, Légifrance…) |
| `auteur` | facultatif : `{ nom, fonction?, url? }`, une vraie personne de l'équipe Garalib qui signe l'article (jamais un nom inventé) ; absent : « l'équipe Garalib » |

**Longueur : 900 à 1 200 mots** (sections, « À retenir » et FAQ ; pas « En bref »), contrôlée par le script et par GitHub Actions.

Texte brut (pas de HTML ni de Markdown), à une exception : les **liens internes** `[texte](/chemin)` dans les paragraphes, les listes, « À retenir » et les réponses de FAQ.

Chemins autorisés : `/`, `/conducteurs`, `/garages`, `/tarifs`, `/application`, `/questions`, `/blog` et `/blog/<slug>` d'un article déjà publié. Tout autre lien est refusé par `scripts/verifier.mjs` (et affiché comme simple texte par le site). Maillage exigé : 2 pages du site différentes au moins, et 2 autres articles au moins (dès qu'ils existent).

Le site affiche à gauche un sommaire construit à partir des intertitres, qui suit le défilement.

## Bibliothèque d'images libres

`bibliotheque/` contient des photos liées à la voiture, au garage et à l'entretien, sous licence CC0, domaine public, CC BY ou CC BY-SA, trouvées par [Openverse](https://openverse.org) (Wikimedia exclu), recadrées en 1200 × 630 (WebP). `catalogue.json` garde pour chacune l'auteur, la licence, la source et des mots-clés ; le crédit est affiché sous la photo sur le site.

- `npm install` puis `node scripts/images.mjs trouver frein plaquettes` : chercher dans la bibliothèque ;
- `node scripts/images.mjs chercher "brake pads" 12` : nouveaux candidats dans `.candidats/` (planche de vignettes à contrôler) ;
- `node scripts/images.mjs ajouter <fichier>…` : ajouter les candidats retenus.

Photos créées (ex. devis) : `node scripts/montage-devis.mjs` pose un devis fictif (sans marque ni donnée personnelle) sur une photo de la bibliothèque **en CC0 ou dans le domaine public uniquement**. Le résultat va dans `images/` et `creations.json` et **ne porte aucun crédit**. Un fond CC BY ou CC BY-SA est refusé : il imposerait un crédit.

Refusées : personnes reconnaissables, plaques lisibles, logos et marques, noms d'entreprises réelles, scènes sans rapport.

## Charte des illustrations

Fond `#F0FDFA`, formes `#CCFBF1`, canard `#0F766E` / `#115E59`, nuit `#0F172A`, turquoise `#5EEAD4`. Style plat, sans dégradé, lisible en vignette.

## En pause jusqu'à la mise en production du site de présentation

Le rédacteur automatique (tâche cloud « Rédacteur blog Garalib ») et les messages WhatsApp (workflow « Messages WhatsApp du blog ») sont **désactivés**. Ils seront réactivés le jour où le site de présentation et le blog passeront en production.

## Messages WhatsApp

Calendrier : rédaction le mardi et le vendredi à 10:00, publication le lundi et le jeudi à 08:00 (heure de Paris).

`.github/workflows/surveiller.yml` lance `scripts/surveiller.mjs` (envoi par Green-API) :
- **contrôle KO** : dès que le rédacteur pousse `rapports/dernier-passage.json` avec le statut « echec » (raison et erreurs du contrôle) ;
- **publication** : lundi et jeudi à 08:05, message OK avec le titre et le lien de l'article du jour, ou message KO s'il n'y en a aucun ;
- **rédaction absente** : mardi et vendredi à 13:00, message KO si le rédacteur n'a poussé aucun rapport ce jour-là.

Mise en route (une fois) :
1. Créer un compte sur https://green-api.com, créer une instance avec l'offre gratuite « Developer », puis scanner le QR code avec WhatsApp (Appareils connectés › Connecter un appareil).
2. Relever dans la console : `idInstance`, `apiTokenInstance` et, s'il est indiqué, `apiUrl`.
3. Dans GitHub, Settings › Secrets and variables › Actions, créer `GREENAPI_INSTANCE`, `GREENAPI_JETON`, `WHATSAPP_TELEPHONE` (numéro qui reçoit les messages, chiffres seulement : `33612345678`) et, si besoin, `GREENAPI_URL`.
4. Actions › « Messages WhatsApp du blog » › Run workflow, message « essai ».
