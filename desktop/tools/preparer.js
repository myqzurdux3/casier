#!/usr/bin/env node
/**
 * Rassemble ce que l'app embarque : l'interface exportée, l'autorité du serveur
 * et son adresse, lue dans l'environnement comme pour l'APK.
 *
 *   SPOTIFY_SORT_HOST=192.0.2.10 SPOTIFY_SORT_PORT=8000 npm run preparer
 */

const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const racine = path.resolve(__dirname, '..');
const mobile = path.resolve(racine, '..', 'mobile');
const genere = path.join(racine, 'genere');
const ca = path.join(mobile, 'assets', 'ca.crt');

if (!fs.existsSync(ca)) {
  console.error('mobile/assets/ca.crt absent : voir mobile/assets/README.md.');
  process.exit(1);
}

execSync('npm run export:web', { cwd: mobile, stdio: 'inherit', env: process.env });

fs.rmSync(genere, { recursive: true, force: true });
fs.mkdirSync(genere, { recursive: true });
fs.cpSync(path.join(mobile, 'dist-web'), path.join(genere, 'web'), { recursive: true });
fs.copyFileSync(ca, path.join(genere, 'ca.crt'));
fs.writeFileSync(
  path.join(genere, 'serveur.json'),
  JSON.stringify({
    hote: process.env.SPOTIFY_SORT_HOST || '192.0.2.10',
    port: process.env.SPOTIFY_SORT_PORT || '8000',
  })
);
