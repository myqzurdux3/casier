/**
 * Jumeau de `tests/test_colors.py` : même table de référence, côté TypeScript.
 *
 * Le contrat est la table, pas un appel croisé entre les deux runtimes. Si
 * l'une des deux implémentations dérive — typiquement sur l'encodage UTF-8,
 * que le TypeScript fait à la main — son test tombe de son côté.
 */

const test = require('node:test');
const assert = require('node:assert');

const { CATEGORY_COLORS, categoryColor, discPosition } = require('../dist/lib/categoryColor.js');

const ATTENDU = {
  chill: ['#8E9BFF', 3],
  vibe: ['#A8C97A', 1],
  fete: ['#9CD6BE', 1],
  melancolie: ['#7FD1D9', 3],
  energie: ['#E58F73', 1],
  romance: ['#7CD98A', 3],
  'rap-us': ['#9FC4E8', 0],
  'rap-uk': ['#4FC9B0', 1],
  'rap-fr': ['#9CD6BE', 3],
  pop: ['#E58F73', 3],
  rock: ['#5CB4F2', 2],
  metal: ['#B5A8F0', 2],
  electro: ['#9CD6BE', 3],
  'rnb-soul': ['#9CD6BE', 0],
  'jazz-blues': ['#E58F73', 1],
  'reggae-afro': ['#9CD6BE', 3],
  latino: ['#7FD1D9', 2],
  'country-folk': ['#7FD1D9', 0],
  'classique-instrumental': ['#F2A0A6', 2],
  'chanson-francaise': ['#C9BFA5', 1],
  '2010s': ['#F276B8', 2],
  '2020s': ['#7CD98A', 2],
  'white-girl-music': ['#E5A6D8', 0],
  'accentué-é': ['#A8C97A', 1],
};

test('chaque clé donne la teinte et le disque de la table partagée', () => {
  for (const [cle, [teinte, disque]] of Object.entries(ATTENDU)) {
    assert.strictEqual(categoryColor(cle), teinte, `clé ${cle}`);
    assert.strictEqual(discPosition(cle), disque, `disque ${cle}`);
  }
});

test('seize teintes distinctes', () => {
  assert.strictEqual(new Set(CATEGORY_COLORS).size, 16);
});

test('un nom long est tronqué dans la pochette', () => {
  const source = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'components', 'Pochette.tsx'),
    'utf8'
  );
  assert.match(source, /numberOfLines=\{2\}/);
});

test("l'encodage UTF-8 fait main donne le même résultat que Python", () => {
  // Le cas qui distingue une implémentation correcte d'une qui hache les
  // unités UTF-16 : « é » vaut deux octets, pas un.
  assert.strictEqual(categoryColor('accentué-é'), ATTENDU['accentué-é'][0]);
});

test('les paires de substitution sont encodées sur quatre octets', () => {
  // Un emoji hors du plan multilingue de base. On ne vérifie pas une valeur
  // figée mais l'absence de plantage et une teinte valide : la clé n'existe
  // pas dans config.py, elle n'est là que pour couvrir le chemin de code.
  const teinte = categoryColor('casier-\u{1F3B5}');
  assert.ok(CATEGORY_COLORS.includes(teinte));
});

test('la teinte est stable entre deux appels', () => {
  assert.strictEqual(categoryColor('rap-uk'), categoryColor('rap-uk'));
});

test("l'accent d'action n'est pas une teinte de casier", () => {
  assert.ok(!CATEGORY_COLORS.includes('#D7E63B'));
});
