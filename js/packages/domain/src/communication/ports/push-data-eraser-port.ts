export interface PushDataEraserPort {
  /** Efface ses abonnements, sa préférence et ses envois. Appelé dans la transaction de l'anonymisation. */
  eraseFor(input: { userId: number }): Promise<true>
}
