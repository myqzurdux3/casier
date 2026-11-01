/**
 * Cache mémoire des écrans, sans React pour rester testable sous Node.
 *
 * Chaque écran affiche sa dernière donnée tout de suite et la met à jour en
 * fond. Une erreur de rafraîchissement laisse la donnée en place.
 */

export interface Entree<T> {
  donnee: T | undefined;
  erreur: unknown;
  chargement: boolean;
}

const VIDE: Entree<never> = { donnee: undefined, erreur: null, chargement: false };

export function creerCache() {
  const entrees = new Map<string, Entree<unknown>>();
  const enCours = new Map<string, Promise<unknown>>();
  const abonnes = new Map<string, Set<() => void>>();
  // Change à chaque purge : une réponse partie avant la déconnexion ne doit pas
  // revenir remplir le cache du compte suivant.
  let generation = 0;

  function prevenir(cle: string) {
    abonnes.get(cle)?.forEach((abonne) => abonne());
  }

  function ecrire(cle: string, entree: Entree<unknown>) {
    entrees.set(cle, entree);
    prevenir(cle);
  }

  return {
    lire<T>(cle: string): Entree<T> {
      return (entrees.get(cle) ?? VIDE) as Entree<T>;
    },

    charger<T>(cle: string, charger: () => Promise<T>): Promise<T> {
      const dejaLancee = enCours.get(cle);
      if (dejaLancee) return dejaLancee as Promise<T>;

      const lancee = generation;
      const precedente = this.lire<T>(cle);
      ecrire(cle, { ...precedente, chargement: true });

      const promesse = charger().then(
        (donnee) => {
          if (lancee === generation) {
            enCours.delete(cle);
            ecrire(cle, { donnee, erreur: null, chargement: false });
          }
          return donnee;
        },
        (erreur) => {
          if (lancee === generation) {
            enCours.delete(cle);
            ecrire(cle, { donnee: precedente.donnee, erreur, chargement: false });
          }
          throw erreur;
        }
      );
      enCours.set(cle, promesse);
      return promesse;
    },

    /** Remplace la donnée sans réseau, par exemple après un retrait. */
    poser<T>(cle: string, donnee: T) {
      ecrire(cle, { donnee, erreur: null, chargement: false });
    },

    abonner(cle: string, abonne: () => void): () => void {
      const liste = abonnes.get(cle) ?? new Set();
      liste.add(abonne);
      abonnes.set(cle, liste);
      return () => {
        liste.delete(abonne);
      };
    },

    purger() {
      generation += 1;
      entrees.clear();
      enCours.clear();
      for (const cle of abonnes.keys()) prevenir(cle);
    },
  };
}
