/**
 * Élément pressable avec retour visuel immédiat.
 *
 * Le retour vient de l'état `pressed` et non d'une animation : il apparaît dès
 * le contact, sur un téléphone lent comme avec les animations réduites.
 */

import {
  Platform,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

/** Ces événements n'existent que sur le web, où `Pressable` les transmet. */
function gestesOrdinateur(surRetrait: () => void) {
  return {
    onContextMenu: (evenement: { preventDefault(): void }) => {
      evenement.preventDefault();
      surRetrait();
    },
    onKeyDown: (evenement: { key: string }) => {
      if (evenement.key === 'Delete') surRetrait();
    },
  };
}

export function Touche({
  style,
  disabled,
  surRetrait,
  ...props
}: Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** Sur ordinateur : clic droit et touche Suppr. Sur téléphone, l'appui long. */
  surRetrait?: () => void;
}) {
  const ordinateur = surRetrait && Platform.OS === 'web' ? gestesOrdinateur(surRetrait) : {};

  return (
    <Pressable
      role="button"
      aria-disabled={Boolean(disabled)}
      disabled={disabled}
      style={({ pressed }) => [
        style,
        pressed && { opacity: 0.72, transform: [{ scale: 0.98 }] },
      ]}
      onLongPress={surRetrait}
      {...ordinateur}
      {...props}
    />
  );
}
