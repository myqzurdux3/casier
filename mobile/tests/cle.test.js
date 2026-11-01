/** Clé d'une nouvelle catégorie, dérivée de son nom. */

const assert = require('node:assert');
const path = require('node:path');
const { test } = require('node:test');

const { cleDepuisNom } = require(path.join(__dirname, '..', 'dist', 'lib', 'cle.js'));

test('minuscules, sans accents ni espaces', () => {
  assert.strictEqual(cleDepuisNom('Électro Été', []), 'electro-ete');
});

test('une clé déjà prise reçoit un suffixe', () => {
  assert.strictEqual(cleDepuisNom('Rock', ['rock', 'rock-2']), 'rock-3');
});

test('un nom sans lettre garde une clé utilisable', () => {
  assert.strictEqual(cleDepuisNom('🎵', []), 'categorie');
});
