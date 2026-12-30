import { db, isUniqueViolation, transaction, type UsersTable } from "@lnclass/db"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { User } from "@lnclass/domain/identity/entities/user"
import type { AppChannel, UserRepositoryPort } from "@lnclass/domain/identity/ports/user-repository-port"
import { base58 } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"
import { digestPin, pinMatches } from "./pin-digest.ts"

export const USER_COLUMNS = [
  "id",
  "public_id",
  "last_name",
  "first_name",
  "contact",
  "gender",
  "role",
  "team_role",
  "anonymized_at",
] as const
type UserRow = Pick<Selectable<UsersTable>, (typeof USER_COLUMNS)[number]>

/** ADR-0082 §4.3, ADR-0084 §4.6 : une colonne par canal d'ouverture. */
const APP_OPENED_COLUMNS = { pwa: "app_opened_at", android: "android_opened_at" } as const

export class UserRepository implements UserRepositoryPort {
  async find({ id }: { id: number }): Promise<User | null> {
    return orNull(await users().where("id", "=", id).executeTakeFirst())
  }

  async findByPublicId({ publicId }: { publicId: string }): Promise<User | null> {
    return orNull(await users().where("public_id", "=", publicId).executeTakeFirst())
  }

  async findByContact({ contact }: { contact: string }): Promise<User | null> {
    return orNull(await users().where("contact", "=", contact).executeTakeFirst())
  }

  /**
   * Un PIN factice est haché quand le numéro est inconnu : même durée dans les deux cas. Une direction archivée reçoit le
   * refus d'un mauvais PIN : le compte n'est pas révélé (ADR-0077 §4.2).
   */
  async authenticate({ contact, pin }: { contact: string; pin: string }): Promise<User | null> {
    if (pin === "") return null
    const row = await users().select("pin_digest").where("contact", "=", contact).executeTakeFirst()
    if (!row) {
      await digestPin(pin)
      return null
    }
    if (!(await pinMatches(pin, row.pin_digest))) return null
    return (await isArchivedSchoolAdmin(row)) ? null : toUser(row)
  }

  async updatePin({ userId, pin }: { userId: number; pin: string }): Promise<boolean> {
    await update(userId, { pin_digest: await digestPin(pin) })
    return true
  }

  async updateName({ userId, firstName, lastName }: { userId: number; firstName: string; lastName: string }): Promise<boolean> {
    await update(userId, { first_name: firstName, last_name: lastName })
    return true
  }

  /** Point de sauvegarde : l'index unique refusé n'invalide pas la transaction du use case. */
  async updateContact({ userId, contact }: { userId: number; contact: string }): Promise<Result> {
    try {
      await transaction(() => update(userId, { contact }), { requiresNew: true })
      return success()
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      return failure("conflict", { contact: ["taken"] })
    }
  }

  /**
   * Le secret aléatoire n'est ni rendu ni journalisé : plus personne ne connaît le PIN du compte. Aucune trace d'usage n'est
   * gardée (ADR-0036) : les heures de dernière ouverture depuis les apps sont oubliées (ADR-0082 §4.3, ADR-0084).
   */
  async anonymize(input: { userId: number; firstName: string; lastName: string; at: Date }): Promise<boolean> {
    await update(input.userId, {
      first_name: input.firstName,
      last_name: input.lastName,
      contact: null,
      pin_digest: await digestPin(base58(32)),
      anonymized_at: input.at,
      app_opened_at: null,
      android_opened_at: null,
    })
    return true
  }

  /** Une seule colonne, celle du canal, sans toucher updated_at (ce n'est pas une modification du compte). */
  async markAppOpened({ userId, at, channel = "pwa" }: { userId: number; at: Date; channel?: AppChannel }): Promise<boolean> {
    if (!Object.hasOwn(APP_OPENED_COLUMNS, channel)) throw new RangeError(`canal inconnu : ${channel}`)
    await db()
      .updateTable("users")
      .set({ [APP_OPENED_COLUMNS[channel]]: at })
      .where("id", "=", userId)
      .execute()
    return true
  }

  /** Écrite une fois : une origine déjà posée est protégée ; updated_at n'est pas touché. */
  async recordOrigin(input: {
    userId: number
    source: string
    campaign: string | null
    visitorId: string | null
    seenAt: Date | null
  }): Promise<boolean> {
    await db()
      .updateTable("users")
      .set({
        origin_source: input.source,
        origin_campaign: input.campaign,
        origin_visitor_id: input.visitorId,
        origin_seen_at: input.seenAt,
      })
      .where("id", "=", input.userId)
      .where("origin_source", "is", null)
      .execute()
    return true
  }

