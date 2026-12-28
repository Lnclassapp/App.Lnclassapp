export interface PushPassPort {
  /** Ne lève jamais : l'adaptateur signale un échec, le passage de 15 min le rattrape. */
  request(): Promise<void>
}
