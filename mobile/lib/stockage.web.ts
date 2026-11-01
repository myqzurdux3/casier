/**
 * Variante web de `stockage.ts`, pour deux publics.
 *
 * Dans l'app de bureau, tout passe par `window.casier`, exposé par le preload
 * d'Electron : le processus principal chiffre le jeton et fait les requêtes.
 *
 * Sur le site, servi par le serveur lui-même, l'adresse est celle de la page et
 * le jeton reste dans l'onglet : il disparaît quand on le ferme.
 */

import type { Transport } from './api';

interface PontCasier {
  requete: Transport;
  stockage: {
    lire(cle: string): Promise<string | null>;
    ecrire(cle: string, valeur: string): Promise<void>;
    effacer(cle: string): Promise<void>;
  };
  ouvrirLien(url: string): Promise<void>;
}

const pont = (globalThis as { casier?: PontCasier }).casier;
const memoire = new Map<string, string>();

// Largeur reprise par `components/Grille.tsx`.
const STYLE_GLOBAL = `
  html, body { background: #171513; }
  * { scrollbar-gutter: stable; }
  ::-webkit-scrollbar { width: 10px; height: 10px; background: transparent; }
  ::-webkit-scrollbar-thumb { background: #4a4540; border-radius: 5px; border: 2px solid #1c1a18; }
  ::-webkit-scrollbar-button { display: none; }
`;

if (typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = STYLE_GLOBAL;
  document.head.appendChild(style);
}

/** `sessionStorage` peut lever une exception : navigation privée, site bloqué. */
function onglet(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export async function lire(cle: string): Promise<string | null> {
  if (pont) return pont.stockage.lire(cle);
  try {
    return onglet()?.getItem(cle) ?? memoire.get(cle) ?? null;
  } catch {
    return memoire.get(cle) ?? null;
  }
}

export async function ecrire(cle: string, valeur: string): Promise<void> {
  if (pont) return pont.stockage.ecrire(cle, valeur);
  memoire.set(cle, valeur);
  try {
    onglet()?.setItem(cle, valeur);
  } catch {
    // La mémoire suffit le temps de la page.
  }
}

export async function effacer(cle: string): Promise<void> {
  if (pont) return pont.stockage.effacer(cle);
  memoire.delete(cle);
  try {
    onglet()?.removeItem(cle);
  } catch {
    // Rien à effacer.
  }
}

export const transportPlateforme: Transport | null = pont?.requete ?? null;

/** Sur le site, le serveur est celui qui a servi la page. */
export const adresseFixe: string | null = pont ? null : (globalThis.location?.origin ?? null);

export async function ouvrirLien(url: string): Promise<void> {
  if (pont) await pont.ouvrirLien(url);
  else window.location.assign(url);
}
