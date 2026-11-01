/**
 * Tests du client API contre un vrai serveur HTTP local.
 *
 * Le client est la seule partie de l'app qui puisse échouer silencieusement :
 * un code d'erreur mal lu et l'utilisateur voit « erreur interne » là où le
 * serveur disait « reconnecte Spotify ». D'où des tests sur le contrat, pas
 * sur les écrans.
 *
 *   node --test tests/
 *
 * Le module est en TypeScript : on teste la version compilée par tsc. Sans elle
 * le test échoue, un saut silencieux ferait croire à une couverture.
 */

const assert = require('node:assert');
const http = require('node:http');
const { test, before, after, describe } = require('node:test');
const path = require('node:path');

let api;
try {
  api = require(path.join(__dirname, '..', 'dist', 'lib', 'api.js'));
} catch {
  console.error('dist/lib/api.js absent — lance `npx tsc --outDir dist` avant.');
  process.exit(1);
}

let server;
let baseUrl;
let handler = () => ({ status: 200, body: {} });

before(async () => {
  server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;

    const reply = handler({ method: req.method, url: req.url, body, headers: req.headers });
    res.writeHead(reply.status, {
      'Content-Type': reply.raw ? 'text/html' : 'application/json',
      ...reply.headers,
    });
    res.end(reply.status === 304 ? undefined : (reply.raw ?? JSON.stringify(reply.body)));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  api.configure({ baseUrl, token: 'jeton-de-test' });
});

after(() => server.close());

describe('client API', () => {
  test('login renvoie et mémorise le jeton', async () => {
    handler = ({ body }) => ({
      status: 200,
      body: { token: `jeton-pour-${body.password}` },
    });
    const token = await api.login('secret', 'test');
    assert.strictEqual(token, 'jeton-pour-secret');
  });

  test('le jeton part en en-tête Authorization', async () => {
    let vu = null;
    handler = ({ headers }) => {
      vu = headers.authorization;
      return { status: 200, body: { liked_count: 0 } };
    };
    await api.getStatus();
    assert.strictEqual(vu, 'Bearer jeton-pour-secret');
  });

  test('les codes d erreur du serveur sont préservés', async () => {
    handler = () => ({
      status: 409,
      body: { error: { code: 'spotify_disconnected', message: 'Aucun compte lié.' } },
    });
    await assert.rejects(api.getStatus(), (error) => {
      assert.strictEqual(error.code, 'spotify_disconnected');
      assert.strictEqual(error.message, 'Aucun compte lié.');
      assert.strictEqual(error.status, 409);
      return true;
    });
  });

  test('job_busy transporte l identifiant du job en cours', async () => {
    handler = () => ({
      status: 409,
      body: { error: { code: 'job_busy', message: 'déjà en cours', job_id: 'abc123' } },
    });
    await assert.rejects(api.startJob('fetch'), (error) => {
      assert.strictEqual(error.jobId, 'abc123');
      return true;
    });
  });

  test('un 401 déclenche le rappel de déconnexion', async () => {
    let deconnecte = false;
    api.configure({ token: 'périmé', onUnauthorized: () => (deconnecte = true) });
    handler = () => ({
      status: 401,
      body: { error: { code: 'bad_token', message: 'Jeton invalide.' } },
    });

    await assert.rejects(api.getStatus());
    assert.strictEqual(deconnecte, true);
  });

  test('une réponse non-JSON ne fait pas planter le client', async () => {
    api.configure({ token: 'jeton' });
    handler = () => ({ status: 502, raw: '<html>Bad Gateway</html>' });

    await assert.rejects(api.getStatus(), (error) => {
      assert.strictEqual(error.code, 'internal');
      assert.match(error.message, /Bad Gateway/);
      return true;
    });
  });

  test('serveur injoignable donne une erreur réseau distincte', async () => {
    api.configure({ baseUrl: 'http://127.0.0.1:1' });
    await assert.rejects(api.getStatus(), (error) => {
      assert.strictEqual(error.code, 'network');
      assert.strictEqual(error.isTransient, true);
      return true;
    });
    api.configure({ baseUrl });
  });

  test('le curseur since est transmis', async () => {
    let vue = null;
    handler = ({ url }) => {
      vue = url;
      return { status: 200, body: { lines: [], next: 0 } };
    };
    await api.getJob('job1', 42);
    assert.strictEqual(vue, '/api/v1/jobs/job1?since=42');
  });

  test('les identifiants sont échappés dans l URL', async () => {
    let vue = null;
    handler = ({ url }) => {
      vue = url;
      return { status: 200, body: {} };
    };
    await api.removeFromResult('rap/us', 'a b');
    assert.strictEqual(vue, '/api/v1/result/rap%2Fus/a%20b');
  });

  for (const [panne, code] of [
    ['Unable to resolve host "casier.example": No address associated with hostname', 'network'],
    ['Network request failed', 'network'],
    ['Trust anchor for certification path not found', 'certificate'],
    ['Hostname casier.example not verified', 'certificate'],
    ['java.security.cert.CertPathValidatorException', 'certificate'],
  ]) {
    test(`panne « ${panne} » classée ${code}`, async () => {
      const vraiFetch = globalThis.fetch;
      globalThis.fetch = async () => {
        throw new Error(panne);
      };
      try {
        await assert.rejects(api.getStatus(), (error) => {
          assert.strictEqual(error.code, code);
          return true;
        });
      } finally {
        globalThis.fetch = vraiFetch;
      }
    });
  }

  test('les erreurs locales portent une clé traduisible', async () => {
    api.configure({ baseUrl: 'http://127.0.0.1:1' });
    await assert.rejects(api.getStatus(), (error) => {
      assert.strictEqual(error.messageKey, 'erreur.injoignable');
      return true;
    });
    api.configure({ baseUrl });
  });

  test('isSessionPerdue distingue le jeton refusé des autres erreurs', () => {
    assert.strictEqual(api.isSessionPerdue(new api.ApiError('bad_token', 'x', 401)), true);
    assert.strictEqual(api.isSessionPerdue(new api.ApiError('network', 'x')), false);
    assert.strictEqual(api.isSessionPerdue(new Error('x')), false);
  });

  test('getResult réutilise le document sur un 304', async () => {
    const document = { track_count: 1, playlists: [], tracks: {} };
    let recu = null;
    handler = ({ headers }) => {
      recu = headers['if-none-match'] ?? null;
      return recu
        ? { status: 304 }
        : { status: 200, body: document, headers: { ETag: '"v1"' } };
    };
    assert.deepStrictEqual(await api.getResult(), document);
    assert.strictEqual(recu, null);
    assert.deepStrictEqual(await api.getResult(), document);
    assert.strictEqual(recu, '"v1"');
  });

  test('changer de jeton oublie le document', async () => {
    let recu = 'non appelé';
    handler = ({ headers }) => {
      recu = headers['if-none-match'] ?? null;
      return { status: 200, body: { track_count: 0, playlists: [], tracks: {} } };
    };
    api.configure({ token: 'autre-compte' });
    await api.getResult();
    assert.strictEqual(recu, null);
  });

  test('un retrait met à jour le document mémorisé', async () => {
    api.configure({ token: 'jeton' });
    handler = () => ({
      status: 200,
      body: { track_count: 1, playlists: [], tracks: {} },
      headers: { ETag: '"v2"' },
    });
    await api.getResult();
    handler = () => ({ status: 200, body: { track_count: 0, playlists: [], tracks: {} } });
    await api.removeFromResult('a', 'b');
    let recu = 'non appelé';
    handler = ({ headers }) => {
      recu = headers['if-none-match'] ?? null;
      return { status: 200, body: { track_count: 0, playlists: [], tracks: {} } };
    };
    await api.getResult();
    assert.strictEqual(recu, null);
  });

  test('getResultSummary lit le résumé', async () => {
    let vue = null;
    handler = ({ url }) => {
      vue = url;
      return { status: 200, body: { track_count: 0, playlists: [] } };
    };
    await api.getResultSummary();
    assert.strictEqual(vue, '/api/v1/result/summary');
  });

  test('un transport injecté reçoit méthode, URL et corps', async () => {
    const recus = [];
    api.configure({
      token: 'jeton',
      transport: async (req) => {
        recus.push(req);
        return { status: 200, text: JSON.stringify({ liked_count: 7 }), etag: null };
      },
    });
    const statut = await api.startJob('sort', { limit: 3 });
    api.configure({ transport: null });

    assert.deepStrictEqual(statut, { liked_count: 7 });
    assert.strictEqual(recus[0].method, 'POST');
    assert.strictEqual(recus[0].url, `${baseUrl}/api/v1/jobs/sort`);
    assert.strictEqual(recus[0].body, JSON.stringify({ limit: 3 }));
    assert.strictEqual(recus[0].headers.Authorization, 'Bearer jeton');
  });

  test('un transport qui échoue donne une erreur réseau classée', async () => {
    api.configure({
      transport: async () => {
        throw new Error('Trust anchor for certification path not found');
      },
    });
    await assert.rejects(api.getStatus(), (error) => {
      assert.strictEqual(error.code, 'certificate');
      return true;
    });
    api.configure({ transport: null });
  });
});

