# Casier : correctifs, refonte « bac à vinyles » et app Linux

Date : 2026-11-01. Statut : à valider. Remplace `REFONTE-CASIER.md` sur tout ce
qui touche à l'apparence.

## 1. Intention

Casier est un outil personnel : il range les titres likés Spotify dans des
playlists thématiques, avec Claude comme juge. Il marche, mais il a des bugs
réels, il paraît figé, son logo ne dit rien, et il n'existe pas d'app pour PC.

Le but : une app fiable, vivante et agréable, reconnaissable d'un coup d'œil, et
utilisable aussi bien sur le téléphone que sur le PC Linux de l'utilisateur.

## 2. Objectifs

1. Corriger les bugs de l'audit, avec un test de non-régression pour chacun.
2. Terminer la relecture ligne par ligne.
3. Imposer une nouvelle identité : logo B et direction « bac à vinyles ».
4. Rendre l'app sensiblement plus fluide, à l'usage réel.
5. Livrer une app Linux installée, qui se connecte au serveur existant.
6. Déployer sur le serveur à la toute fin, avec les accès fournis alors.

## 3. Non-objectifs

- Faire tourner le moteur sur le PC : l'app PC est un client du serveur.
- Réécrire le moteur de classement ou changer sa taxonomie.
- Windows, macOS, iOS, RPM, Flatpak, mise à jour automatique.
- Refondre la structure du panel web : il change de couleurs et de logo.
- Porter la liaison OAuth Spotify dans l'app PC : le panel la garde.
- Lecture audio, pochettes réelles d'albums, nouvelles fonctions métier.

## 4. Ce qui serait un échec, même si tout « marche »

- Une ressemblance avec l'identité Spotify (logo, vert, nom).
- Une régression du partage Android, du certificat épinglé ou de la signature.
- Une mise à jour qui force à réinstaller l'APK.
- Deux interfaces à maintenir pour mobile et PC.
- Des animations qui ralentissent au lieu de fluidifier.
- Des secrets ou l'adresse réelle du serveur dans le dépôt, qui est public.

## 5. Contraintes

- Ne changent pas : `expo.slug`, `expo.scheme`, `android.package`, le keystore,
  le nom du service `spotify-sort`, les chemins `/opt/spotify-sort`.
- Le mot Spotify ne désigne que le service tiers.
- Évolutions de l'API additives : un ancien APK doit continuer à fonctionner.
- `--workers 1` reste obligatoire : les jobs vivent en mémoire.
- L'interface reste bilingue français/anglais.
- Les noms de playlists et les descriptions de catégories ne se traduisent pas.
- Aucun test automatisé ne touche le vrai compte Spotify ni le vrai serveur. Les
  contrôles réels sont manuels, après le déploiement.

## 6. Chantier 1 : correctifs

Sur une branche dédiée. Chaque bug suit le même ordre : test qui échoue,
correction, test qui passe.

### Bugs à corriger

