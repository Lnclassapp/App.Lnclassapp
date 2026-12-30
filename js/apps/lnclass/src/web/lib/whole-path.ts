/**
 * Le chemin tel que le routeur doit le lire, au serveur comme dans le navigateur : lu autrement, la page serait refaite à l'ouverture.
 * - Un « % » seul (`/exercises/100%`) fait échouer son décodage : codé, il devient une adresse inconnue, comme en Rails.
 * - Le rendu décode l'adresse puis la relit, et perd les espaces de la fin : `/courses/maths%20` rendrait `/courses/maths`.
 *   Codés une fois de plus, ils restent. Une recherche les protège déjà.
 */
export function wholePath({ pathname, search }: { pathname: string; search: string }): string {
  const readable = pathname.replace(/%(?![\da-f]{2})/gi, "%25")
  if (search !== "") return readable
  return readable.replace(/(?:%[01][\da-f]|%20)+$/i, (end) => end.replaceAll("%", "%25"))
}
