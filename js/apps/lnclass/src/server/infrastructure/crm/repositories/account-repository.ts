import { type DB, db, isForeignKeyViolation, isUniqueViolation, transaction } from "@lnclass/db"
import { Account } from "@lnclass/domain/crm/entities/account"
import type { AccountRepositoryPort } from "@lnclass/domain/crm/ports/account-repository-port"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"

/** Le suivi commercial d'une école, créé à la première écriture. */
export class AccountRepository implements AccountRepositoryPort {
  async findBySchoolId({ schoolId }: { schoolId: number }): Promise<Account | null> {
    const row = await find(schoolId)
    return row ? toEntity(row) : null
  }

  /** « Perdue » sans motif : refusée aussi par la base (crm_accounts_lost_has_reason), ici avant l'écriture. */
  async save({ account }: { account: Account }): Promise<Result<Account>> {
    if (account.stage === "lost" && account.lostReason === null) return failure("invalid", { lost_reason: ["blank"] })

    try {
      // Point de sauvegarde : un refus de la base n'abîme pas la transaction du use case.
      return success(toEntity(await transaction(() => write(account), { requiresNew: true })))
    } catch (error) {
      // L'établissement vient d'être supprimé.
      if (isForeignKeyViolation(error)) return failure("not_found")
      if (!isUniqueViolation(error)) throw error
      // Deux premières écritures simultanées : la perdante rend un conflit, la ligne gagnante reste.
      return failure("conflict", { base: ["write_failed"] })
    }
  }
}

type Row = Selectable<DB["crm_accounts"]>

const find = (schoolId: number): Promise<Row | undefined> =>
  db().selectFrom("crm_accounts").selectAll().where("school_id", "=", schoolId).executeTakeFirst()

async function write(account: Account): Promise<Row> {
  const stored = await find(account.schoolId)
  const now = new Date()
  const values = {
    stage: account.stage,
    owner_id: account.ownerId,
    lost_reason: account.lostReason,
    stage_changed_at: account.stageChangedAt ?? stored?.stage_changed_at ?? now,
  }
  if (!stored)
    return db()
      .insertInto("crm_accounts")
      .values({ school_id: account.schoolId, ...values, created_at: now, updated_at: now })
      .returningAll()
      .executeTakeFirstOrThrow()

  // Comme update! : sans changement, updated_at reste.
  const unchanged =
    stored.stage === values.stage &&
    stored.owner_id === values.owner_id &&
    stored.lost_reason === values.lost_reason &&
    stored.stage_changed_at.getTime() === values.stage_changed_at.getTime()
  if (unchanged) return stored
  return db()
    .updateTable("crm_accounts")
    .set({ ...values, updated_at: now })
    .where("id", "=", stored.id)
    .returningAll()
    .executeTakeFirstOrThrow()
}

const toEntity = (row: Row): Account =>
  new Account({
    schoolId: row.school_id,
    stage: row.stage as Account["stage"],
    ownerId: row.owner_id,
    lostReason: row.lost_reason as Account["lostReason"],
    stageChangedAt: row.stage_changed_at,
  })
