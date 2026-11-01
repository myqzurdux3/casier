/**
 * Petite pochette d'un casier, pour les listes : même teinte que la grande,
 * rayon 2. Le jaune de l'accent, lui, veut dire « on peut appuyer » : les deux
 * vocabulaires ne se croisent jamais.
 */

import { View } from 'react-native';

import { categoryColor } from '@/lib/categoryColor';

export function Swatch({ keyName, size = 14 }: { keyName: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 2,
        backgroundColor: categoryColor(keyName),
        flexShrink: 0,
      }}
    />
  );
}
