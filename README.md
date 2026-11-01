<p align="center">
  <img src="docs/images/logo.png" width="112" alt="">
</p>

<h1 align="center">Casier</h1>

<p align="center">
  Range tes titres likés Spotify dans des playlists thématiques,<br>
  en confiant le jugement à Claude.
</p>

<p align="center">
  <b>Français</b> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <img src="docs/images/app-accueil.png" width="205" alt="Accueil">
  <img src="docs/images/app-tri.png" width="205" alt="Tri">
  <img src="docs/images/app-titre.png" width="205" alt="Titre à l'unité">
  <img src="docs/images/app-reglages.png" width="205" alt="Réglages">
</p>

<p align="center">
  <img src="docs/images/bureau.png" width="820" alt="Casier sur ordinateur">
</p>

---

Un titre peut appartenir à plusieurs playlists, et aucun titre n'est laissé de côté.
Ligne de commande, site web et apps Android et Linux, sur le même moteur.

```bash
python main.py fetch    # lit tes titres likés
python main.py sort     # les classe — n'écrit que des fichiers
python main.py import out/playlists.json   # crée les playlists sur ton compte
```

Rien n'est créé sur ton compte tant que tu ne lances pas `import`.

## Pourquoi Claude plutôt que l'API Spotify

Spotify a supprimé l'accès aux *audio features* (energy, danceability, valence,
tempo) pour les nouvelles applications fin 2024. Et même du temps où elles
existaient, aucune API ne savait dire qu'un morceau est un classique, un troll,
ou vient d'une bande originale de série.

Le tri se fait donc en deux étages :

| Étage | Ce qu'il décide | Comment |
|---|---|---|
| Règles | décennies (1950s → 2020s), « très vieux » | date de sortie de l'album |
| Claude | mood, genre, classiques, troll, films et séries… | jugement sémantique sur les métadonnées |

## Les quatre surfaces

| | Pour quoi faire |
|---|---|
| **CLI** | le moteur complet, scriptable, idéal pour la première grosse passe |
| **Site web** | les écrans de l'app dans un navigateur |
| **App Android** | depuis Spotify, « Partager → Casier » range un titre en un geste |
| **App Linux** | les mêmes écrans dans une vraie fenêtre, installée en `.deb` |

Les quatre partagent `service.py` et `jobs.py` : un tri lancé depuis le téléphone
se suit depuis l'ordinateur, et réciproquement.

## Playlists générées

**Moods** — Chill · Vibe · Fête · Mélancolie · Énergie · Romance
**Genres** — Rap US · Rap UK · Rap FR · Pop · Rock · Metal · Électro · R&B/Soul · Jazz/Blues · Reggae/Afro · Latino · Country/Folk · Classique/Instrumental · Chanson française
**Spéciales** — Classiques · Classiques français · White girl music · Troll · Films et séries · Très vieux
**Décennies** — 1950s → 2020s

Tout est modifiable dans `spotify_sort/config.py` : ajoute une clé au bon
dictionnaire avec une description, elle est automatiquement prise en compte par
le prompt, l'export et l'import. Le site web permet la même chose sans toucher
au code.

### Régler le remplissage

`TOLERANCE` dans `config.py` :

- `"large"` (défaut) — playlists bien remplies : plusieurs moods et genres par
  titre, et une correspondance raisonnable suffit pour les catégories spéciales.
- `"stricte"` — un seul mood, un seul genre, et uniquement les évidences.

### Playlists de référence

Le meilleur moyen de cadrer une catégorie floue est de montrer des exemples
plutôt que de les décrire. `REFERENCE_PLAYLISTS` associe une playlist existante
de ton compte à une catégorie :

```python
REFERENCE_PLAYLISTS = {
    "white girl music vieux": "white-girl-music",
}
```

Ses titres sont injectés dans le prompt comme référence faisant autorité : le
modèle en déduit l'esprit commun et l'applique largement, y compris à des
artistes absents de ta liste.

## Installation

```bash
pip install -r requirements.txt
```

### 1. App Spotify

Crée une app sur <https://developer.spotify.com/dashboard>, ajoute cette
Redirect URI **exactement** :

```
http://127.0.0.1:8888/callback
```

Puis :

```bash
export SPOTIFY_CLIENT_ID=ton_client_id
```

Pas de client secret : l'outil utilise le flow OAuth PKCE. Le token est mis en
cache dans `secrets/token.json` et rafraîchi automatiquement.

### 2. Clé API Claude

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

(ou `ant auth login`, que le SDK détecte tout seul).

## Utilisation

