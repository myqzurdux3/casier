# Casier : correctifs, refonte et app Linux — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corriger les bugs de l'audit, imposer l'identité « bac à vinyles » et livrer une app Linux installée, cliente du serveur existant.

**Architecture:** Le moteur Python reste la seule logique métier. Les écrans vivent dans `mobile/` et sont exportés sur le web pour la coque Electron de `desktop/`. Le processus principal d'Electron fait les requêtes pour épingler l'autorité privée.

**Tech Stack:** Python 3 / Flask, Expo / React Native, react-native-web, react-native-svg, Electron, electron-builder.

**Spec:** `docs/superpowers/specs/2026-11-01-casier-refonte-design.md`

## Global Constraints

- Inchangés : `expo.slug`, `expo.scheme`, `android.package`, keystore, service `spotify-sort`, `/opt/spotify-sort`.
- API uniquement additive. `--workers 1` conservé. Interface bilingue fr/en.
- Aucun test automatisé ne touche Spotify ou le vrai serveur.
- Aucun secret ni adresse réelle dans le dépôt public.
- Branche `refonte-casier`, commit par tâche, aucun push sans demande.
- Version 0.6.0 partout à la fin.

## Review Focus

1. `playlists.json`, `liked.json` ou `settings.json` corrompus : `/status`, l'accueil et le démarrage répondent sans erreur 500.
2. Noms de casier très longs ou compteur à 3 chiffres : la pochette tronque, rien ne déborde ni ne se chevauche.
3. Serveur injoignable avec des données en cache : elles restent affichées, avec un bandeau d'erreur.
4. Aucun classement, zéro titre, zéro casier : la grille affiche un état vide utile.
5. `safeStorage` indisponible sous Linux : l'app PC fonctionne et redemande le mot de passe, sans écrire le jeton en clair.

---

## Chantier 1 : correctifs

### Task 1: Sécurité et robustesse du panel et de l'API

**Files:** Modify `webapp.py`, `api.py`, `spotify_sort/cli.py`. Test `tests/test_panel.py`, `tests/test_api_auth.py`.

- [ ] Tests qui échouent : `next=//evil`, `next=/\evil` et `next=https://evil` redirigent vers `/` ; mot de passe `é` donne 401 sur l'API et un formulaire avec erreur sur le panel ; CSRF non ASCII donne 400 ; en-têtes `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` présents.
- [ ] `_safe_next(target: str) -> str | None` dans `webapp.py`. Comparaisons sur `.encode()`. `after_request` pour les en-têtes.
- [ ] Le `curl` du doctor CLI affiche `$TOKEN` au lieu du jeton.
- [ ] `pytest` passe, commit.

### Task 2: Réglages validés

**Files:** Modify `spotify_sort/config.py`, `spotify_sort/service.py`, `api.py`. Test `tests/test_api_tracks.py` ou nouveau `tests/test_settings.py`.

**Interfaces:** Produit `config.validate_settings(data: dict) -> None`, lève `ValueError`.

- [ ] Tests : `categories`, `reference_playlists`, `playlist_prefix`, `playlist_public`, `tolerance` de mauvais type donnent 400 et rien n'est écrit ; `settings.json` de forme invalide au chargement ne lève pas ; deuxième processus démarre.
- [ ] Valider avant écriture dans `update_settings`, attraper `(ValueError, OSError, AttributeError, TypeError)` dans `load_settings`, rejeter un fichier invalide en le validant avant `apply_settings`.
- [ ] Tests passent, commit.

### Task 3: Import : sélection vide et réglage public

**Files:** Modify `webapp.py`, `api.py`, `templates/result.html`, `spotify_sort/i18n.py`. Test `tests/test_panel.py`, `tests/test_api_jobs.py`.

- [ ] Tests : panel sans `keys` sur `import` ne lance aucun job et affiche `flash.aucune_selection` ; `public` absent de l'API passe `None` ; `PLAYLIST_PUBLIC=True` pré-coche la case ; case décochée donne `False` via un champ caché `public_present=1`.
- [ ] `public = body["public"] if "public" in body else None`. `keys` validé comme liste de chaînes.
- [ ] Tests passent, commit.

### Task 4: Jobs atomiques et journal exact

**Files:** Modify `spotify_sort/jobs.py`, `api.py`, `webapp.py`. Test nouveau `tests/test_jobs.py`.

