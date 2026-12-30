/** Une valeur que la règle déjà jouée garantit (saisie valide, acteur admis) : son absence est une faute, pas un refus. */
export function present<T>(value: T | null): T {
  if (value === null) throw new Error("valeur absente malgré une vérification réussie")
  return value
}