| Bug | Emplacement | Comportement attendu |
|---|---|---|
| Redirection ouverte après connexion | `webapp.py:307` | `next` n'accepte qu'un chemin local. `//hôte` et `/\hôte` sont refusés. |
| Mot de passe ou jeton CSRF non ASCII : erreur 500 | `api.py:134`, `webapp.py:276`, `:301` | Comparaison sur des octets. Un mauvais mot de passe donne 401, ou la page d'erreur prévue. |
| Réglages empoisonnés : serveur qui ne redémarre plus | `service.update_settings`, `config.apply_settings` | Validation stricte de la forme avant écriture, 400 sinon. Au chargement, tout fichier invalide est ignoré sans plantage. |
| Import vide qui importe tout | `webapp.py` route `run` | Depuis le panel, aucune case cochée donne un message et aucun job. Dans l'API, `keys` absent veut dire « tout ». |
| Réglage « Publiques » ignoré | `api.py:199`, `webapp.py:386`, `result.html` | `public` absent donne `None`, donc la valeur du réglage. La case du panel est pré-cochée d'après ce réglage. |
| Jeton révoqué : app bloquée | `lib/auth.tsx`, `(tabs)/_layout.tsx` | Une garde sur les onglets renvoie vers la connexion, et le jeton stocké est effacé. |
| Partage Spotify qui ne mène pas à l'écran Titre | `(tabs)/track.tsx`, racine | La réception du partage vit à la racine et navigue vers Titre, à froid comme à chaud. À confirmer sur téléphone. |
| Lots Claude échoués sans alerte | `classify.py`, `service.task_sort`, `cli.py` | Voir ci-dessous. |
| DNS pris pour une erreur de certificat | `api.ts:155` | Seuls les vrais messages TLS donnent `certificate`. Test avec le message Android réel. |
| Boucle infinie sur un job purgé | `job.tsx` | Sur `not_found` ou `bad_token`, le suivi s'arrête et l'écran l'explique. |
| Journal doublé | `jobs.py` | Curseur et lignes lus sous le même verrou, sans ligne partielle publiée deux fois. |
| Deux jobs simultanés possibles | `jobs.py`, `api.py`, `webapp.py` | Vérification et démarrage atomiques dans `jobs.start`. |
| Écritures JSON non atomiques | `service.py`, `export.py`, `config.py` | Écriture dans un fichier temporaire puis `os.replace`. Verrou autour du retrait d'un titre. |
| Rafraîchissements concurrents du token | `auth.py` | Verrou, et relecture du fichier avant d'appeler Spotify. |
| Échec partiel d'un titre à l'unité | `service.classify_one` | Une playlist en erreur donne la ligne `failed`, les suivantes sont tentées. |
| Index à 3 chiffres coupé | `result.tsx` | Largeur d'index adaptée. Le filtre sans issue disparaît avec la refonte du chantier 2 : pas de correctif séparé. |
| Textes non traduits | `settings.html`, `job.html`, `api.ts`, `networkError` | Passent par les catalogues. |
| `README` périmés sur l'emplacement du token | `README*.md` | Alignés sur `secrets/`. |

Décision pour les lots échoués (choix de conception) :

- Un lot échoue s'il lève une erreur, ou si sa réponse omet un titre demandé.
- Chaque lot est retenté deux fois. S'il reste en échec pour une raison technique
  (réseau, quota, réponse illisible, titre omis), le job se termine en erreur et
  `playlists.json` n'est pas touché. Un classement partiel écrasait jusqu'ici un
  bon classement sans le dire. Il n'y a pas de reprise sur les lots réussis.
- Un refus de Claude se répète souvent à l'identique : il ne doit pas bloquer tous
  les tris suivants. Le lot refusé est coupé en deux, récursivement, jusqu'à isoler
  le ou les titres en cause. Un titre refusé seul ne reçoit que ses casiers par
  règle (décennie, `divers`). Le job réussit et le journal nomme ce titre.

### Autres travaux

- **Relecture restante :** `tests/`, `mobile/tests/`, `docs/`, `mobile/README.md`,
  `eas.json`, `tsconfig.json` et la fin des README. Toute anomalie est corrigée ou
  listée dans le compte rendu final.
- **Modèle Claude :** vérifier `claude-opus-5` et les paramètres de
  `_classify_batch` avec la référence `claude-api`, puis fixer une version
  minimale correcte du SDK dans `requirements.txt`.
- **Dépendances :** monter Expo sur le SDK stable courant, dans une étape isolée,
  puis relancer `npm audit`. Les failles restantes sont listées avec leur portée.
- **En-têtes du panel :** `X-Frame-Options`, `X-Content-Type-Options`,
  `Referrer-Policy`.
- **Doctor CLI :** ne plus afficher le jeton Spotify dans la commande `curl`.

## 7. Chantier 2 : identité et refonte

### Logo

Le logo B est la source unique, en SVG dans `docs/brand/logo.svg`, grille 64 :

- plaque `#23262A`, rayon 14 ;
- disque `#D7E63B`, centre (32, 26), rayon 16, trou rayon 4 couleur plaque ;
- casier `#F2F3F4`, x 10, y 30, 44 × 22, qui cache le bas du disque ;
- fente couleur plaque, x 17, y 35, 30 × 3,5.

`mobile/tools/make-icons.py` dessine ce logo et génère toutes les tailles :
Android, adaptive (dans la zone sûre), splash, icônes Linux, `docs/images/logo.png`,
favicon du panel. Une variante simplifiée pour 16–24 px est permise si le trou
ou la fente n'y restent pas lisibles.

### Direction visuelle