**Interfaces:** `jobs.start(name, fn, *args, **kw) -> Job` lève `jobs.Busy(job)` si un job tourne. `Job.snapshot(since)` calcule `lines` et `next` sous un seul verrou et ne publie que des lignes complètes tant que le job tourne ; le reste du tampon est publié à la fin.

- [ ] Tests : aucune ligne doublée avec écriture fractionnée ; 20 threads, un seul job démarré ; tampon final publié à l'arrêt.
- [ ] Implémenter, adapter `_start` et `start_job`. Tests passent, commit.

### Task 5: Écritures atomiques et token

**Files:** Create `spotify_sort/fichiers.py`. Modify `service.py`, `export.py`, `config.py`, `auth.py`, `apitokens.py`, `cli.py`. Test nouveau `tests/test_fichiers.py`.

**Interfaces:** `fichiers.ecrire_json(path, data)`, `fichiers.ecrire_texte(path, text, mode=None)`, via fichier temporaire voisin puis `os.replace`. `fichiers.lire_json(path)` retourne `None` si le fichier est absent ou illisible.

- [ ] Tests : échec pendant l'écriture laisse l'ancien fichier ; `service.status()` et `/result` survivent à un JSON tronqué (`/result` répond `no_result`) ; deux retraits concurrents gardent les deux ; deux refresh concurrents n'appellent Spotify qu'une fois.
- [ ] Verrou `service._RESULT_LOCK`. Verrou `auth._LOCK` avec relecture du fichier avant `_refresh`.
- [ ] Tests passent, commit.

### Task 6: Lots Claude et titre à l'unité

**Files:** Modify `spotify_sort/classify.py`, `spotify_sort/service.py`. Test nouveau `tests/test_classify.py`, `tests/test_service.py`.

**Interfaces:** `class Refus(RuntimeError)`. `_classify_batch` lève `Refus` sur `stop_reason == "refusal"` et `ValueError` si la réponse omet un index. `_classer_lot(client, tracks, offset, prompt) -> dict[int, list[str]]` gère 2 retentatives et la coupe en deux.

- [ ] Tests : erreur transitoire puis succès ; 3 échecs lèvent `ClassificationError` et `playlists.json` reste identique ; titre omis retenté ; refus sur 40 titres isole le titre fautif, qui n'a que ses casiers par règle et est nommé dans le journal ; `classify_one` : une playlist en erreur donne `failed` et la suivante est tentée.
- [ ] Implémenter, supprimer le message de classement partiel, tests passent, commit.

### Task 7: Modèle Claude et version du SDK

**Files:** Modify `spotify_sort/config.py`, `spotify_sort/classify.py`, `requirements.txt`.

- [ ] Charger le skill `claude-api`, vérifier modèle et paramètres de `_classify_batch`.
- [ ] Corriger si besoin, fixer la version minimale du SDK. Tests passent, commit.

### Task 8: Relecture restante et traductions

**Files:** `tests/`, `mobile/tests/`, `docs/`, `mobile/README.md`, `eas.json`, `tsconfig.json`, `README*.md`, `templates/settings.html`, `templates/job.html`, `spotify_sort/i18n.py`.

- [ ] Lire tous ces fichiers. Corriger ou noter chaque anomalie dans le compte rendu.
- [ ] Traduire les textes en dur du panel. `job.html` continue de sonder après une panne réseau, avec reprise après 5 s.
- [ ] README alignés sur `secrets/`. Test i18n : aucune clé `panel.*` utilisée sans traduction. Commit.

### Task 9: Dépendances mobiles

**Files:** Modify `mobile/package.json`, `mobile/package-lock.json`.

- [ ] `npm ci`, `npm test`, `npm run typecheck` pour un état de référence.
- [ ] Monter Expo sur le SDK stable courant avec `npx expo install --fix`, typecheck et tests, `npm audit`. Commit.

### Task 10: Bugs mobiles

**Files:** Modify `mobile/lib/api.ts`, `mobile/lib/auth.tsx`, `mobile/app/(tabs)/_layout.tsx`, `mobile/app/_layout.tsx`, `mobile/app/(tabs)/track.tsx`, `mobile/app/job.tsx`, `mobile/app/(tabs)/result.tsx`, `mobile/lib/messages.ts`. Test `mobile/tests/api.test.js`, `mobile/tests/messages.test.js`.