```bash
# 1. Récupérer les titres likés (et les genres des artistes)
python main.py fetch

# 2. Trier et exporter — n'écrit que des fichiers, ne touche pas au compte
python main.py sort

# Test rapide sur 40 titres avant de lancer sur toute la bibliothèque
python main.py sort --limit 40

# 3. Voir ce que l'import ferait, sans rien créer
python main.py import out/playlists.json --dry-run

# 4. Créer les playlists sur ton compte
python main.py import out/playlists.json

# Ou seulement certaines
python main.py import out/playlists.json --only troll white-girl-music rap-us
```

### Trier un titre à l'unité

Pour un morceau découvert après coup, sans relancer tout le classement :

```bash
# Dit dans quelles playlists il va, sans rien modifier
python main.py track "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT"

# Et l'y ajoute réellement
python main.py track "https://open.spotify.com/track/..." --add

# Plusieurs d'un coup
python main.py track LIEN1 LIEN2 LIEN3 --add
```

Accepte un lien `open.spotify.com` (avec ou sans `?si=`, y compris les URL
`/intl-xx/`), une URI `spotify:track:…` ou un ID brut. Avec `--add`, un titre
déjà présent n'est pas ajouté deux fois, et les playlists absentes de ton compte
sont signalées plutôt que créées.

### Cohérence avec les Titres likés

Tout morceau rangé dans une playlist est aussi ajouté aux Titres likés s'il n'y
est pas déjà. Pour rattraper l'existant :

```bash
python main.py sync-likes --dry-run   # liste sans rien modifier
python main.py sync-likes             # like les manquants
```

> Ces opérations exigent le scope `user-library-modify`. Un token obtenu avant
> son ajout ne l'a pas : l'outil le détecte et redemande une autorisation.

### Fichiers produits

| Fichier | Contenu |
|---|---|
| `out/liked.json` | cache brut des titres likés |
| `out/playlists.json` | le classement — c'est ce fichier que `import` consomme |
| `out/tracks.csv` | une ligne par titre avec ses playlists, pour relire dans un tableur |

Comme `playlists.json` est un simple fichier texte, tu peux le corriger à la
main avant l'import : déplacer un titre, vider une playlist, renommer.

## Site web

Le serveur sert lui-même l'interface de l'app, sur la même adresse que l'API :
mêmes écrans, barre latérale, grille large. Connexion avec `WEB_PASSWORD`. Le
jeton reste dans l'onglet et disparaît à sa fermeture.

```bash
cd mobile && npm run export:web
cp -r dist-web ../web
```

Le dossier `web/` n'est pas suivi par git. `SPOTIFY_SORT_WEB` permet de le placer
ailleurs. Sans lui, le site répond 503 et l'API continue de marcher.

### Sécurité

- Pas de cookie : l'interface s'authentifie par jeton porteur, comme le téléphone.
- `WEB_PASSWORD` obligatoire, 12 caractères au moins, tentatives limitées.
- La liaison Spotify part de `POST /api/v1/spotify/link`, protégée par jeton. Le
  retour sur `/spotify/callback` est validé par un `state` à usage unique, valable
  10 minutes.
- CSP stricte sur chaque réponse.

## App Android

Le geste qui la justifie : depuis Spotify, « Partager → Casier » classe le titre
et l'ajoute aux playlists comme aux likés, sans quitter l'app.

```
mobile/    projet Expo — voir mobile/README.md
api.py     API JSON /api/v1 consommée par l'app
```

L'app s'authentifie avec le même `WEB_PASSWORD`, échangé une fois contre un
jeton conservé dans le stockage sécurisé du téléphone. Le serveur est joint en
TLS avec un certificat auto-signé que l'app est **seule** à accepter : les
autorités système sont explicitement exclues pour cet hôte.

L'adresse du serveur n'a pas de valeur par défaut utilisable — le dépôt publie
`192.0.2.10`, une adresse de documentation. Renseigne la tienne à la
construction :

```bash
export SPOTIFY_SORT_HOST=ton.serveur SPOTIFY_SORT_PORT=8000
npx expo prebuild --platform android --clean
```

## App Linux

La même interface que l'app Android, dans une fenêtre Electron : grille large,
barre latérale, clic droit ou Suppr pour retirer un titre, Ctrl+V sur l'écran
Titre.

```bash
cd desktop
npm install
SPOTIFY_SORT_HOST=ton.serveur SPOTIFY_SORT_PORT=8000 npm run paquet
sudo apt install ./out/casier_*.deb
```

La construction a besoin de `mobile/assets/ca.crt`. Le jeton est chiffré par le
trousseau du système. Sans trousseau, il reste en mémoire et le mot de passe est
redemandé à chaque lancement : il n'est jamais écrit en clair.

