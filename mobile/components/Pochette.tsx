/**
 * Un casier, présenté comme une pochette de vinyle : aplat de sa teinte, nom et
 * compteur en bas, disque ton sur ton dans le coin haut.
 *
 * Teinte et position du disque viennent de la clé, jamais du nom : un casier
 * renommé garde son apparence. Le nom est tronqué sur deux lignes pour que la
 * grille reste régulière, le nom complet restant lu par le lecteur d'écran.
 */

import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Touche } from '@/components/Touche';
import { categoryColor, discPosition } from '@/lib/categoryColor';
import { colors } from '@/lib/theme';

export interface CasierPochette {
  key: string;
  name: string;
  /** Compteur de titres, ou verdict sur l'écran du titre. */
  legende: string | number;
}

/** Décalage du disque, en fraction de la taille, depuis le coin haut droit. */
const POSITIONS = [
  { top: -0.2, right: -0.2 },
  { top: -0.12, right: -0.08 },
  { top: -0.26, right: -0.04 },
  { top: -0.08, right: -0.26 },
] as const;

const DISQUE = 0.72;

export function Pochette({
  casier,
  taille,
  onPress,
}: {
  casier: CasierPochette;
  taille: number;
  onPress?: () => void;
}) {
  const position = POSITIONS[discPosition(casier.key)];
  const disque = taille * DISQUE;

  return (
    <Touche
      accessibilityLabel={`${casier.name}, ${casier.legende}`}
      disabled={!onPress}
      onPress={onPress}
      style={{
        width: taille,
        height: taille,
        borderRadius: 8,
        overflow: 'hidden',
        backgroundColor: categoryColor(casier.key),
        padding: 12,
        justifyContent: 'flex-end',
      }}
    >
      <View
        style={{
          position: 'absolute',
          top: position.top * taille,
          right: position.right * taille,
        }}
      >
        <Svg width={disque} height={disque} viewBox="0 0 100 100">
          <Circle cx={50} cy={50} r={50} fill={colors.onPochette} fillOpacity={0.12} />
          <Circle cx={50} cy={50} r={12} fill={categoryColor(casier.key)} />
        </Svg>
      </View>
      <Text
        numberOfLines={2}
        style={{ color: colors.onPochette, fontSize: 15, fontWeight: '700', letterSpacing: -0.2 }}
      >
        {casier.name}
      </Text>
      <Text
        numberOfLines={1}
        style={{ color: colors.onPochette, fontFamily: 'monospace', fontSize: 12, marginTop: 2 }}
      >
        {casier.legende}
      </Text>
    </Touche>
  );
}
