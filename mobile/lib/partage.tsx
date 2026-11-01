/**
 * Reçoit le partage Android quel que soit l'écran ouvert.
 *
 * L'écran du titre ne peut pas s'en charger seul : il n'est monté qu'une fois
 * son onglet ouvert. Sans session, le partage attend la connexion.
 */

import { useRootNavigationState, useRouter } from 'expo-router';
import { useShareIntent } from 'expo-share-intent';
import { useEffect } from 'react';

import { useAuth } from './auth';

export function PartageRacine() {
  const router = useRouter();
  const { ready, signedIn } = useAuth();
  const navigateurPret = Boolean(useRootNavigationState()?.key);
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent();

  useEffect(() => {
    const lien = shareIntent?.webUrl ?? shareIntent?.text ?? '';
    if (!hasShareIntent || !lien || !ready || !signedIn || !navigateurPret) return;

    // `partage` distingue deux partages successifs du même lien.
    router.navigate({
      pathname: '/track',
      params: { lien, partage: String(Date.now()) },
    });
    resetShareIntent();
  }, [hasShareIntent, shareIntent, ready, signedIn, navigateurPret, router, resetShareIntent]);

  return null;
}