Ce document prime sur `REFONTE-CASIER.md`. De l'ancienne consigne, seuls restent
le sens de l'accent, la chasse fixe pour les nombres et libellés techniques, les
teintes jamais employées pour le texte courant, et l'interrupteur carré, désormais
animé. Tout le reste est remplacé, notamment le rayon maximal de 4 et l'interdiction
des teintes en fond de bloc. Les carrés de couleur deviennent de petites pochettes
de rayon 2, dans les listes. Le bandeau de filtres disparaît : la grille de
pochettes le remplace.

- Fond `#171513`, chrome `#110F0E`, surface `#26221E`, texte `#F5F1EA`,
  atténué `#9A9288`.
- L'accent `#D7E63B` garde son sens : « on peut appuyer ». Seule une action
  principale par écran.
- Chaque casier est une pochette carrée : aplat de sa teinte, rayon 8, nom et
  compteur en bas, disque ton sur ton en haut à droite. Texte sombre, contraste
  d'au moins 4,5:1 vérifié par un test sur toute la palette.
- La position du disque dépend aussi du hachage de la clé. Deux casiers de même
  teinte restent ainsi distincts.
- Palette portée à 16 teintes, identique dans `colors.py` et `categoryColor.ts`,
  avec la table de test partagée mise à jour.
- Les couleurs de statut (erreur, avertissement) ne doivent pas se confondre avec
  les pochettes : elles ne s'emploient jamais en aplat de pochette.
- Icônes d'onglet distinctes en SVG (`react-native-svg`).
- Plus de double titre en haut d'écran.

### Écrans

- **Accueil :** chiffres, Trier avec durée estimée, grille de pochettes, autres
  tâches en liste.
- **Casiers :** grille de pochettes. Une pochette ouvre le détail du casier avec
  sa liste de titres, à la place de l'accordéon actuel.
- **Titre :** même fonction. Les casiers trouvés apparaissent en pochettes.
- **Réglages :** même fonction, même hiérarchie visuelle.
- **Progression :** barre de progression lue depuis les lots, et journal
  repliable. Le suivi automatique s'arrête si on remonte dans le journal. Un
  bouton mène au résultat une fois le job terminé.
- **Connexion :** logo en tête, sans en-tête redondant.
- **Panel web :** mêmes couleurs, logo et favicon, sans changement de structure.

### Fluidité

- Cache mémoire par écran : l'écran affiche tout de suite sa dernière donnée,
  puis se met à jour en arrière-plan.
- `ETag` et réponse 304 sur `GET /result`.
- Nouvel appel `GET /api/v1/result/summary` : clés, noms et compteurs. L'accueil
  n'a plus besoin du document entier. `service.status()` évite de relire ces
  fichiers à chaque appel, avec un cache basé sur leur date de modification.
- Erreur de rafraîchissement : les données déjà affichées restent à l'écran.
- `FlatList` ou `SectionList` à la place des `ScrollView` géants.
- Retour visuel sur chaque élément pressable, et indicateur de rafraîchissement
  réel.
- Transitions courtes, 200 ms au plus, sur le fil natif. Respect du réglage
  système de réduction des animations.
- Dans le panel, un seul formulaire de retrait, rempli à la volée, à la place
  d'un formulaire par titre.

Critère : une liste de 2 000 lignes s'ouvre et défile sans à-coup visible sur le
téléphone de l'utilisateur et dans l'app PC.

Accessibilité : rôles et libellés sur les éléments pressables, cibles de 44 px,
contraste AA sur le texte, navigation clavier sur PC.

## 8. Chantier 3 : app Linux

### Architecture

Dossier `desktop/` : une coque Electron autour de l'export web de `mobile/`. Les
écrans restent dans `mobile/`, sans duplication.

- Export avec `expo export --platform web`, en ajoutant `react-native-web` et
  `react-dom`.
- Particularités par plateforme dans des fichiers `.web.ts(x)` : stockage,
  partage (absent), confirmations.
- Dialogue de confirmation maison sur les deux plateformes, car `Alert.alert`
  ne fait rien sur le web.
- L'export est chargé par un protocole interne `app://`, pas par `file://`.

### Réseau et sécurité

Le renderer ne parle jamais directement au serveur. `api.ts` reçoit un transport
interchangeable. Sur PC, il passe par le preload vers le processus principal, qui
fait la requête avec Node. C'est ce qui permet d'épingler l'autorité privée et
d'éviter CORS.

- `mobile/assets/ca.crt` est embarqué à la construction, comme pour l'APK.
- Même règle qu'Android : pour l'hôte configuré, seule cette autorité est
  acceptée. Les autres hôtes passent par les autorités système. HTTP refusé.
