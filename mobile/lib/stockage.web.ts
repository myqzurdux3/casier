/**
 * Variante web de `stockage.ts`.
 *
 * Dans l'app de bureau, tout passe par `window.casier`, exposé par le preload
 * d'Electron. Le processus principal chiffre le jeton et fait les requêtes.
 * Dans un simple navigateur, qui ne sert qu'au développement, rien n'est écrit
 * sur disque : la session dure le temps de l'onglet.
 */

import type { Transport } from './api';

interface PontCasier {
  requete: Transport;
  stockage: {
    lire(cle: string): Promise<string | null>;
    ecrire(cle: string, valeur: string): Promise<void>;
    effacer(cle: string): Promise<void>;
  };
  ouvrirPanel(url: string): Promise<void>;
}

const pont = (globalThis as { casier?: PontCasier }).casier;
const memoire = new Map<string, string>();

export async function lire(cle: string): Promise<string | null> {
  return pont ? pont.stockage.lire(cle) : (memoire.get(cle) ?? null);
}

export async function ecrire(cle: string, valeur: string): Promise<void> {
  if (pont) await pont.stockage.ecrire(cle, valeur);
  else memoire.set(cle, valeur);
}

export async function effacer(cle: string): Promise<void> {
  if (pont) await pont.stockage.effacer(cle);
  else memoire.delete(cle);
}

export const transportPlateforme: Transport | null = pont?.requete ?? null;

export async function ouvrirPanel(url: string): Promise<void> {
  if (pont) await pont.ouvrirPanel(url);
  else window.open(url, '_blank', 'noopener');
}
