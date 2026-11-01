/**
 * Requêtes vers le serveur, depuis le processus principal.
 *
 * C'est ce qui permet de faire confiance à une autorité privée sans l'installer
 * sur le système, et d'échapper à CORS. Même règle qu'Android : pour l'hôte
 * configuré, seule cette autorité est acceptée. Les autres hôtes passent par
 * les autorités système.
 */

const https = require('node:https');

const METHODES = new Set(['GET', 'POST', 'PUT', 'DELETE']);
const PREFIXE = '/api/v1/';
const REPONSE_MAX = 64 * 1024 * 1024;
const DELAI_DEFAUT_MS = 30_000;
const DELAI_MAX_MS = 180_000;

const HOTE_APP = 'casier';

/** `URL.origin` vaut « null » pour un protocole maison : on compare les parties. */
function estDeLApp(adresse) {
  try {
    const url = new URL(adresse);
    return url.protocol === 'app:' && url.host === HOTE_APP;
  } catch {
    return false;
  }
}

/** Le panel s'ouvre dans le navigateur, seulement sur l'adresse du serveur. */
function panelAutorise(adresse, adresseServeur) {
  try {
    const url = new URL(adresse);
    return url.protocol === 'https:' && url.origin === new URL(adresseServeur).origin;
  } catch {
    return false;
  }
}

/** Refuse tout ce qui n'est pas un appel à l'API de l'adresse enregistrée. */
function verifierRequete(req, baseUrl) {
  if (!req || typeof req.url !== 'string') throw new Error('Requête invalide.');
  if (!METHODES.has(req.method)) throw new Error(`Méthode refusée : ${req.method}`);

  const url = new URL(req.url);
  if (url.protocol !== 'https:') throw new Error('Seul https est accepté.');
  if (url.username || url.password) throw new Error('Identifiants refusés dans une adresse.');
  if (url.origin !== new URL(baseUrl).origin) throw new Error('Hôte non autorisé.');
  if (!url.pathname.startsWith(PREFIXE)) throw new Error('Chemin non autorisé.');
  return url;
}

function creerPont({ ca, hote, adresse }) {
  return function requete(req) {
    const url = verifierRequete(req, adresse());
    const delai = Math.min(Number(req.timeoutMs) || DELAI_DEFAUT_MS, DELAI_MAX_MS);

    return new Promise((resolve, reject) => {
      const envoi = https.request(
        url,
        {
          method: req.method,
          headers: req.headers ?? {},
          // `ca` remplace les autorités système au lieu de s'y ajouter.
          ...(url.hostname === hote ? { ca } : {}),
        },
        (reponse) => {
          const morceaux = [];
          let taille = 0;
          reponse.on('data', (morceau) => {
            taille += morceau.length;
            if (taille > REPONSE_MAX) envoi.destroy(new Error('Réponse trop volumineuse.'));
            else morceaux.push(morceau);
          });
          reponse.on('error', reject);
          reponse.on('end', () =>
            resolve({
              status: reponse.statusCode,
              text: Buffer.concat(morceaux).toString('utf8'),
              etag: reponse.headers.etag ?? null,
            })
          );
        }
      );
      // « abort » : le client y reconnaît un délai dépassé.
      envoi.setTimeout(delai, () => envoi.destroy(new Error('abort: délai dépassé')));
      envoi.on('error', reject);
      envoi.end(req.body);
    });
  };
}

module.exports = { HOTE_APP, creerPont, estDeLApp, panelAutorise, verifierRequete };
