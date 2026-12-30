/**
 * Un texte sans ses balises, comme gsub(/<[^>]*>/, by) de Ruby. Rien ne se ferme après le dernier « > » : sans cette coupe,
 * chaque « < » isolé relit tout le texte, et 100 000 d'entre eux bloquent le serveur plusieurs secondes.
 */
export function withoutTags(text: string, by: "" | " "): string {
  const end = text.lastIndexOf(">") + 1
  return text.slice(0, end).replace(/<[^>]*>/g, by) + text.slice(end)
}
