/**
 * Avancement d'un tri, lu dans le journal du job.
 *
 * Les lots se terminent dans le désordre : on compte les numéros distincts
 * plutôt que de lire le dernier.
 */

const LOT = /lot (\d+)\/(\d+) ✓/;

export function lireProgression(lignes: string[]): { faits: number; total: number } | null {
  const faits = new Set<string>();
  let total = 0;
  for (const ligne of lignes) {
    const trouve = LOT.exec(ligne);
    if (trouve) {
      faits.add(trouve[1]);
      total = Number(trouve[2]);
    }
  }
  return total ? { faits: faits.size, total } : null;
}
