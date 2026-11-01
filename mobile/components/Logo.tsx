/** Logo vectoriel : mêmes mesures que `docs/brand/logo.svg`. */

import Svg, { Circle, Rect } from 'react-native-svg';

export function Logo({ taille = 72 }: { taille?: number }) {
  return (
    <Svg width={taille} height={taille} viewBox="0 0 64 64" accessibilityLabel="Casier">
      <Rect width={64} height={64} rx={14} fill="#23262A" />
      <Circle cx={32} cy={26} r={16} fill="#D7E63B" />
      <Circle cx={32} cy={26} r={4} fill="#23262A" />
      <Rect x={10} y={30} width={44} height={22} fill="#F2F3F4" />
      <Rect x={17} y={35} width={30} height={3.5} fill="#23262A" />
    </Svg>
  );
}
