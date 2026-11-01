/** Barre de progression d'un tri, lue dans le journal. */

const test = require('node:test');
const assert = require('node:assert');

const { lireProgression } = require('../dist/lib/progression.js');

test('aucun lot, aucune barre', () => {
  assert.strictEqual(lireProgression(['Récupération…']), null);
});

test('compte les lots finis', () => {
  assert.deepStrictEqual(lireProgression(['  lot 1/4 ✓', '  lot 3/4 ✓']), { faits: 2, total: 4 });
});

test('un lot retenté ne compte pas deux fois', () => {
  assert.deepStrictEqual(
    lireProgression(['  lot 2/4 ✓', '  nouvel essai après une erreur : x', '  lot 2/4 ✓']),
    { faits: 1, total: 4 }
  );
});

test('une ligne qui ressemble sans finir par la coche est ignorée', () => {
  assert.strictEqual(lireProgression(['  lot 2/4 en échec : panne']), null);
});
