import { databaseTransaction } from "@lnclass/db"
import { OfflineCopyInput } from "@lnclass/domain/assessment/dtos/offline-copy-input"
import { StartSessionPolicy } from "@lnclass/domain/assessment/policies/start-session-policy"
import { SyncOfflineCopy } from "@lnclass/domain/assessment/use-cases/sync-offline-copy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Failure } from "@lnclass/domain/shared/result"
import { offlineCopiesBody, type SyncRejection, type SyncResult, type SyncResults } from "#contracts/assessment/offline-copy-syncs.ts"
import { keys } from "#server/config.ts"
import { limitBody, readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { MINUTE_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { type OfflinePack, OfflinePackQuery } from "#server/infrastructure/assessment/queries/offline-pack-query.ts"
import { BadgeRepository } from "#server/infrastructure/assessment/repositories/badge-repository.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { KnowledgeGapRepository } from "#server/infrastructure/assessment/repositories/knowledge-gap-repository.ts"
import { OfflinePackSigner } from "#server/infrastructure/assessment/repositories/offline-pack-signer.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { PushPass } from "#server/infrastructure/communication/gateways/push-pass.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { enqueue } from "#server/jobs/runner.ts"

const MAX_COPIES = 20
const MAX_BYTES = 256 * 1024
/** Le motif montré à l'appareil : le premier fait du refus, puis son code, ramenés aux motifs de la file. */
const REASONS: Readonly<Record<string, SyncRejection>> = {
  wrong_owner: "wrong_owner",
  expired: "expired",
  stale: "stale",
  paused: "paused",
  subscription_required: "locked",
  not_published: "forbidden",
}
const CODES: Partial<Record<Failure["code"], SyncRejection>> = { forbidden: "forbidden", not_found: "forbidden", locked: "locked" }

type Posted = Readonly<Record<string, unknown>>
type Packs = (publicId: string) => Promise<OfflinePack | null>

const isRecord = (value: unknown): value is Posted => typeof value === "object" && value !== null && !Array.isArray(value)

export default (router: Router): void => {
  router.post(
    "/api/offline_copies",
    limitBody(MAX_BYTES),
    roles("student"),
    rateLimit({ to: 30, withinMs: MINUTE_MS, scope: "assessment/offline_copy_syncs", by: perAccount }),
    async (c) => {
      const { copies } = await readJson(c, offlineCopiesBody)
      if (!Array.isArray(copies) || !copies.every(isRecord) || copies.length > MAX_COPIES) return c.json({ error: "invalid" }, 422)

      const packs = packReader()
      const useCase = syncCopy(packs)
      const results: SyncResult[] = []
      // L'une après l'autre : la pause des trois copies d'affilée se lit sur les précédentes.
      for (const copy of copies) results.push(await syncIsolated(useCase, packs, c.var.actor, copy))
      return c.json<SyncResults>({ results })
    },
  )
}

/** Une panne sur une copie ne bloque pas le lot : elle est signalée, et l'appareil retentera cette copie. */
async function syncIsolated(useCase: SyncOfflineCopy, packs: Packs, actor: Actor, copy: Posted): Promise<SyncResult> {
  try {
    return await sync(useCase, packs, actor, copy)
  } catch (error) {
    const context = { client_copy_id: copy.client_copy_id, exercise_public_id: copy.exercise_public_id }
    errorReporter.report(error, { handled: true, severity: "warning", source: "application", context })
    return { client_copy_id: textOf(copy.client_copy_id), status: "rejected", reason: "error" }
  }
}

/** Champ par champ : une clé de plus (score, status…) n'est jamais lue. */
async function sync(useCase: SyncOfflineCopy, packs: Packs, actor: Actor, copy: Posted): Promise<SyncResult> {
  const dto = new OfflineCopyInput({
    clientCopyId: copy.client_copy_id,
    exercisePublicId: copy.exercise_public_id,
    packToken: copy.pack_token,
    startedAt: copy.started_at,
    submittedAt: copy.submitted_at,
    answers: await answersById(packs, copy),
  })
  const result = await useCase.call({ actor, dto })
  const client_copy_id = dto.clientCopyId
  if (!result.ok) return { client_copy_id, status: "rejected", reason: reasonFor(result) }
  const { session, alreadySynced } = result.value
  const status = alreadySynced ? "already_synced" : "synced"
  return { client_copy_id, status, percent: session.scorePercent, url: `/sessions/${session.publicId}/result` }
}

/**
 * L'appareil range ses réponses par numéro de question ; leurs identifiants se retrouvent ici. Une copie rendue hors ligne avec
 * l'ancien site les porte encore : elle part telle quelle.
 */
async function answersById(packs: Packs, { answers, exercise_public_id }: Posted): Promise<unknown> {
  // Postgres refuse un caractère nul : le jeton est jugé d'abord, comme pour toute autre adresse.
  if (!isRecord(answers) || typeof exercise_public_id !== "string" || exercise_public_id.includes("\0")) return answers
  const ids = new Map((await packs(exercise_public_id))?.questions.map(({ id }, index) => [String(index + 1), String(id)]))
  const entries = Object.entries(answers)
  if (!entries.every(([number]) => ids.has(number))) return answers
  return Object.fromEntries(entries.map(([number, answer]) => [ids.get(number), answer]))
}

const textOf = (value: unknown): string | null => (typeof value === "string" ? value : null)

function reasonFor({ code, errors }: Failure): SyncRejection {
  const [fact] = errors.base ?? []
  return (typeof fact === "string" && Object.hasOwn(REASONS, fact) && REASONS[fact]) || (CODES[code] ?? "invalid")
}

/** Le paquet courant d'un exercice, lu une fois par envoi. */
function packReader(): Packs {
  const read = new Map<string, Promise<OfflinePack | null>>()
  return (publicId) => {
    const known = read.get(publicId) ?? new OfflinePackQuery().call({ publicId })
    read.set(publicId, known)
    return known
  }
}

const syncCopy = (packs: Packs): SyncOfflineCopy =>
  new SyncOfflineCopy({
    signer: new OfflinePackSigner({ keys: keys() }),
    exercises: new ExerciseRepository(),
    sessions: new ExerciseSessionRepository(),
    gaps: new KnowledgeGapRepository(),
    badges: new BadgeRepository(),
    memberships: new MembershipRepository(),
    assignments: new AssignmentRepository(),
    policy: new StartSessionPolicy(),
    transaction: databaseTransaction,
    clock: systemClock,
    access: new StudentAccessQuery(),
    // L'empreinte que le paquet a signée, sur les mêmes questions que celles qu'il sert.
    currentDigest: async ({ publicId }) => (await packs(publicId))?.digest ?? "",
    pushPass: new PushPass({ enqueue: () => enqueue("communication/deliver_push_notifications"), errorReporter }),
    eventLog: new EventLogRepository(),
  })
