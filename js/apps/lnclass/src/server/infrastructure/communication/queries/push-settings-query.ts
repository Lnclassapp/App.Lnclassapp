import { db } from "@lnclass/db"
import { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import { PushMessage } from "@lnclass/domain/communication/entities/push-message"
import { PushMotive, type PushMotiveKey } from "@lnclass/domain/communication/entities/push-motive"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { t } from "#i18n/server.ts"
import { type Config, config } from "#server/config.ts"

/** automatic : la case ; byName, at : qui l'a cochée et quand (null si jamais réglé) ; example : le texte de la notification elle-même. */
export type PushMode = { motive: PushMotiveKey; automatic: boolean; byName: string | null; at: Date | null; example: string }
/** count : élèves d'une validation (null pour un réglage). */
export type PushHistoryEntry = {
  kind: "approval" | "setting_on" | "setting_off"
  at: Date
  byName: string
  motive: string
  count: number | null
}
export type PushSettingsPage = { modes: PushMode[]; history: PushHistoryEntry[]; switchOn: boolean; configured: boolean }

const WINDOW = 14 * 86_400_000
/** UDR « notifications de l'équipe » §3.3 : une matière et un nombre d'exemple. */
const SAMPLE_COUNTS: Partial<Record<PushMotiveKey, number>> = { quiz_prep: 2, assignment_new: 3, teacher_assignment: 2 }

type Name = { first_name: string; last_name: string }
/** « Awa K. », comme les autres écrans de l'équipe. */
const shortName = ({ first_name, last_name }: Name): string => `${first_name} ${[...last_name][0] ?? ""}.`

function example(motive: PushMotiveKey): string {
  const count = SAMPLE_COUNTS[motive]
  const variables = { material: "Maths", ...(count ? { count } : {}), ...(motive === "result" ? { kind: "copy" } : {}) }
  return PushMessage.for(new PushCandidate({ userId: 0, motive, objectKey: "sample", url: "/", variables }), t).body
}

async function modes(): Promise<PushMode[]> {
  const rows = await db()
    .selectFrom("push_motive_settings")
    .innerJoin("users", "users.id", "push_motive_settings.updated_by_id")
    .select(["motive", "automatic", "push_motive_settings.updated_at", "users.first_name", "users.last_name"])
    .execute()
  const settings = new Map(rows.map((row) => [row.motive, row]))
  return PushMotive.PRIORITY.map((motive) => {
    const row = settings.get(motive)
    return {
      motive,
      automatic: row?.automatic ?? false,
      byName: row ? shortName(row) : null,
      at: row?.updated_at ?? null,
      example: example(motive),
    }
  })
}

async function history(now: Date): Promise<PushHistoryEntry[]> {
  const since = new Date(now.getTime() - WINDOW)
  const approvals = await db()
    .selectFrom("push_approvals")
    .innerJoin("users", "users.id", "push_approvals.approved_by_id")
    .where("approved_at", ">=", since)
    .select(["approved_at", "motive", "recipients_count", "users.first_name", "users.last_name"])
    .execute()
  const changes = await db()
    .selectFrom("push_motive_setting_changes")
    .innerJoin("users", "users.id", "push_motive_setting_changes.changed_by_id")
    .where("changed_at", ">=", since)
    .select(["changed_at", "motive", "automatic", "users.first_name", "users.last_name"])
    .execute()
  const entries: PushHistoryEntry[] = [
    ...approvals.map((row) => ({
      kind: "approval" as const,
      at: row.approved_at,
      byName: shortName(row),
      motive: row.motive,
      count: row.recipients_count,
    })),
    ...changes.map((row) => ({
      kind: row.automatic ? ("setting_on" as const) : ("setting_off" as const),
      at: row.changed_at,
      byName: shortName(row),
      motive: row.motive,
      count: null,
    })),
  ]
  return entries.sort((a, b) => a.at.getTime() - b.at.getTime()).reverse()
}

/**
 * Ce que la page « Notifications » de l'équipe lit : les réglages des motifs, l'historique des 14 jours, l'état de l'interrupteur et
 * des clés. Aucun nom d'élève, jamais la valeur d'une clé.
 */
export class PushSettingsQuery {
  readonly #push: Config["push"]

  constructor({ push = config().push }: { push?: Config["push"] } = {}) {
    this.#push = push
  }

  async call({ now = systemClock.now() }: { now?: Date } = {}): Promise<PushSettingsPage> {
    const { publicKey, privateKey, subject, deliveryEnabled } = this.#push
    return {
      modes: await modes(),
      history: await history(now),
      switchOn: deliveryEnabled,
      configured: [publicKey, privateKey, subject].every((key) => !isBlank(key)),
    }
  }
}
