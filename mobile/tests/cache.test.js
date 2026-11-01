/** Cache des écrans : garde la donnée, mutualise, se purge. */

const test = require('node:test');
const assert = require('node:assert');

const { creerCache } = require('../dist/lib/cacheCore.js');

test('une donnée chargée se relit tout de suite', async () => {
  const cache = creerCache();
  await cache.charger('a', async () => 1);
  assert.strictEqual(cache.lire('a').donnee, 1);
});

test('une erreur de rafraîchissement garde la donnée', async () => {
  const cache = creerCache();
  await cache.charger('a', async () => 1);
  await assert.rejects(
    cache.charger('a', async () => {
      throw new Error('panne');
    })
  );
  const entree = cache.lire('a');
  assert.strictEqual(entree.donnee, 1);
  assert.strictEqual(entree.erreur.message, 'panne');
});

test('un succès efface l erreur précédente', async () => {
  const cache = creerCache();
  await cache
    .charger('a', async () => {
      throw new Error('panne');
    })
    .catch(() => {});
  await cache.charger('a', async () => 2);
  assert.strictEqual(cache.lire('a').erreur, null);
});

test('les requêtes simultanées sont mutualisées', async () => {
  const cache = creerCache();
  let appels = 0;
  const charger = async () => {
    appels += 1;
    return appels;
  };
  const [x, y] = await Promise.all([cache.charger('a', charger), cache.charger('a', charger)]);
  assert.strictEqual(appels, 1);
  assert.strictEqual(x, y);
});

test('la purge vide tout et prévient les abonnés', async () => {
  const cache = creerCache();
  await cache.charger('a', async () => 1);
  let prevenu = 0;
  cache.abonner('a', () => (prevenu += 1));
  cache.purger();
  assert.strictEqual(cache.lire('a').donnee, undefined);
  assert.strictEqual(prevenu, 1);
});

test('une réponse arrivée après la purge est jetée', async () => {
  const cache = creerCache();
  let liberer;
  const enCours = cache.charger('a', () => new Promise((r) => (liberer = r)));
  cache.purger();
  liberer('compte précédent');
  await enCours;
  assert.strictEqual(cache.lire('a').donnee, undefined);
});

test('abonné retiré plus prévenu', async () => {
  const cache = creerCache();
  let prevenu = 0;
  const retirer = cache.abonner('a', () => (prevenu += 1));
  retirer();
  await cache.charger('a', async () => 1);
  assert.strictEqual(prevenu, 0);
});
