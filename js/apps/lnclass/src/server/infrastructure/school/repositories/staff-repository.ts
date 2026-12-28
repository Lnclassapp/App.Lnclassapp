import { db, isUniqueViolation, transaction } from "@lnclass/db"
import { Staff } from "@lnclass/domain/school/entities/staff"
import { StaffPosition } from "@lnclass/domain/school/entities/staff-position"
import type { SetPositionOutcome, StaffAttachment, StaffRepositoryPort } from "@lnclass/domain/school/ports/staff-repository-port"

const CODE = "code"
const ONE_HEAD_INDEX = "index_school_staffs_one_active_head"

export class StaffRepository implements StaffRepositoryPort {
  attach(input: { userId: number; schoolId: number; invitedById: number | null; position: string; at: Date }): Promise<StaffAttachment> {
    const { userId, schoolId, invitedById, position, at } = input
    return locked(schoolId, async () => {
      if (await this.#refusesHead(position, schoolId)) return "head_taken"
      return insert({ user_id: userId, school_id: schoolId, invited_by_id: invitedById, position, created_at: at })
    })
  }

  attachByCode(input: {
    userId: number
    schoolId: number
    cap: number
    position: string
    at: Date
  }): Promise<StaffAttachment | "cap_reached"> {
    const { userId, schoolId, cap, position, at } = input
    return locked(schoolId, async () => {
      if ((await countByCode(schoolId)) >= cap) return "cap_reached"
      if (await this.#refusesHead(position, schoolId)) return "head_taken"
      return insert({ user_id: userId, school_id: schoolId, joined_via: CODE, position, created_at: at })
    })
  }

  async isHeadTaken({ schoolId, exceptUserId = null }: { schoolId: number; exceptUserId?: number | null }): Promise<boolean> {
    const heads = active().select("id").where("school_id", "=", schoolId).where("position", "=", StaffPosition.HEAD)
    const others = exceptUserId === null ? heads : heads.where("user_id", "<>", exceptUserId)
    return (await others.limit(1).executeTakeFirst()) !== undefined
  }

  setPosition({ userId, position }: { userId: number; position: string }): Promise<SetPositionOutcome> {
    return transaction(async () => {
      const schoolId = await schoolIdOf(userId)
      if (schoolId === null) return "not_found"
      // Relue sous le verrou : un retrait validé entre-temps la rend introuvable.
      await lockSchool(schoolId)
      const current = await active().select("position").where("user_id", "=", userId).executeTakeFirst()
      if (!current) return "not_found"
      if (current.position === position) return "unchanged"
      if (await this.#refusesHead(position, schoolId, userId)) return "head_taken"
      return guarded<SetPositionOutcome>(async () => {
        await db().updateTable("school_staffs").set({ position }).where("user_id", "=", userId).execute()
        return ["set", current.position]
      })
    })
  }

  async findByUserId({ userId }: { userId: number }): Promise<Staff | null> {
    const row = await staff().where("school_staffs.user_id", "=", userId).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<Staff | null> {
    const row = await staff().where("users.public_id", "=", publicId).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  /** Sous le verrou de l'établissement, comme attachByCode et restore : ses retraits se sérialisent. */
  archive({ userId, byId, at }: { userId: number; byId: number; at: Date }): Promise<boolean> {
    return transaction(async () => {
      const attachment = await active().select("school_id").where("user_id", "=", userId).executeTakeFirst()
      if (!attachment) return false
      await lockSchool(attachment.school_id)
      const archived = await db()
        .updateTable("school_staffs")
        .set({ archived_at: at, archived_by_id: byId })
        .where("user_id", "=", userId)
        .where("archived_at", "is", null)
        .executeTakeFirst()
      return Number(archived.numUpdatedRows) === 1
    })
  }

  /** La ligne est relue sous le verrou : une purge ou une autre restauration validée entre-temps donne « not_archived ». */
  restore({ userId, cap }: { userId: number; cap: number }): Promise<"restored" | "not_archived" | "cap_reached" | "head_taken"> {
    return transaction(async () => {
      const schoolId = await schoolIdOf(userId)
      if (schoolId === null) return "not_archived"
      await lockSchool(schoolId)
      const archived = await db()
        .selectFrom("school_staffs")
        .select(["joined_via", "position"])
        .where("user_id", "=", userId)
        .where("archived_at", "is not", null)
        .executeTakeFirst()
      if (!archived) return "not_archived"
      if (archived.joined_via === CODE && (await countByCode(schoolId)) >= cap) return "cap_reached"
      if (await this.#refusesHead(archived.position, schoolId)) return "head_taken"
      return guarded(async () => {
        await db()
          .updateTable("school_staffs")
          .set({ archived_at: null, archived_by_id: null })
          .where("user_id", "=", userId)
          .where("archived_at", "is not", null)
          .execute()
        return "restored" as const
      })
    })
  }

  async claimForPurge({ userId, before }: { userId: number; before: Date }): Promise<boolean> {
    const schoolId = await schoolIdOf(userId)
    if (schoolId === null) return false
    await lockSchool(schoolId)
    const due = db().selectFrom("school_staffs").select("id").where("user_id", "=", userId).where("archived_at", "<", before)
    return (await due.executeTakeFirst()) !== undefined
  }

  async archivedBefore({ at }: { at: Date }): Promise<Staff[]> {
    const rows = await staff()
      .where("school_staffs.archived_at", "<", at)
      .orderBy("school_staffs.archived_at")
      .orderBy("school_staffs.id")
      .execute()
    return rows.map(toEntity)
  }

  async delete({ userId }: { userId: number }): Promise<void> {
    await db().deleteFrom("school_staffs").where("user_id", "=", userId).execute()
  }

  async #refusesHead(position: string, schoolId: number, exceptUserId: number | null = null): Promise<boolean> {
    return position === StaffPosition.HEAD && (await this.isHeadTaken({ schoolId, exceptUserId }))
  }
}

const active = () => db().selectFrom("school_staffs").where("archived_at", "is", null)

const schoolIdOf = async (userId: number): Promise<number | null> => {
  const row = await db().selectFrom("school_staffs").select("school_id").where("user_id", "=", userId).executeTakeFirst()
  return row?.school_id ?? null
}

/** Deux inscriptions sur la dernière place se sérialisent sur la ligne de l'établissement (ADR-0077 §6). */
const lockSchool = async (schoolId: number): Promise<void> => {
  await db().selectFrom("schools").select("id").where("id", "=", schoolId).forUpdate().execute()
}

const locked = <T>(schoolId: number, block: () => Promise<T>): Promise<T> =>
  transaction(async () => {
    await lockSchool(schoolId)
    return block()
  })

type NewStaff = {
  user_id: number
  school_id: number
  invited_by_id?: number | null
  joined_via?: string
  position: string
  created_at: Date
}

const insert = (values: NewStaff): Promise<StaffAttachment> =>
  guarded(async () => {
    await db().insertInto("school_staffs").values(values).execute()
    return "attached" as const
  })

/**
 * Le verrou sérialise les écritures d'un établissement ; l'index partiel du chef unique tranche ce qui lui échapperait
 * (ADR-0092 §4.3). Point de sauvegarde : le refus n'invalide pas la transaction de l'appelant. Tout autre conflit d'unicité
 * (un compte déjà rattaché) remonte tel quel.
 */
const guarded = async <T>(write: () => Promise<T>): Promise<T | "head_taken"> => {
  try {
    return await transaction(write, { requiresNew: true })
  } catch (error) {
    if (!isUniqueViolation(error) || error.constraint !== ONE_HEAD_INDEX) throw error
    return "head_taken"
  }
}

const countByCode = async (schoolId: number): Promise<number> => {
  const { count } = await active()
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .where("school_id", "=", schoolId)
    .where("joined_via", "=", CODE)
    .executeTakeFirstOrThrow()
  return count
}

const staff = () =>
  db()
    .selectFrom("school_staffs")
    .innerJoin("users", "users.id", "school_staffs.user_id")
    .select([
      "school_staffs.user_id",
      "users.public_id",
      "school_staffs.school_id",
      "school_staffs.joined_via",
      "school_staffs.created_at",
      "school_staffs.archived_at",
      "school_staffs.archived_by_id",
      "school_staffs.position",
    ])

type Row = Awaited<ReturnType<ReturnType<typeof staff>["executeTakeFirstOrThrow"]>>

const toEntity = (row: Row): Staff =>
  new Staff({
    userId: row.user_id,
    userPublicId: row.public_id,
    schoolId: row.school_id,
    joinedVia: row.joined_via,
    joinedAt: row.created_at,
    archivedAt: row.archived_at,
    archivedById: row.archived_by_id,
    position: row.position,
  })
