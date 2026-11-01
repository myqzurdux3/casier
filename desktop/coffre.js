/**
 * Stockage durable de l'app de bureau.
 *
 * Seules les clés connues sont acceptées. Le jeton est chiffré avec le trousseau
 * du système. Sans trousseau, il ne vit qu'en mémoire : mieux vaut redemander le
 * mot de passe au lancement que l'écrire en clair.
 */

const fs = require('node:fs');
const path = require('node:path');

const CLE_JETON = 'spotify_sort_token';
const CLE_ADRESSE = 'spotify_sort_base_url';
const CLES_CLAIRES = new Set([CLE_ADRESSE, 'casier_language']);

/** `basic_text` : Electron « chiffre » avec une clé écrite dans son code. */
function chiffrementFiable(safeStorage, plateforme = process.platform) {
  if (!safeStorage.isEncryptionAvailable()) return false;
  if (plateforme !== 'linux') return true;
  return safeStorage.getSelectedStorageBackend() !== 'basic_text';
}

function ecrireAtomique(chemin, contenu) {
  fs.mkdirSync(path.dirname(chemin), { recursive: true, mode: 0o700 });
  const provisoire = `${chemin}.tmp`;
  fs.writeFileSync(provisoire, contenu, { mode: 0o600 });
  fs.renameSync(provisoire, chemin);
}

function creerCoffre({ dossier, safeStorage, plateforme }) {
  const fichierReglages = path.join(dossier, 'reglages.json');
  const fichierJeton = path.join(dossier, 'jeton.bin');
  let jetonEnMemoire = null;

  function lireReglages() {
    try {
      const contenu = JSON.parse(fs.readFileSync(fichierReglages, 'utf8'));
      return contenu && typeof contenu === 'object' ? contenu : {};
    } catch {
      return {};
    }
  }

  function verifierCle(cle) {
    if (cle !== CLE_JETON && !CLES_CLAIRES.has(cle)) throw new Error('Clé inconnue.');
  }

  function lireJeton() {
    if (jetonEnMemoire !== null) return jetonEnMemoire;
    if (!chiffrementFiable(safeStorage, plateforme)) return null;
    try {
      return safeStorage.decryptString(fs.readFileSync(fichierJeton));
    } catch {
      // Absent, ou trousseau changé : il suffit de se reconnecter.
      return null;
    }
  }

  return {
    lire(cle) {
      verifierCle(cle);
      if (cle === CLE_JETON) return lireJeton();
      const valeur = lireReglages()[cle];
      return typeof valeur === 'string' ? valeur : null;
    },

    ecrire(cle, valeur) {
      verifierCle(cle);
      if (typeof valeur !== 'string') throw new Error('Valeur invalide.');
      if (cle === CLE_ADRESSE && !valeur.startsWith('https://')) {
        throw new Error('Le serveur doit être en https.');
      }
      if (cle === CLE_JETON) {
        jetonEnMemoire = valeur;
        if (chiffrementFiable(safeStorage, plateforme)) {
          ecrireAtomique(fichierJeton, safeStorage.encryptString(valeur));
        }
        return;
      }
      ecrireAtomique(fichierReglages, JSON.stringify({ ...lireReglages(), [cle]: valeur }));
    },

    effacer(cle) {
      verifierCle(cle);
      if (cle === CLE_JETON) {
        jetonEnMemoire = null;
        fs.rmSync(fichierJeton, { force: true });
        return;
      }
      const { [cle]: _retire, ...reste } = lireReglages();
      ecrireAtomique(fichierReglages, JSON.stringify(reste));
    },
  };
}

module.exports = { creerCoffre, chiffrementFiable };