**Interfaces:** `api.isSessionPerdue(err)`. `ApiError` porte une clé de message `messageKey`, traduite à l'affichage pour les erreurs locales.

- [ ] Tests : `Unable to resolve host … No address associated with hostname` donne `network` ; `Trust anchor for certification path not found` donne `certificate`.
- [ ] Garde `<Redirect href="/login">` dans `(tabs)/_layout.tsx` si `!signedIn`, `session.clear()` sur `onUnauthorized`.
- [ ] Composant `PartageRacine` sous `AuthProvider` : reçoit le partage et navigue vers `/track?lien=…`. `track.tsx` lit ce paramètre.
- [ ] `job.tsx` s'arrête sur `not_found` et `bad_token`. Index des titres en largeur minimale, sans retour à la ligne.
- [ ] Tests et typecheck passent, commit.

## Chantier 2 : identité et refonte

### Task 11: Logo et icônes

**Files:** Create `docs/brand/logo.svg`. Modify `mobile/tools/make-icons.py`, `mobile/assets/*.png`, `docs/images/logo.png`. Create `static/logo.svg`, `static/favicon.png`, `desktop/build/icons/`.

- [ ] Dessiner le logo selon la géométrie de la spec, avec suréchantillonnage ×4. Générer Android, adaptive dans la zone sûre, splash, favicon, icônes Linux 16 à 512.
- [ ] Contrôler visuellement 24 px et 1024 px, ajuster la variante 16–24 px si besoin. Commit.

### Task 12: Palette, thème et composants

**Files:** Modify `spotify_sort/colors.py`, `mobile/lib/categoryColor.ts`, `mobile/lib/theme.ts`, `tests/test_colors.py`, `mobile/tests/categoryColor.test.js`. Create `mobile/components/Pochette.tsx`, `mobile/components/Icones.tsx`, `mobile/components/Touche.tsx`, `mobile/components/Confirmation.tsx`. Replace `mobile/components/Swatch.tsx`.

**Interfaces:** `categoryColor(key): string`. `discPosition(key): 0|1|2|3`, dérivée de `hash >>> 8`, jumelle Python `disc_position`. `<Pochette casier taille onPress/>`. `<Touche>` : Pressable avec retour visuel. `useConfirmation()` : `demander({titre, message, confirmer, onConfirmer})`.

- [ ] Tests : 16 teintes ; table de clés partagée Python/TS ; contraste de `#171513` sur chaque teinte ≥ 4,5:1 ; nom de 80 caractères tronqué par `numberOfLines`.
- [ ] Implémenter, ajouter `react-native-svg`. Commit.

### Task 13: Serveur rapide

**Files:** Modify `spotify_sort/service.py`, `api.py`, `tests/test_api_tracks.py`.

**Interfaces:** `GET /api/v1/result/summary` → `{track_count, playlists:[{key,name,count}]}`. `GET /result` envoie `ETag`, 304 sur `If-None-Match`. `service.load` mémorise selon `(mtime_ns, taille)` ; le résultat est considéré en lecture seule, et `remove_from_result` copie avant de modifier.

- [ ] Tests : résumé exact ; 304 ; ETag change après un retrait ; relecture après modification du fichier ; résumé sans résultat donne `no_result`.
- [ ] Implémenter, commit.

### Task 14: Cache et navigation mobile

**Files:** Create `mobile/lib/cache.ts`, `mobile/app/casier/[key].tsx`. Modify `mobile/lib/api.ts`, `mobile/app/_layout.tsx`, `mobile/app/(tabs)/_layout.tsx`.

**Interfaces:** `useDonnee<T>(cle, charger): {donnee, erreur, chargement, rafraichir}` : rendu immédiat depuis la mémoire, mise à jour en fond, données gardées sur erreur. `api.getResultSummary()`. `getResult` envoie `If-None-Match` et réutilise le document en mémoire. Vider le cache à la déconnexion.

- [ ] Tests node de `cache` (fichier sans JSX `lib/cacheCore.ts`) : donnée gardée sur erreur, requêtes simultanées mutualisées, purge.
- [ ] Icônes d'onglet distinctes, plus de double titre. Commit.

### Task 15: Écrans refaits

