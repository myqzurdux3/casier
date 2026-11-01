/**
 * Session persistée : adresse du serveur et jeton porteur.
 *
 * Le jeton va dans le stockage sécurisé de la plateforme, voir `stockage.ts`.
 * L'adresse du serveur n'est pas un secret et reste à côté par commodité.
 */

import Constants from 'expo-constants';

import * as api from './api';
import * as stockage from './stockage';

const TOKEN_KEY = 'spotify_sort_token';
const URL_KEY = 'spotify_sort_base_url';

export const defaultBaseUrl: string =
  (Constants.expoConfig?.extra?.defaultBaseUrl as string) ?? '';

if (stockage.transportPlateforme) api.configure({ transport: stockage.transportPlateforme });

export interface Session {
  baseUrl: string;
  token: string;
}

async function lire(): Promise<Session | null> {
  const [token, storedUrl] = await Promise.all([
    stockage.lire(TOKEN_KEY),
    stockage.lire(URL_KEY),
  ]);
  const baseUrl = storedUrl ?? defaultBaseUrl;
  if (!token) {
    api.configure({ baseUrl });
    return null;
  }
  api.configure({ baseUrl, token });
  return { baseUrl, token };
}

// Lancée dès l'import : les effets des écrans passent avant celui d'AuthProvider,
// et leurs premières requêtes ne doivent pas partir sans adresse ni jeton.
const premiereLecture = lire();
api.configure({ preparation: premiereLecture });

export function load(): Promise<Session | null> {
  return premiereLecture;
}

export async function saveBaseUrl(baseUrl: string): Promise<void> {
  await stockage.ecrire(URL_KEY, baseUrl);
  api.configure({ baseUrl });
}

export async function save(baseUrl: string, token: string): Promise<void> {
  await Promise.all([
    stockage.ecrire(TOKEN_KEY, token),
    stockage.ecrire(URL_KEY, baseUrl),
  ]);
  api.configure({ baseUrl, token });
}

export async function clear(): Promise<void> {
  // L'adresse du serveur survit à la déconnexion : la ressaisir à chaque fois
  // serait pénible, et elle n'est pas secrète.
  await stockage.effacer(TOKEN_KEY);
  api.configure({ token: '' });
}
