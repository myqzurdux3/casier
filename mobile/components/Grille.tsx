/**
 * Grille de pochettes, virtualisée, qui s'adapte à la largeur disponible.
 *
 * La largeur vient de `onLayout` et non de la fenêtre : sur l'app de bureau, la
 * barre latérale en prend une partie. L'entête et le pied défilent avec elle.
 */

import { type ReactElement, useState } from 'react';
import { FlatList, RefreshControl, useWindowDimensions, View } from 'react-native';

import { type CasierPochette, Pochette } from '@/components/Pochette';
import { colors, styles } from '@/lib/theme';

const MARGE = 20;
const ECART = 12;
const POCHETTE_MIN = 150;

export function Grille({
  casiers,
  entete,
  pied,
  surOuvrir,
  surRafraichir,
}: {
  casiers: CasierPochette[];
  entete?: ReactElement;
  pied?: ReactElement;
  surOuvrir: (key: string) => void;
  surRafraichir?: () => void;
}) {
  const fenetre = useWindowDimensions();
  const [largeur, setLargeur] = useState(fenetre.width);
  const utile = largeur - 2 * MARGE;
  const colonnes = Math.max(2, Math.floor((utile + ECART) / (POCHETTE_MIN + ECART)));
  const taille = Math.floor((utile - (colonnes - 1) * ECART) / colonnes);

  return (
    <FlatList
      // Changer `numColumns` à chaud est interdit : la clé recrée la liste.
      key={colonnes}
      style={styles.screen}
      data={casiers}
      numColumns={colonnes}
      keyExtractor={(casier) => casier.key}
      onLayout={(event) => setLargeur(event.nativeEvent.layout.width)}
      columnWrapperStyle={{ gap: ECART, paddingHorizontal: MARGE }}
      ItemSeparatorComponent={() => <View style={{ height: ECART }} />}
      ListHeaderComponent={entete}
      ListFooterComponent={pied}
      refreshControl={
        surRafraichir ? (
          <RefreshControl refreshing={false} onRefresh={surRafraichir} tintColor={colors.text} />
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pochette casier={item} taille={taille} onPress={() => surOuvrir(item.key)} />
      )}
    />
  );
}
