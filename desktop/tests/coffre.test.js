/** Le jeton ne doit jamais atterrir en clair sur le disque. */

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { creerCoffre } = require('../coffre.js');

const JETON = 'spotify_sort_token';

function dossier() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'casier-coffre-'));
}

function contenuDe(chemin) {
  return fs
    .readdirSync(chemin)
    .map((nom) => fs.readFileSync(path.join(chemin, nom)).toString('latin1'))
    .join('');
}

const chiffre = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => 'gnome_libsecret',
  encryptString: (texte) => Buffer.from([...Buffer.from(texte)].reverse()),
  decryptString: (brut) => Buffer.from([...brut].reverse()).toString(),
};

const sansTrousseau = {
  isEncryptionAvailable: () => false,
  getSelectedStorageBackend: () => 'unknown',
  encryptString: () => assert.fail('ne doit pas chiffrer'),
  decryptString: () => assert.fail('ne doit pas déchiffrer'),
};

test('safeStorage indisponible : rien n écrit sur disque', () => {
  const chemin = dossier();
  const coffre = creerCoffre({ dossier: chemin, safeStorage: sansTrousseau, plateforme: 'linux' });
  coffre.ecrire(JETON, 'secret');
  assert.strictEqual(coffre.lire(JETON), 'secret');
  assert.deepStrictEqual(fs.readdirSync(chemin), []);
});

test('sans trousseau, le jeton disparaît au relancement', () => {
  const chemin = dossier();
  creerCoffre({ dossier: chemin, safeStorage: sansTrousseau, plateforme: 'linux' }).ecrire(JETON, 'x');
  const suivant = creerCoffre({ dossier: chemin, safeStorage: sansTrousseau, plateforme: 'linux' });
  assert.strictEqual(suivant.lire(JETON), null);
});

test('le repli basic_text compte comme indisponible', () => {
  const chemin = dossier();
  const faible = { ...chiffre, getSelectedStorageBackend: () => 'basic_text' };
  creerCoffre({ dossier: chemin, safeStorage: faible, plateforme: 'linux' }).ecrire(JETON, 'secret');
  assert.deepStrictEqual(fs.readdirSync(chemin), []);
});

test('avec trousseau, le jeton survit au relancement sans apparaître en clair', () => {
  const chemin = dossier();
  creerCoffre({ dossier: chemin, safeStorage: chiffre, plateforme: 'linux' }).ecrire(JETON, 'secret');
  assert.ok(!contenuDe(chemin).includes('secret'));
  const suivant = creerCoffre({ dossier: chemin, safeStorage: chiffre, plateforme: 'linux' });
  assert.strictEqual(suivant.lire(JETON), 'secret');
});

test('effacer retire le jeton du disque et de la mémoire', () => {
  const chemin = dossier();
  const coffre = creerCoffre({ dossier: chemin, safeStorage: chiffre, plateforme: 'linux' });
  coffre.ecrire(JETON, 'secret');
  coffre.effacer(JETON);
  assert.strictEqual(coffre.lire(JETON), null);
  assert.deepStrictEqual(fs.readdirSync(chemin), []);
});

test('une clé inconnue est refusée', () => {
  const coffre = creerCoffre({ dossier: dossier(), safeStorage: chiffre, plateforme: 'linux' });
  assert.throws(() => coffre.ecrire('autre', 'x'), /Clé inconnue/);
  assert.throws(() => coffre.lire('autre'), /Clé inconnue/);
});

test('un fichier de réglages corrompu ne plante pas', () => {
  const chemin = dossier();
  fs.writeFileSync(path.join(chemin, 'reglages.json'), '{coupé');
  const coffre = creerCoffre({ dossier: chemin, safeStorage: chiffre, plateforme: 'linux' });
  assert.strictEqual(coffre.lire('casier_language'), null);
});

test('une adresse non https est refusée à l écriture', () => {
  const coffre = creerCoffre({ dossier: dossier(), safeStorage: chiffre, plateforme: 'linux' });
  assert.throws(() => coffre.ecrire('spotify_sort_base_url', 'file:///tmp/x'), /https/);
  assert.throws(() => coffre.ecrire('spotify_sort_base_url', 'http://h.example'), /https/);
  coffre.ecrire('spotify_sort_base_url', 'https://h.example:8000');
  assert.strictEqual(coffre.lire('spotify_sort_base_url'), 'https://h.example:8000');
});
