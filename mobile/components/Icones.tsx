/** Icônes d'interface, dessinées sur une grille de 24. */

import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type NomIcone = 'accueil' | 'casiers' | 'titre' | 'reglages' | 'retour' | 'partager';

export function Icone({
  nom,
  taille = 22,
  couleur,
}: {
  nom: NomIcone;
  taille?: number;
  couleur: string;
}) {
  const trait = {
    stroke: couleur,
    strokeWidth: 2,
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;

  return (
    <Svg width={taille} height={taille} viewBox="0 0 24 24">
      {nom === 'accueil' && (
        <>
          <Circle cx={12} cy={12} r={9} {...trait} />
          <Circle cx={12} cy={12} r={2.5} fill={couleur} />
        </>
      )}
      {nom === 'casiers' && (
        <>
          <Rect x={3} y={3} width={8} height={8} rx={1.5} {...trait} />
          <Rect x={13} y={3} width={8} height={8} rx={1.5} {...trait} />
          <Rect x={3} y={13} width={8} height={8} rx={1.5} {...trait} />
          <Rect x={13} y={13} width={8} height={8} rx={1.5} {...trait} />
        </>
      )}
      {nom === 'titre' && (
        <>
          <Path d="M9 18V5l11-2v13" {...trait} />
          <Circle cx={6.5} cy={18} r={2.5} {...trait} />
          <Circle cx={17.5} cy={16} r={2.5} {...trait} />
        </>
      )}
      {nom === 'reglages' && (
        <>
          <Path d="M4 7h10M18 7h2M4 17h2M10 17h10" {...trait} />
          <Circle cx={16} cy={7} r={2} {...trait} />
          <Circle cx={8} cy={17} r={2} {...trait} />
        </>
      )}
      {nom === 'retour' && <Path d="M15 5l-7 7 7 7" {...trait} />}
      {nom === 'partager' && (
        <Path d="M12 15V4M8 8l4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6" {...trait} />
      )}
    </Svg>
  );
}
