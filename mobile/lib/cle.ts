/** La couleur d'un casier dérive de sa clé : elle ne change donc jamais une fois posée. */
export function cleDepuisNom(nom: string, prises: string[]): string {
  const base =
    nom
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'categorie';

  let cle = base;
  for (let suffixe = 2; prises.includes(cle); suffixe += 1) cle = `${base}-${suffixe}`;
  return cle;
}
