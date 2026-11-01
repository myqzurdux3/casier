/** Préférence système de réduction des animations. */

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/** Aucune transition de l'app ne dure plus. */
export const DUREE_MS = 200;

/** Le pilote natif n'existe pas dans le navigateur de l'app de bureau. */
export const PILOTE_NATIF = Platform.OS !== 'web';

export function useMouvementReduit(): boolean {
  const [reduit, setReduit] = useState(false);

  useEffect(() => {
    let vivant = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((valeur) => vivant && setReduit(valeur))
      .catch(() => {});
    const abonnement = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduit);
    return () => {
      vivant = false;
      abonnement.remove();
    };
  }, []);

  return reduit;
}
