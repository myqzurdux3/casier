import { Redirect, Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { BarreLaterale } from '@/components/BarreLaterale';
import { Icone, type NomIcone } from '@/components/Icones';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { useLarge } from '@/lib/largeur';
import { colors } from '@/lib/theme';

const icone =
  (nom: NomIcone) =>
  ({ color }: { color: ColorValue }) => <Icone nom={nom} couleur={String(color)} />;

export default function TabsLayout() {
  const { t } = useI18n();
  const { ready, signedIn } = useAuth();
  const large = useLarge();

  // Session perdue pendant l'usage : les onglets ne doivent pas rester affichés
  // en échouant chacun de son côté.
  if (ready && !signedIn) return <Redirect href="/login" />;

  return (
    <Tabs
      tabBar={large ? (props) => <BarreLaterale {...props} /> : undefined}
      screenOptions={{
        tabBarPosition: large ? 'left' : 'bottom',
        headerStyle: {
          backgroundColor: colors.bg,
          elevation: 0,
        },
        headerShadowVisible: false,
        headerTintColor: colors.text,
        tabBarStyle: { backgroundColor: colors.chrome, borderTopColor: colors.border },
        tabBarLabelStyle: {
          fontFamily: 'monospace',
          fontSize: 10,
          letterSpacing: 0.8,
          textTransform: 'uppercase',
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      {/* `dashboard` et non `index` : `app/index.tsx` occupe déjà « / » comme
          écran d'aiguillage. Deux routes pour le même chemin ne se résolvent pas. */}
      <Tabs.Screen
        name="dashboard"
        options={{ title: t('onglet.accueil'), tabBarIcon: icone('accueil') }}
      />
      <Tabs.Screen
        name="result"
        options={{ title: t('onglet.casiers'), tabBarIcon: icone('casiers') }}
      />
      <Tabs.Screen
        name="track"
        options={{
          title: t('ecran.titre_unite'),
          tabBarLabel: t('onglet.titre'),
          tabBarIcon: icone('titre'),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: t('onglet.reglages'), tabBarIcon: icone('reglages') }}
      />
    </Tabs>
  );
}