## Langues

L'app et le site sont bilingues français / anglais. L'app suit la langue du
téléphone, avec un choix explicite dans Réglages ; le site suit la langue du navigateur et l'en-tête
`Accept-Language` du navigateur.

Ne sont **pas** traduits, délibérément : les noms de playlists, qui sont les
noms réels sur ton compte Spotify et que l'import retrouve par leur nom, et les
descriptions de catégories, qui constituent le prompt envoyé à Claude.

## Architecture

```
spotify_sort/service.py   tâches métier, aucune dépendance Flask
webapp.py                 façade HTML : Jinja, session cookie, CSRF
api.py                    façade JSON : jeton porteur, erreurs à codes stables
spotify_sort/jobs.py      tâches longues en arrière-plan, journal consultable
```

### Tests

```bash
python -m pytest          # API, jobs, service, non-régression du panel, traductions
cd mobile && npm test     # client API, couleurs, catalogue de messages
cd mobile && npx tsc --noEmit
```

## Dépannage

```bash
python main.py doctor
```

Teste un par un chaque droit d'accès — scopes du token, lecture du profil, de la
bibliothèque et des playlists, accès au catalogue, et création d'une playlist de
test aussitôt supprimée. Chaque ligne indique ✓ ou ✗ avec le message exact de
Spotify, ce qui localise précisément un `403`.

### Migration Web API du 9 mars 2026

Spotify a supprimé plusieurs endpoints d'écriture. Cet outil utilise les
remplaçants :

| Supprimé (403 pour tous) | Remplaçant utilisé ici |
|---|---|
| `POST /users/{id}/playlists` | `POST /me/playlists` |
| `POST /playlists/{id}/tracks` | `POST /playlists/{id}/items` |
| `PUT /me/tracks` | `PUT /me/library?uris=spotify:track:…` |
| `GET /artists?ids=…` | `GET /artists/{id}`, une requête par artiste |

Deux changements de forme faciles à manquer : `PUT /me/library` attend des
**URI complets en paramètre de requête** (`uris=`), pas des identifiants nus dans
le corps, et plafonne à 40 par appel. Et **tous** les endpoints groupés par
`ids=` ont disparu — il faut une requête par élément.

Un `403` à l'écriture avec l'un des chemins de gauche dans l'URL signale du code
resté sur l'ancienne API.

### `403` à la création alors que toutes les lectures passent

Le token est valide et le chemin est le bon ; le blocage est côté compte ou app.
`doctor` affiche le corps brut de la réponse et donne un `curl` prêt à coller
pour reproduire hors de l'outil. Même 403 en curl ⇒ ce n'est pas le code.

1. **App en Development Mode** : dashboard Spotify → ton app → *User Management*.
   Ton compte doit y figurer avec le nom d'affichage **et** l'e-mail exacts.
2. **Compte incapable de créer une playlist** : vérifie à la main sur
   open.spotify.com. Un compte enfant ou géré ne le peut pas.
3. **Mauvais compte connecté** : `doctor` affiche l'identifiant vu par l'API.

### `403` sur `/v1/artists`

C'est l'étape qui récupère les genres des artistes. Elle est facultative :
l'outil bascule sur des requêtes artiste par artiste, et si c'est aussi refusé
il continue sans genres. La classification se fait alors sur titre / artiste /
album / année, ce qui reste l'essentiel du signal.

Si tu changes les scopes dans `config.py`, supprime `secrets/token.json`
pour forcer une nouvelle autorisation — le token en cache garde les anciens.

## Notes

- L'import **saute** toute playlist dont le nom existe déjà sur ton compte —
  aucune playlist existante n'est modifiée ou écrasée.
- L'import est reprenable : une playlist en échec est signalée et les suivantes
  continuent. Après trois échecs d'affilée il s'arrête, le problème étant global.
- Les playlists sont créées en privé (`PLAYLIST_PUBLIC` dans `config.py`, ou
  `--public`).
- Coût Claude : les titres partent par lots de 40 avec le prompt en cache.
  Compte quelques dizaines de centimes pour ~1000 titres.
- Un lot en échec est retenté deux fois. S'il échoue encore, le tri s'arrête et
  le classement précédent reste intact. Un titre refusé par Claude garde
  seulement ses casiers par règle.
- `fetch` écrit `liked.json` **avant** d'aller chercher les genres : un échec à
  cette étape ne fait jamais reperdre les titres déjà récupérés.

## Licence

MIT — voir [LICENSE](LICENSE).

Ce projet n'est ni affilié à Spotify ni à Anthropic. « Spotify » est une marque
déposée de Spotify AB, employée ici uniquement pour désigner le service.
