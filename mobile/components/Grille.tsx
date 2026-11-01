/**
 * Grille de pochettes, virtualisée, qui s'adapte à la largeur disponible.
 *
 * La largeur vient de `onLayout` et non de la fenêtre : sur l'app de bureau, la
 * barre latérale en prend une partie. L'entête et le pied défilent avec elle.
 */

import { type ReactElement, useState } from 'react';
import { FlatList, Platform, RefreshControl, useWindowDimensions, View } from 'react-native';

import { type CasierPochette, Pochette } from '@/components/Pochette';
import { useLarge } from '@/lib/largeur';
import { colors, styles } from '@/lib/theme';

const MARGE = 20;
const ECART = 12;
const POCHETTE_MIN = 150;
// `onLayout` compte l'ascenseur. Sa place est réservée, voir `desktop/main.js`.
const ASCENSEUR = Platform.OS === 'web' ? 10 : 0;

export function Grille({
  casiers,
  entete,
  pied,
  vide,
  chargement = false,
  surOuvrir,
  surRafraichir,
}: {
  casiers: CasierPochette[];
  entete?: ReactElement;
  pied?: ReactElement;
  /** Affiché à la place des pochettes quand il n'y en a aucune. */
  vide?: ReactElement;
  /** Vrai pendant un chargement, pour l'indicateur de rafraîchissement. */
  chargement?: boolean;
  surOuvrir: (key: string) => void;
  surRafraichir?: () => void;
}) {
  const fenetre = useWindowDimensions();
  const large = useLarge();
  const [largeur, setLargeur] = useState(fenetre.width);
  const utile = largeur - 2 * MARGE - ASCENSEUR;
  const possibles = Math.floor((utile + ECART) / (POCHETTE_MIN + ECART));
  const colonnes = large ? Math.min(6, Math.max(4, possibles)) : Math.max(2, possibles);
  const taille = Math.floor((utile - (colonnes - 1) * ECART) / colonnes);

  return (
    <FlatList
      // Changer `numColumns` à chaud est interdit : la clé recrée la liste.
      key={colonnes}
      style={styles.screen}
      data={casiers}
      numColumns={colonnes}
      keyExtractor={(casier) => casier.key}
      onLayout={(event) => {
        // Un onglet caché mesure zéro : on garde la dernière vraie largeur.
        const mesuree = event.nativeEvent.layout.width;
        if (mesuree > 0) setLargeur(mesuree);
      }}
      columnWrapperStyle={{ gap: ECART, paddingHorizontal: MARGE }}
      ItemSeparatorComponent={() => <View style={{ height: ECART }} />}
      ListHeaderComponent={entete}
      ListFooterComponent={pied}
      ListEmptyComponent={vide}
      refreshControl={
        surRafraichir ? (
          <RefreshControl
            refreshing={chargement}
            onRefresh={surRafraichir}
            tintColor={colors.text}
          />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pochette casier={item} taille={taille} onPress={() => surOuvrir(item.key)} />
      )}
    />
  );
}
