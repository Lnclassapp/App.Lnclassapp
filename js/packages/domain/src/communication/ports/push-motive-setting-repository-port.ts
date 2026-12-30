import type { PushMotiveSetting } from "../entities/push-motive-setting.ts"

export interface PushMotiveSettingRepositoryPort {
  /** Les motifs dont la case est cochée (absence de ligne = décoché). */
  automaticMotives(): Promise<ReadonlySet<string>>
  all(): Promise<PushMotiveSetting[]>
  /** Écrit le réglage ET sa ligne d'historique, dans une transaction. by : id de l'auteur. */
  update(input: { motive: string; automatic: boolean; by: number; at: Date }): Promise<void>
  /** Purge de l'historique des réglages. → nombre supprimé. */
  purgeChangesBefore(input: { before: Date }): Promise<number>
}
