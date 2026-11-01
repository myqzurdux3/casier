/** Seule porte entre l'interface et le processus principal. */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('casier', {
  requete: (req) => ipcRenderer.invoke('casier:requete', req),
  stockage: {
    lire: (cle) => ipcRenderer.invoke('casier:lire', cle),
    ecrire: (cle, valeur) => ipcRenderer.invoke('casier:ecrire', cle, valeur),
    effacer: (cle) => ipcRenderer.invoke('casier:effacer', cle),
  },
  ouvrirPanel: (url) => ipcRenderer.invoke('casier:panel', url),
});
