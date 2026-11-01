/**
 * Interrupteur carré, animé.
 *
 * Le `Switch` de React Native rend le composant Material d'Android : pastille
 * ronde, ombre, animation propre au système. Il jurait avec le reste.
 */

import { useEffect, useRef } from 'react';
import { Animated, Pressable } from 'react-native';

import { DUREE_MS, PILOTE_NATIF, useMouvementReduit } from '@/lib/mouvement';
import { colors } from '@/lib/theme';

const LARGEUR = 44;
const HAUTEUR = 26;
const PASTILLE = 20;
const MARGE = (HAUTEUR - PASTILLE) / 2;
// Bordure comprise : la pastille s'arrête à la même marge des deux côtés.
const COURSE = LARGEUR - PASTILLE - 2 * MARGE - 2;

export function SquareSwitch({
  value,
  onValueChange,
  disabled,
  label,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  const reduit = useMouvementReduit();
  const position = useRef(new Animated.Value(value ? COURSE : 0)).current;

  useEffect(() => {
    Animated.timing(position, {
      toValue: value ? COURSE : 0,
      duration: reduit ? 0 : DUREE_MS,
      useNativeDriver: PILOTE_NATIF,
    }).start();
  }, [value, reduit, position]);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={{
        width: LARGEUR,
        height: HAUTEUR,
        borderRadius: 3,
        borderWidth: 1,
        borderColor: value ? colors.accent : colors.border,
        backgroundColor: value ? colors.accent : 'transparent',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Animated.View
        style={{
          width: PASTILLE,
          height: PASTILLE,
          borderRadius: 2,
          marginLeft: MARGE,
          backgroundColor: value ? colors.onAccent : colors.faint,
          transform: [{ translateX: position }],
        }}
      />
    </Pressable>
  );
}