- Le pont IPC n'accepte que les chemins `/api/v1/` de l'adresse enregistrée.
- `contextIsolation` et `sandbox` actifs, `nodeIntegration` coupé, CSP stricte,
  navigation et ouverture de fenêtres bloquées.
- Le jeton est chiffré avec `safeStorage` d'Electron. Si aucun trousseau n'est
  disponible, l'app ne le garde pas sur disque et redemande le mot de passe.
- Le mot de passe sert à obtenir le jeton, comme sur le téléphone. Il n'est
  jamais stocké.

### Interface PC

- Dès 900 px de large : barre latérale à la place des onglets, grille de 4 à 6
  pochettes selon la largeur, minimum de fenêtre 900 × 600.
- Clic droit et touche Suppr pour retirer un titre. L'appui long reste sur mobile.
- Coller un lien Spotify depuis l'écran Titre avec Ctrl+V.
- Barre de titre système de GNOME, pas de barre maison.
- Un bouton ouvre le panel dans le navigateur pour lier Spotify.

### Paquet

- `.deb` x86-64 produit par `electron-builder`, version alignée sur le reste du
  projet.
- Entrée dans le lanceur, icônes de toutes tailles, `StartupWMClass` cohérent.
- Fonctionne nativement sous Wayland (Ubuntu 26.04, GNOME).
- L'adresse du serveur vient de `SPOTIFY_SORT_HOST` et `SPOTIFY_SORT_PORT` à la
  construction, comme pour l'APK. Elle reste modifiable à l'écran de connexion.
- `desktop/out/` ignoré par git.

## 9. Déploiement final

Rien ne touche au serveur avant cette étape, et elle commence par un accord
explicite de l'utilisateur.

- Accès par clé SSH temporaire de préférence à un mot de passe dans la
  conversation. La clé est retirée à la fin.
- Sauvegarde de `out/`, `secrets/` et `/etc/spotify-sort.env`, puis mise à jour
  du code et des dépendances, puis redémarrage du service.
- Les certificats ne sont pas régénérés : cela invaliderait l'APK et l'app PC.
- Vérification de `WEB_PASSWORD`, de `HOST` et d'`ALLOW_INSECURE` sur le serveur.
  La valeur de test est remplacée si elle est en service.
- Ordre : serveur d'abord, puis APK et `.deb`. Le serveur évolue de façon
  additive, donc l'ancien APK continue de marcher, et les clients n'ont pas besoin
  de gérer un ancien serveur.
- Le `versionCode` Android augmente pour que l'APK s'installe par-dessus le
  précédent. Si l'APK a un défaut, le correctif passe par un `versionCode` supérieur.

## 10. Vérification

- `pytest`, tests mobiles et `tsc --noEmit` passent à chaque étape.
- Tests dédiés pour le pont IPC : hôte, chemin, méthode refusés, certificat
  inconnu rejeté par un faux serveur TLS local.
- Lancement réel de l'app PC et captures d'écran.
- Installation du `.deb`, lancement depuis le lanceur, connexion au vrai serveur.
- Sur téléphone : ce qui ne peut pas se vérifier sur émulateur, notamment le
  partage Spotify. Ce contrôle revient à l'utilisateur, et il est signalé comme
  tel dans le compte rendu.

## 11. Organisation

Une branche dédiée, des commits par étape. Rien n'est poussé sur le dépôt public
sans demande. La version passe à 0.6.0 partout (`spotify_sort`, `mobile`,
`desktop`). Les captures et le README sont refaits à la fin, en français et en
anglais.

## 12. Laissé au constructeur

- Les valeurs exactes des 16 teintes, dans le respect du contraste.
- La bibliothèque d'animation : `Animated` de React Native si cela suffit,
  Reanimated sinon.
- La forme exacte du cache mémoire.
- Les noms de fichiers et de composants.

## 13. Choix de conception à relire

Ces choix viennent de la conception, pas de l'utilisateur : Electron, `.deb`,
ordre des chantiers, traitement des lots échoués et des refus, passage à 16
teintes, détail du casier sur écran séparé, retrait du bandeau de filtres, éléments
gardés de `REFONTE-CASIER.md`, panel limité aux couleurs et au logo, barre de titre
système, serveur déployé avant l'APK, version 0.6.0.
