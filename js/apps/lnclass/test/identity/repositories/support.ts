import { db, type SchoolsTable, sql, transaction, type UsersTable } from "@lnclass/db"
import { create, useTestDatabase } from "@lnclass/db/testing"
import { hashSync } from "@node-rs/bcrypt"
import type { Insertable, Selectable } from "kysely"
import { afterAll, beforeAll } from "vitest"

export type UserRow = Selectable<UsersTable>
export type SchoolRow = Selectable<SchoolsTable>
type Person = Partial<Insertable<UsersTable>> & { pin?: string }

export const AT = new Date("2026-10-05T10:00:00.000Z")
export const DAY = 86_400_000
export const HOUR = 3_600_000
export const MINUTE = 60_000
export const after = (milliseconds: number, from: Date = AT): Date => new Date(from.getTime() + milliseconds)

/** Une base neuve pour le fichier de test. */
export function withDatabase(): void {
  let drop: () => Promise<void>
  beforeAll(async () => {
    drop = (await useTestDatabase()).drop
  })
  afterAll(() => drop())
}

/** PIN haché au coût minimal : seule la vérification compte ici. */
export const person = (role: string, { pin, ...attributes }: Person = {}): Promise<UserRow> =>
  create("users", { role, ...(pin === undefined ? {} : { pin_digest: hashSync(pin, { cost: 4 }) }), ...attributes })

export const student = (attributes?: Person) => person("student", attributes)

/** Par défaut, rattaché à un établissement neuf, son principal, avec une matière. `school: null` : en attente. */
export async function teacher({
  school,
  materials,
  onboarded = true,
  ...attributes
}: Person & { school?: { id: number } | null; materials?: { id: number }[]; onboarded?: boolean } = {}): Promise<UserRow> {
  const user = await person("teacher", attributes)
  await create("teacher_profiles", { user_id: user.id, joined_via: "standard", onboarding_completed_at: onboarded ? AT : null })
  if (school !== null) {
    const list = materials ?? [await create("materials")]
    await addTeacherSchool(user, school ?? (await create("schools")), { primary: true, materials: list })
  }
  return user
}

export async function addTeacherSchool(
  user: { id: number },
  school: { id: number },
  { primary = false, at = AT, materials = [] }: { primary?: boolean; at?: Date; materials?: { id: number }[] } = {},
) {
  const row = await create("teacher_schools", { teacher_id: user.id, school_id: school.id, primary, created_at: at })
  for (const [index, material] of materials.entries()) {
    const created_at = after((index - materials.length) * 1000, at)
    await create("teacher_school_materials", { teacher_id: user.id, school_id: school.id, material_id: material.id, created_at })
  }
  return row
}

export async function schoolAdmin({
  school,
  joinedVia = "invitation",
  joinedAt = AT,
  archivedAt = null,
  archivedBy,
  position = "deputy",
  ...attributes
}: Person & {
  school?: { id: number }
  joinedVia?: string
  joinedAt?: Date
  archivedAt?: Date | null
  archivedBy?: { id: number }
  position?: string
} = {}): Promise<UserRow> {
  const user = await person("school_admin", attributes)
  await create("school_staffs", {
    user_id: user.id,
    school_id: (school ?? (await create("schools"))).id,
    joined_via: joinedVia,
    position,
    created_at: joinedAt,
    archived_at: archivedAt,
    archived_by_id: archivedAt ? (archivedBy ?? (await person("team"))).id : null,
  })
  return user
}

export const count = async (table: "invitations" | "sessions" | "login_attempts" | "teacher_profiles"): Promise<number> =>
  (
    await db()
      .selectFrom(table)
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .executeTakeFirstOrThrow()
  ).count

export const pause = (milliseconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, milliseconds))

/** Un rendez-vous : chacun attend que tous soient arrivés. Pour imposer l'ordre d'un test de concurrence. */
export function meeting(size: number): () => Promise<void> {
  let arrived = 0
  let open: () => void = () => undefined
  const everyone = new Promise<void>((resolve) => {
    open = resolve
  })
  return () => {
    if (++arrived === size) open()
    return everyone
  }
}

/** Attend, sans durée arbitraire, qu'une autre connexion soit réellement bloquée sur un verrou. */
export async function untilSomeoneWaitsOnALock(): Promise<void> {
  const deadline = Date.now() + 10_000
  for (;;) {
    const waiting = await sql`
      SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`.execute(
      db(),
    )
    if (waiting.rows.length > 0) return
    if (Date.now() > deadline) throw new Error("personne n'attend de verrou après 10 s")
    await pause(5)
  }
}

/** Le premier geste a écrit sans valider ; le second doit attendre son verrou, puis décider sur ce que le premier a validé. */
export async function secondWaitsForFirst<T>(first: () => Promise<unknown>, second: () => Promise<T>): Promise<T> {
  const [written, commit] = [meeting(2), meeting(2)]
  const holding = transaction(async () => {
    await first()
    await written()
    await commit()
  })
  await Promise.race([written(), holding])
  const waiting = second()
  try {
    await untilSomeoneWaitsOnALock()
  } finally {
    await Promise.allSettled([commit(), holding, waiting])
  }
  return waiting
}
