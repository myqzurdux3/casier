/** Navigation des grandes fenêtres, à la place des onglets du bas. */

import type { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Text, View } from 'react-native';

import { Icone, type NomIcone } from '@/components/Icones';
import { Logo } from '@/components/Logo';
import { Touche } from '@/components/Touche';
import { colors } from '@/lib/theme';

type Props = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const ICONES: Record<string, NomIcone> = {
  dashboard: 'accueil',
  result: 'casiers',
  track: 'titre',
  settings: 'reglages',
};

export function BarreLaterale({ state, descriptors, navigateToTab }: Props) {
  return (
    <View
      role="tablist"
      style={{ width: 216, backgroundColor: colors.chrome, padding: 16, gap: 4 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 }}>
        <Logo taille={32} />
        <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>Casier</Text>
      </View>

      {state.routes.map((route, index) => {
        const actif = state.index === index;
        const couleur = actif ? colors.text : colors.muted;
        return (
          <Touche
            key={route.key}
            role="tab"
            aria-selected={actif}
            onPress={() => navigateToTab(route.key)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 8,
              backgroundColor: actif ? colors.surface : 'transparent',
            }}
          >
            <Icone nom={ICONES[route.name]} couleur={couleur} taille={20} />
            <Text style={{ color: couleur, fontSize: 15, fontWeight: actif ? '700' : '500' }}>
              {descriptors[route.key].options.tabBarLabel?.toString() ??
                descriptors[route.key].options.title}
            </Text>
          </Touche>
        );
      })}
    </View>
  );
}