**Files:** Modify tous les écrans de `mobile/app/`, `mobile/lib/messages.ts`. Create `mobile/components/Grille.tsx`.

- [ ] Accueil : chiffres, Trier, grille, tâches. Casiers : grille et état vide. Détail : `FlatList`, petites pochettes des autres casiers, retrait par appui long avec `useConfirmation`.
- [ ] Titre et Réglages restylés. Connexion avec logo. Interrupteur animé.
- [ ] Progression : `FlatList`, barre calculée depuis les lignes `lot n/m`, suivi suspendu si on remonte, bouton vers le résultat.
- [ ] Transitions ≤ 200 ms, `AccessibilityInfo.isReduceMotionEnabled` respecté, rôles et libellés.
- [ ] Typecheck et tests passent, commit.

### Task 16: Panel

**Files:** Modify `static/style.css`, `templates/*.html`, `webapp.py`.

- [ ] Couleurs de la spec, logo, favicon.
- [ ] Un seul formulaire de retrait rempli à la volée. Test : page résultat sans formulaire `rm-`.
- [ ] Tests passent, commit.

## Chantier 3 : app Linux

### Task 17: Export web et abstraction de plateforme

**Files:** Create `mobile/lib/stockage.ts`, `mobile/lib/stockage.web.ts`, `mobile/lib/partage.tsx`, `mobile/lib/partage.web.tsx`. Modify `mobile/lib/session.ts`, `mobile/lib/i18n.tsx`, `mobile/lib/api.ts`, `mobile/app.config.js`, `mobile/package.json`.

**Interfaces:** `stockage.lire/ecrire/effacer`. `api.configure({transport})`, `Transport = (req: {method, url, headers, body}) => Promise<{status, text}>`. `window.casier` : `{requete(req), stockage:{lire,ecrire,effacer}, ouvrirPanel(url)}`.

- [ ] Test : transport injecté reçoit méthode, URL et corps ; fonctionnement par défaut inchangé.
- [ ] Ajouter `react-native-web`, `react-dom`. `npx expo export --platform web` réussit. Commit.

### Task 18: Interface large

**Files:** Create `mobile/lib/largeur.ts`, `mobile/components/BarreLaterale.tsx`. Modify `(tabs)/_layout.tsx`, écrans.

- [ ] À partir de 900 px : barre latérale, 4 à 6 pochettes. Clic droit et Suppr pour retirer. Ctrl+V sur Titre. Bouton « Ouvrir le panel » en cas de compte non lié.
- [ ] Vérifier dans un navigateur à 900, 1400 et 390 px. Commit.

### Task 19: Coque Electron

**Files:** Create `desktop/package.json`, `desktop/main.js`, `desktop/preload.js`, `desktop/pont.js`, `desktop/tests/pont.test.js`.

**Interfaces:** `pont.creerPont({ca, hote, port}) -> requete(req)`, `pont.verifierRequete(req, baseUrl)`.

- [ ] Tests avec faux serveur TLS local : autorité connue acceptée ; certificat inconnu rejeté ; `http:` refusé ; chemin hors `/api/v1/` refusé ; hôte différent de l'adresse enregistrée refusé.
- [ ] `main.js` : protocole `app://`, `contextIsolation`, `sandbox`, CSP, navigation bloquée, `safeStorage`, Wayland.
- [ ] Test : `safeStorage` indisponible n'écrit rien sur disque.
- [ ] Lancement réel, capture d'écran. Commit.

### Task 20: Paquet `.deb`

**Files:** Create `desktop/electron-builder.yml`. Modify `.gitignore`.

- [ ] Construire le `.deb`, vérifier avec `dpkg-deb -c` et `-I` : icônes, entrée de lanceur, `StartupWMClass`.
- [ ] Commit.

### Task 21: Finitions

**Files:** Modify `spotify_sort/__init__.py`, `mobile/app.config.js`, `mobile/package.json`, `desktop/package.json`, `README.md`, `README.en.md`, `mobile/README.md`, `docs/images/*`.

- [ ] Version 0.6.0, `versionCode` 2. README et captures.
- [ ] `pytest`, tests mobiles, typecheck, tests desktop, export web, `grep` de secrets. Revue finale de la branche. Commit.

### Task 22: Déploiement

Attend l'accord de l'utilisateur et ses accès, selon la section 9 de la spec.
