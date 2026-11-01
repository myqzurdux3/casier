/**
 * Élément pressable avec retour visuel immédiat.
 *
 * Le retour vient de l'état `pressed` et non d'une animation : il apparaît dès
 * le contact, sur un téléphone lent comme avec les animations réduites.
 */

import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

export function Touche({
  style,
  disabled,
  ...props
}: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      style={({ pressed }) => [
        style,
        pressed && { opacity: 0.72, transform: [{ scale: 0.98 }] },
      ]}
      {...props}
    />
  );
}
