/** Mise en file d'un import, après la transaction. */
export interface ImportQueuePort {
  /** false : la file a refusé la tâche, rien ne la fera tourner. */
  enqueue(input: { kind: string; reportId: number }): Promise<boolean>
}
