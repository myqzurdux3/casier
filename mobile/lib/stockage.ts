/**
 * Stockage durable du téléphone, et services propres à la plateforme.
 *
 * SecureStore est adossé au keystore matériel Android. L'app de bureau a son
 * jumeau dans `stockage.web.ts`, choisi par Metro à la construction.
 */

import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';

import type { Transport } from './api';

export const lire = (cle: string) => SecureStore.getItemAsync(cle);
export const ecrire = (cle: string, valeur: string) => SecureStore.setItemAsync(cle, valeur);
export const effacer = (cle: string) => SecureStore.deleteItemAsync(cle);

/** Sur Android, `fetch` suffit : l'épinglage vit dans la configuration réseau. */
export const transportPlateforme: Transport | null = null;

/** Sur téléphone, l'adresse du serveur est connue à la construction. */
export const adresseFixe: string | null = null;

export async function ouvrirLien(url: string): Promise<void> {
  await Linking.openURL(url);
}
