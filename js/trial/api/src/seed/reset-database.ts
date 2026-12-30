import { readFile } from "node:fs/promises"
import { sql } from "kysely"
import pg from "pg"
import { hashPin } from "../infrastructure/accounts.ts"
import { connect, type Db } from "../infrastructure/database.ts"
import type { SeedAccounts } from "./accounts.ts"
import { LESSONS } from "./content.ts"

const ALLOWED_NAME = /^(lnclass_trial|api_)[a-z0-9_]*$/
const UNKNOWN_DATABASE = "3D000"
const LOCK = 4100

export type ResetResult = { name: string; state: "created" | "kept" }

/**
 * Recrée les tables et les données, d'un seul tenant : interrompu, l'ancien contenu reste. Refuse toute base dont le nom
 * ne dit pas qu'elle est jetable. ifEmpty : une base déjà remplie garde ses copies et ses mesures (démarrage du conteneur).
 */
export async function resetDatabase(url: string, seed: SeedAccounts, { ifEmpty = false } = {}): Promise<ResetResult> {
  const name = decodeURIComponent(new URL(url).pathname.slice(1))
  if (!ALLOWED_NAME.test(name)) throw new Error("Refusé : cette base n'est pas une base d'essai (lnclass_trial… ou api_…).")
  await createIfMissing(url, name)

  const students = await Promise.all(seed.accounts.map(async ({ pin, ...student }) => ({ ...student, pin_digest: await hashPin(pin) })))
  const db = connect(url, (error) => {
    throw error
  })
  try {
    return await db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(${LOCK})`.execute(trx)
      const { rows } = await sql<{ name: string; filled: boolean }>`
        SELECT current_database() AS name, to_regclass('public.students') IS NOT NULL AS filled`.execute(trx)
      if (rows[0]?.name !== name) throw new Error("Refusé : la base ouverte n'est pas celle de l'adresse.")
      if (ifEmpty && rows[0].filled) {
        if (seed.chosen) await changeAccounts(trx, students)
        return { name, state: "kept" }
      }
      await fill(trx, students)
      return { name, state: "created" }
    })
  } finally {
    await db.destroy()
  }
}

type StudentRow = { public_id: string; first_name: string; contact: string; pin_digest: string }

async function fill(trx: Db, students: StudentRow[]): Promise<void> {
  await sql.raw(await readFile(new URL("../infrastructure/schema.sql", import.meta.url), "utf8")).execute(trx)
  await trx.insertInto("students").values(students).execute()
  for (const [position, { exercise, ...lesson }] of LESSONS.entries()) {
    const questions = JSON.stringify(exercise.questions)
    await trx
      .insertInto("exercises")
      .values({ ...exercise, published: true, questions })
      .execute()
    await trx
      .insertInto("lessons")
      .values({ ...lesson, position, exercise_public_id: exercise.public_id })
      .execute()
  }
}

/** Changer TRIAL_PINS puis redémarrer change les codes, sans rien effacer. */
async function changeAccounts(trx: Db, students: StudentRow[]): Promise<void> {
  // Deux temps : échanger les contacts des deux élèves heurterait sinon leur unicité.
  await trx.updateTable("students").set({ contact: sql`'-' || public_id` }).execute()
  for (const { public_id, contact, pin_digest } of students) {
    await trx.updateTable("students").set({ contact, pin_digest }).where("public_id", "=", public_id).execute()
  }
}

async function createIfMissing(url: string, name: string): Promise<void> {
  const probe = new pg.Client({ connectionString: url })
  try {
    await probe.connect()
    await probe.end()
  } catch (error) {
    if (!(error instanceof pg.DatabaseError && error.code === UNKNOWN_DATABASE)) throw error
    const maintenance = new URL(url)
    maintenance.pathname = "/postgres"
    const admin = new pg.Client({ connectionString: maintenance.href })
    await admin.connect()
    try {
      await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`)
    } finally {
      await admin.end()
    }
  }
}
