import { PushMotive, type PushMotiveKey } from "./push-motive.ts"

/** Le réglage d'un motif : sa case (cochée, il part), qui l'a posée et quand. Un motif inconnu lève. */
export class PushMotiveSetting {
  readonly motive: PushMotiveKey
  readonly automatic: boolean
  readonly updatedById: number | null
  readonly updatedAt: Date | null

  constructor(fields: { motive: string; automatic: boolean; updatedById: number | null; updatedAt: Date | null }) {
    if (!PushMotive.isAutomatable(fields.motive)) throw new Error(`motif non automatisable : ${fields.motive}`)
    this.motive = fields.motive
    this.automatic = fields.automatic
    this.updatedById = fields.updatedById
    this.updatedAt = fields.updatedAt
  }
}
