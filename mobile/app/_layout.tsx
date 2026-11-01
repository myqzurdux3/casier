/**
 * Racine de l'app.
 *
 * Rend `<Stack>` dès le premier rendu et ne le démonte jamais : Expo Router
 * exige un navigateur en permanence à la racine. Substituer un écran d'attente
 * le temps de relire le jeton faisait boucler React — « Maximum update depth
 * exceeded » dans SceneView — et l'app se fermait au lancement.
 *
 * L'état d'authentification vit donc dans un contexte, et c'est `app/index.tsx`
 * — un écran, donc monté après le navigateur — qui redirige.
 */

import { Stack, useRootNavigationState, useRouter } from 'expo-router';
import { useShareIntent } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConfirmationProvider } from '@/components/Confirmation';
import { AuthProvider, useAuth } from '@/lib/auth';
import { I18nProvider, useI18n } from '@/lib/i18n';
import { DUREE_MS, useMouvementReduit } from '@/lib/mouvement';
import { colors } from '@/lib/theme';

/**
 * Reçoit le partage Android quel que soit l'écran ouvert.
 *
 * L'écran du titre ne peut pas s'en charger seul : il n'est monté qu'une fois
 * son onglet ouvert. Sans session, le partage attend la connexion.
 */
function PartageRacine() {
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

/** Séparé de la racine pour pouvoir appeler `useI18n`, qui exige d'être sous
 *  le fournisseur. */
function Navigateur() {
  const { t } = useI18n();
  const reduit = useMouvementReduit();
  return (
    <>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: reduit ? 'none' : 'fade',
          animationDuration: DUREE_MS,
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="job" options={{ title: t('ecran.progression') }} />
        <Stack.Screen name="casier/[key]" options={{ title: '' }} />
      </Stack>
      <PartageRacine />
    </>
  );
}

export default function RootLayout() {
  return (
    <I18nProvider>
      <AuthProvider>
        <SafeAreaProvider>
          <ConfirmationProvider>
            <StatusBar style="light" />
            <Navigateur />
          </ConfirmationProvider>
        </SafeAreaProvider>
      </AuthProvider>
    </I18nProvider>
  );
}