test('une requête attend la relecture de la session', async () => {
  let liberer;
  const preparation = new Promise((resolve) => (liberer = resolve));
  api.configure({
    baseUrl: '',
    preparation,
    transport: async () => ({ status: 200, text: '{"ok":true}', etag: null }),
  });

  const requete = api.getStatus();
  api.configure({ baseUrl: 'https://serveur.example', token: 'jeton' });
  liberer();
  await requete;

  api.configure({ preparation: null, transport: null });
});

test('une relecture de session en échec ne bloque pas les requêtes', async () => {
  api.configure({
    baseUrl: 'https://serveur.example',
    preparation: Promise.reject(new Error('trousseau fermé')),
    transport: async () => ({ status: 200, text: '{"ok":true}', etag: null }),
  });

  await api.getStatus();

  api.configure({ preparation: null, transport: null });
});

test('lier le compte demande l adresse au serveur', async () => {
  const vus = [];
  api.configure({
    baseUrl: 'https://serveur.example',
    token: 'jeton',
    transport: async (req) => {
      vus.push(`${req.method} ${req.url}`);
      return { status: 200, text: '{"url":"https://accounts.spotify.com/authorize?x=1"}', etag: null };
    },
  });

  const { url } = await api.lierSpotify();
  await api.delierSpotify();

  assert.strictEqual(url, 'https://accounts.spotify.com/authorize?x=1');
  assert.deepStrictEqual(vus, [
    'POST https://serveur.example/api/v1/spotify/link',
    'DELETE https://serveur.example/api/v1/spotify/link',
  ]);
  api.configure({ transport: null });
});
