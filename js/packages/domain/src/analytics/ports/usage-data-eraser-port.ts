/** L'effacement du journal d'usage d'un compte supprimé sur demande. */
export interface UsageDataEraserPort {
  /**
   * Efface journal, agrégat hebdomadaire et faits de ce compte (pas de clé étrangère : l'effacement est explicite) ; les cumuls
   * quotidiens, sans identifiant, restent. Appelé dans la transaction de l'anonymisation.
   */
  eraseFor(input: { userId: number }): Promise<true>
}
