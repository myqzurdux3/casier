/**
 * Processus principal de l'app de bureau.
 *
 * L'interface est celle de l'app mobile, exportée pour le web et servie par le
 * protocole `app://`. Elle n'a aucun accès à Node : tout passe par `preload.js`.
 */

const { app, BrowserWindow, Menu, ipcMain, net, protocol, safeStorage, session, shell } =
  require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { creerCoffre } = require('./coffre');
const { HOTE_APP, creerPont, estDeLApp } = require('./pont');

const CLE_ADRESSE = 'spotify_sort_base_url';
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  // react-native-web injecte ses styles dans une balise <style>.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

// Largeur reprise par `mobile/components/Grille.tsx`.
const ASCENSEURS = `
  * { scrollbar-gutter: stable; scrollbar-color: auto; }
  ::-webkit-scrollbar { width: 10px; height: 10px; background: transparent; }
  ::-webkit-scrollbar-thumb { background: #4a4540; border-radius: 5px; border: 2px solid #1c1a18; }
  ::-webkit-scrollbar-button { display: none; }
`;

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// Wayland natif, barre de titre dessinée par GNOME.
app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
app.commandLine.appendSwitch('enable-features', 'WaylandWindowDecorations');
app.setName('Casier');
app.setDesktopName('casier.desktop');

function dossierGenere() {
  if (!app.isPackaged && process.env.CASIER_GENERE) return process.env.CASIER_GENERE;
  return app.isPackaged
    ? path.join(process.resourcesPath, 'genere')
    : path.join(__dirname, 'genere');
}

/** Sert l'interface. Une route inconnue rend `index.html` : c'est une SPA. */
function servirInterface(requete) {
  const racine = path.join(dossierGenere(), 'web');
  const url = new URL(requete.url);
  if (url.host !== HOTE_APP) return new Response(null, { status: 404 });

  const demande = path.normalize(path.join(racine, decodeURIComponent(url.pathname)));
  const existe =
    demande.startsWith(racine + path.sep) &&
    fs.existsSync(demande) &&
    fs.statSync(demande).isFile();
  return net
    .fetch(pathToFileURL(existe ? demande : path.join(racine, 'index.html')).toString())
    .then((reponse) => {
      const entetes = new Headers(reponse.headers);
      entetes.set('Content-Security-Policy', CSP);
      entetes.set('X-Content-Type-Options', 'nosniff');
      return new Response(reponse.body, { status: reponse.status, headers: entetes });
    });
}

function brancherPont() {
  const genere = dossierGenere();
  const serveur = JSON.parse(fs.readFileSync(path.join(genere, 'serveur.json'), 'utf8'));
  const coffre = creerCoffre({ dossier: app.getPath('userData'), safeStorage });
  const adresse = () => coffre.lire(CLE_ADRESSE) ?? `https://${serveur.hote}:${serveur.port}`;
  const requete = creerPont({
    ca: fs.readFileSync(path.join(genere, 'ca.crt')),
    hote: serveur.hote,
    adresse,
  });

  // Une page qui ne vient pas de l'app n'a pas accès au pont.
  const garde =
    (traitement) =>
    (evenement, ...args) => {
      if (!estDeLApp(evenement.senderFrame?.url)) throw new Error('Origine refusée.');
      return traitement(...args);
    };

  ipcMain.handle('casier:requete', garde(requete));
  ipcMain.handle('casier:lire', garde(coffre.lire));
  ipcMain.handle('casier:ecrire', garde(coffre.ecrire));
  ipcMain.handle('casier:effacer', garde(coffre.effacer));
  ipcMain.handle(
    'casier:panel',
    garde(async (url) => {
      // Le lien lui-même reste dans l'adresse du serveur : rien d'autre ne sort.
      if (new URL(url).origin !== new URL(adresse()).origin) throw new Error('Adresse refusée.');
      await shell.openExternal(url);
    })
  );
}

function ouvrirFenetre() {
  const fenetre = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#171513',
    title: 'Casier',
    icon: path.join(__dirname, 'build', 'icons', '512x512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  fenetre.webContents.on('will-navigate', (evenement, url) => {
    if (!estDeLApp(url)) evenement.preventDefault();
  });
  fenetre.webContents.on('dom-ready', () => void fenetre.webContents.insertCSS(ASCENSEURS));
  fenetre.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  fenetre.loadURL(`app://${HOTE_APP}/`);
  return fenetre;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [fenetre] = BrowserWindow.getAllWindows();
    if (fenetre) {
      if (fenetre.isMinimized()) fenetre.restore();
      fenetre.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_c, _p, repondre) => repondre(false));
    protocol.handle('app', servirInterface);
    brancherPont();
    ouvrirFenetre();
  });

  app.on('window-all-closed', () => app.quit());
}