  /** Un compte anonymisé n'agit plus : null, comme un visiteur (ADR-0096 §4.1). */
  async actorFor({ userId, currentSchoolId = null }: { userId: number; currentSchoolId?: number | null }): Promise<Actor | null> {
    const user = toUser(await users().where("id", "=", userId).executeTakeFirstOrThrow())
    if (user.anonymizedAt) return null
    const { schoolId, staffPosition } = await schoolOf(userId, user.role, currentSchoolId)
    return new Actor({ userId, role: user.role, teamRole: user.teamRole, schoolId, staffPosition })
  }

  async oldestActiveTeamActor(): Promise<Actor | null> {
    const row = await db()
      .selectFrom("users")
      .select("id")
      .where("role", "=", "team")
      .where("anonymized_at", "is", null)
      .orderBy("created_at")
      .orderBy("id")
      .limit(1)
      .executeTakeFirst()
    return row ? this.actorFor({ userId: row.id }) : null
  }
}

export const toUser = (row: UserRow): User =>
  new User({
    id: row.id,
    publicId: row.public_id,
    lastName: row.last_name,
    firstName: row.first_name,
    contact: row.contact,
    gender: row.gender,
    role: row.role,
    teamRole: row.team_role,
    anonymizedAt: row.anonymized_at,
  })

const users = () => db().selectFrom("users").select(USER_COLUMNS)
const orNull = (row: UserRow | undefined): User | null => (row ? toUser(row) : null)

type Changes = Partial<
  Pick<
    Selectable<UsersTable>,
    "first_name" | "last_name" | "contact" | "pin_digest" | "anonymized_at" | "app_opened_at" | "android_opened_at"
  >
>

/** Ce que HQ connaît d'un enseignant. */
const SENT_TO_HQ = ["first_name", "last_name", "contact", "anonymized_at"] as const

/** record.update! : un compte absent lève, une valeur inchangée n'écrit rien, updated_at suit un vrai changement. */
const update = async (userId: number, changes: Changes): Promise<void> => {
  const current = await db().selectFrom("users").selectAll().where("id", "=", userId).executeTakeFirstOrThrow()
  const changed = (Object.keys(changes) as (keyof Changes)[]).filter((column) => changes[column] !== current[column])
  if (changed.length === 0) return
  await db()
    .updateTable("users")
    .set({ ...changes, updated_at: new Date() })
    .where("id", "=", userId)
    .execute()
  if (current.role === "teacher" && SENT_TO_HQ.some((column) => changed.includes(column))) requestHqPass("full")
}

/**
 * Le rattachement actif d'une direction (ADR-0065) et sa fonction (ADR-0092) : archivée, elle n'en a aucun et une session
 * survivante la mène à l'écran d'attente (ADR-0077 §4.2). L'établissement courant d'un enseignant s'il y est encore rattaché,
 * sinon son principal (ADR-0094 §4.2). Chaque fois en une requête.
 */
const schoolOf = async (
  userId: number,
  role: string | null,
  currentSchoolId: number | null,
): Promise<{ schoolId: number | null; staffPosition: string | null }> => {
  if (role === "school_admin") {
    const staff = await db()
      .selectFrom("school_staffs")
      .select(["school_id", "position"])
      .where("user_id", "=", userId)
      .where("archived_at", "is", null)
      .executeTakeFirst()
    return { schoolId: staff?.school_id ?? null, staffPosition: staff?.position ?? null }
  }
  const rows = await db()
    .selectFrom("teacher_schools")
    .select("school_id")
    .where("teacher_id", "=", userId)
    .where((eb) => eb.or([eb("primary", "=", true), eb("school_id", "=", currentSchoolId)]))
    .execute()
  const current = rows.find((row) => row.school_id === currentSchoolId) ?? rows[0]
  return { schoolId: current?.school_id ?? null, staffPosition: null }
}

const isArchivedSchoolAdmin = async (user: UserRow): Promise<boolean> => {
  if (user.role !== "school_admin") return false
  const archived = await db()
    .selectFrom("school_staffs")
    .select("id")
    .where("user_id", "=", user.id)
    .where("archived_at", "is not", null)
    .executeTakeFirst()
  return archived !== undefined
}
