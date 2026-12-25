# Carte de la maison

Un petit site pour recevoir chez soi : les invités scannent un QR code et consultent la carte des cocktails, des plats et de la cave, laissent un avis (avec une dégustation guidée et une photo), proposent des morceaux pour la playlist et trouvent le Wi-Fi. L'hôte range ses fiches, choisit ce qui est à la carte ce soir, garde ses sélections de soirée et sa liste de courses.

Le site est servi par GitHub Pages. Son contenu vit dans une base Firebase (Firestore) : **ce dépôt ne contient que le code**, jamais la carte, le Wi-Fi, les avis ni les photos.

## Qui voit quoi

- **Tout le monde** peut ouvrir le site, et n'y voit qu'une question secrète.
- **Les invités** qui donnent la bonne réponse (ou qui scannent le QR code affiché chez l'hôte) voient la carte, le Wi-Fi, les avis, les photos et les morceaux. La réponse sert à calculer la clé sous laquelle la carte est rangée dans la base : sans elle, la base ne donne rien.
- **L'hôte** se connecte avec son compte Google. Les règles de la base (`firestore.rules`) ne laissent que ce compte modifier la carte et lire ses notes personnelles (préparations, prix, lieux d'achat, stock).

La question secrète est une porte, pas un coffre-fort : une réponse trop facile à deviner peut être trouvée par essais. L'hôte peut la changer à tout moment dans Réglages ; les téléphones déjà entrés doivent alors répondre de nouveau.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `index.html`, `app.css` | La page et son habillage |
| `app.js` | Toute la logique et l'interface |
| `backend-firebase.js` | Le seul fichier qui parle à Firebase |
| `main.js` | Le démarrage : relie la page à sa base |
| `config.js` | La configuration Firebase du projet (ce n'est pas un secret) |
| `firestore.rules` | Les règles de sécurité à coller dans la console Firebase |

## Mise en route

1. **Firebase** : créer un projet, y créer une base Firestore (édition Standard, mode production), activer la connexion Google (Authentication, Sign-in method) et ajouter l'adresse du site aux domaines autorisés (Authentication, Settings, Authorized domains).
2. **Configuration** : enregistrer une application Web dans le projet et recopier son bloc `firebaseConfig` dans `config.js`.
3. **Règles** : coller le contenu de `firestore.rules` dans Firestore Database, onglet Règles, après avoir remplacé `ADRESSE_GOOGLE_DE_L_HOTE` par l'adresse Google de l'hôte, puis publier.
4. **GitHub Pages** : Settings, Pages, « Deploy from a branch », branche `main`, dossier racine.
5. **Première ouverture** : ouvrir le site, toucher « Espace hôte », se connecter avec le compte Google de l'hôte, choisir la question et sa réponse. Le QR code à afficher se trouve ensuite dans Réglages.

## Ce que le site appelle à l'extérieur

- Firebase (base de données et connexion Google de l'hôte) ;
- Google Fonts, pour les caractères ;
- cdnjs, pour le générateur de QR codes (chargé seulement quand un QR code s'affiche) ;
- le service de recherche de Deezer (`api.deezer.com`), quand un invité cherche un morceau : le texte tapé part chez Deezer, rien d'autre ;
- celui d'Apple (`itunes.apple.com`), une fois le morceau choisi, pour obtenir son lien direct dans Apple Music : le titre et l'artiste partent chez Apple, rien d'autre. Si Apple refuse (il limite ces demandes), le téléphone de l'hôte redemande plus tard, depuis l'espace hôte. Il sert aussi de secours à la recherche quand Deezer ne répond pas : le texte tapé part alors chez Apple.
- l'app Raccourcis de l'appareil de l'hôte, s'il y a activé le bouton « Ajouter » des morceaux proposés : le site ouvre un lien `shortcuts://` qui lance son raccourci « Carte maison » avec l'identifiant du morceau chez Apple, et ce raccourci ajoute le morceau à sa playlist. Le réglage reste sur l'appareil, rien d'autre ne part.

## Le bouton « Ajouter » (facultatif, iPhone de l'hôte)

Aucune page web ne peut ajouter un morceau à une playlist d'Apple Music ; l'app Raccourcis le peut. Dans l'espace hôte, la liste des morceaux proposés montre un bouton « Ajouter » sur les titres qui ont leur lien direct. Le raccourci à créer une fois, nommé exactement « Carte maison » :

1. action « Rechercher dans l'iTunes Store » : dans son champ, « Entrée de raccourci » ; Catégorie « Musique », Rechercher par « Identifiant du produit » ;
2. action « Ajouter à la playlist » : choisir la playlist ;
3. action « Ouvrir l'app » : choisir le navigateur où s'ouvre la carte.

Le raccourci ne répond rien au site : le titre est coché quand l'hôte revient sur la page après avoir ouvert Raccourcis. Si le raccourci a affiché une erreur, il suffit de décocher le titre.

Sur un appareil d'Apple, le bouton est proposé d'emblée ; la case permet de le retirer. Il n'existe que pour les titres présents dans l'iTunes Store, le magasin où se cherchent les liens directs et où le raccourci retrouve le morceau : ce magasin ne contient pas tout Apple Music. Les autres titres s'ouvrent par « Chercher dans Apple Music » et s'ajoutent à la main.
