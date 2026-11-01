/** Accès des écrans au cache mémoire. */

import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { creerCache, type Entree } from './cacheCore';

export const cache = creerCache();

export interface Donnee<T> {
  donnee: T | undefined;
  erreur: unknown;
  chargement: boolean;
  rafraichir: () => void;
}

/**
 * Rend la dernière donnée connue, puis la met à jour en fond.
 *
 * L'erreur reste lisible dans `erreur` : l'écran garde ses données et affiche
 * un bandeau, sans jamais retomber sur un écran vide.
 */
export function useDonnee<T>(cle: string, charger: () => Promise<T>): Donnee<T> {
  const entree: Entree<T> = useSyncExternalStore(
    useCallback((abonne) => cache.abonner(cle, abonne), [cle]),
    () => cache.lire<T>(cle)
  );

  const rafraichir = useCallback(() => {
    cache.charger(cle, charger).catch(() => {
      // Déjà rangée dans l'entrée : l'écran la lit de là.
    });
  }, [cle, charger]);

  useEffect(rafraichir, [rafraichir]);

  return { ...entree, rafraichir };
}
