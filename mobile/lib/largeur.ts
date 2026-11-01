/** Mise en page large : barre latérale et grille de quatre à six pochettes. */

import { useWindowDimensions } from 'react-native';

export const SEUIL_LARGE = 900;

export function useLarge(): boolean {
  return useWindowDimensions().width >= SEUIL_LARGE;
}
