/** Pont vers le serveur, contre un vrai serveur TLS local. */

const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');

const { creerPont, estDeLApp, panelAutorise, verifierRequete } = require('../pont.js');

const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'casier-pont-'));
const chemin = (nom) => path.join(dossier, nom);

function openssl(...args) {
  execFileSync('openssl', args, { cwd: dossier, stdio: 'ignore' });
}

function autorite(nom) {
  openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${nom}`,
    '-keyout', `${nom}.key`, '-out', `${nom}.crt`);
  return fs.readFileSync(chemin(`${nom}.crt`));
}

let serveur;
let baseUrl;
let ca;
let autreCa;

before(async () => {
  ca = autorite('ca-casier');
  autreCa = autorite('ca-etrangere');
  fs.writeFileSync(chemin('san.cnf'), 'subjectAltName=IP:127.0.0.1\n');
  openssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=127.0.0.1',
    '-keyout', 'serveur.key', '-out', 'serveur.csr');
  openssl('x509', '-req', '-in', 'serveur.csr', '-CA', 'ca-casier.crt', '-CAkey', 'ca-casier.key',
    '-CAcreateserial', '-days', '2', '-extfile', 'san.cnf', '-out', 'serveur.crt');

  serveur = https.createServer(
    { key: fs.readFileSync(chemin('serveur.key')), cert: fs.readFileSync(chemin('serveur.crt')) },
    (req, res) => {
      let corps = '';
      req.on('data', (morceau) => (corps += morceau));
      req.on('end', () => {
        if (req.url === '/api/v1/lent') return;
        res.writeHead(200, { 'Content-Type': 'application/json', ETag: '"v1"' });
        res.end(JSON.stringify({ methode: req.method, corps, auth: req.headers.authorization }));
      });
    }
  );
  await new Promise((resolve) => serveur.listen(0, '127.0.0.1', resolve));
  baseUrl = `https://127.0.0.1:${serveur.address().port}`;
});

after(() => {
  serveur.closeAllConnections();
  serveur.close();
});

const pontAvec = (autoriteDeConfiance, hote = '127.0.0.1') =>
  creerPont({ ca: autoriteDeConfiance, hote, adresse: () => baseUrl });

test('autorité connue acceptée, corps et en-têtes transmis', async () => {
  const reponse = await pontAvec(ca)({
    method: 'POST',
    url: `${baseUrl}/api/v1/auth/login`,
    headers: { Authorization: 'Bearer x', 'Content-Type': 'application/json' },
    body: '{"a":1}',
  });
  assert.strictEqual(reponse.status, 200);
  assert.strictEqual(reponse.etag, '"v1"');
  assert.deepStrictEqual(JSON.parse(reponse.text), {
    methode: 'POST',
    corps: '{"a":1}',
    auth: 'Bearer x',
  });
});

test('certificat inconnu rejeté', async () => {
  await assert.rejects(
    pontAvec(autreCa)({ method: 'GET', url: `${baseUrl}/api/v1/status` }),
    /certificate/i
  );
});

test('hôte non épinglé : les autorités système ne connaissent pas le serveur', async () => {
  await assert.rejects(
    pontAvec(ca, 'autre.example')({ method: 'GET', url: `${baseUrl}/api/v1/status` }),
    /certificate/i
  );
});

test('délai dépassé rapporté comme tel', async () => {
  await assert.rejects(
    pontAvec(ca)({ method: 'GET', url: `${baseUrl}/api/v1/lent`, timeoutMs: 50 }),
    /abort/
  );
});

test('http refusé', () => {
  assert.throws(
    () => verifierRequete({ method: 'GET', url: 'http://127.0.0.1:8000/api/v1/status' }, 'https://127.0.0.1:8000'),
    /https/
  );
});

test('chemin hors de l API refusé', () => {
  assert.throws(
    () => verifierRequete({ method: 'GET', url: 'https://h.example/login' }, 'https://h.example'),
    /Chemin/
  );
});

test('remontée de chemin normalisée puis refusée', () => {
  assert.throws(
    () => verifierRequete({ method: 'GET', url: 'https://h.example/api/v1/../../login' }, 'https://h.example'),
    /Chemin/
  );
});

test('hôte différent de l adresse enregistrée refusé', () => {
  assert.throws(
    () => verifierRequete({ method: 'GET', url: 'https://autre.example/api/v1/status' }, 'https://h.example'),
    /Hôte/
  );
});

test('port différent refusé', () => {
  assert.throws(
    () => verifierRequete({ method: 'GET', url: 'https://h.example:9/api/v1/status' }, 'https://h.example:8000'),
    /Hôte/
  );
});

test('méthode refusée', () => {
  assert.throws(
    () => verifierRequete({ method: 'TRACE', url: 'https://h.example/api/v1/status' }, 'https://h.example'),
    /Méthode/
  );
});

test('seule l interface de l app est reconnue comme telle', () => {
  assert.strictEqual(estDeLApp('app://casier/dashboard'), true);
  assert.strictEqual(estDeLApp('app://autre/'), false);
  assert.strictEqual(estDeLApp('https://casier/'), false);
  assert.strictEqual(estDeLApp('file:///etc/passwd'), false);
  assert.strictEqual(estDeLApp('nimportequoi'), false);
});

test('le panel ne s ouvre qu en https sur l adresse enregistrée', () => {
  assert.strictEqual(panelAutorise('https://h.example:8/', 'https://h.example:8'), true);
  assert.strictEqual(panelAutorise('https://autre.example/', 'https://h.example'), false);
  assert.strictEqual(panelAutorise('file:///etc/passwd', 'file:///tmp/x'), false);
  assert.strictEqual(panelAutorise('smb://h/x', 'smb://h/'), false);
  assert.strictEqual(panelAutorise('nimportequoi', 'https://h.example'), false);
});
