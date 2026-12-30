import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { db, sql } from "../src/index.ts"
import { create, inRollback, nextNumber, useTestDatabase } from "../src/testing/index.ts"
import { answer, change, make, remove, type Values } from "./refus.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
}, 60_000)
afterAll(() => drop())

const NOW = new Date("2026-12-01T10:00:00.000Z")
const person = (role: "student" | "teacher" | "school_admin" | "team") => create("users", { role })

describe("codes et jetons", () => {
  test(
    "un code d'établissement a 6 signes de l'alphabet, il est obligatoire et unique",
    inRollback(async () => {
      await create("schools", { school_code: "k7m4qz" })
      const school = (school_code: unknown) => answer(() => make("schools", { school_code }))
      expect(await school(null)).toBe("23502 school_code")
      for (const code of ["K7M4QZ", "k7m4q0", "k7m4q"]) expect(await school(code), code).toBe("23514 schools_school_code_format")
      expect(await school("k7m4qz")).toBe("23505 index_schools_on_school_code")
      expect(await school("k7m4qy")).toBe("acceptée")
    }),
  )

  test(
    "un code de classe a 6 signes de l'alphabet, il est obligatoire et unique",
    inRollback(async () => {
      await create("classrooms", { join_code: "k7m4qz" })
      const classroom = (join_code: unknown) => answer(() => make("classrooms", { join_code }))
      expect(await classroom(null)).toBe("23502 join_code")
      for (const code of ["K7M4QZ", "k7m4q0", "k7m4ql", "k7m4q"])
        expect(await classroom(code), code).toBe("23514 classrooms_join_code_format")
      expect(await classroom("k7m4qz")).toBe("23505 index_classrooms_on_join_code")
    }),
  )

  test.each([
    ["teacher_profiles", "referral_token"],
    ["teacher_schools", "invite_token"],
    ["classrooms", "link_token"],
    ["schools", "direction_invite_token"],
    ["schools", "team_invite_token"],
  ] as const)("%s.%s : 12 signes hexadécimaux, tirés par la base, uniques et obligatoires", (table, column) =>
    inRollback(async () => {
      const first = await make(table)
      const second = await make(table)
      // DEFAULT force le tirage de la base, que la fabrique remplace par le sien.
      for (const { id } of [first, second]) await change(table, id, { [column]: sql`DEFAULT` })
      const { rows } = await sql<{ token: string }>`SELECT ${sql.ref(column)} AS token FROM ${sql.table(table)}
          WHERE id IN (${first.id}, ${second.id})`.execute(db())
      expect(new Set(rows.map(({ token }) => token)).size).toBe(2)
      for (const { token } of rows) expect(token).toMatch(/^[0-9a-f]{12}$/)

      const set = (value: unknown) => answer(() => change(table, second.id, { [column]: value }))
      for (const token of ["ABC", "ABCDEF012345"]) expect(await set(token), token).toBe(`23514 ${table}_${column}_format`)
      expect(await set(null)).toBe(`23502 ${column}`)
      await change(table, first.id, { [column]: "0123456789ab" })
      expect(await set("0123456789ab")).toBe(`23505 index_${table}_on_${column}`)
    })(),
  )

  test(
    "un code national a 6 chiffres, il est unique et facultatif",
    inRollback(async () => {
      const school = (national_code: string | null) => answer(() => create("schools", { national_code }))
      for (const code of [null, null, "012345"]) expect(await school(code)).toBe("acceptée")
      expect(await school("012345")).toBe("23505 index_schools_on_national_code")
      for (const code of ["12345", "12345a"]) expect(await school(code), code).toBe("23514 schools_national_code_format")
    }),
  )
})

describe("élèves et enseignants", () => {
  test.each([
    ["teacher_profiles", ["standard", "colleague", "direction", "team", "code"], "sponsor"],
    ["classroom_students", ["standard", "link", "code"], "sms"],
  ] as const)("%s : la voie d'arrivée est obligatoire et connue", (table, channels, unknown) =>
    inRollback(async () => {
      const { id } = await make(table)
      const arrive = (joined_via: string | null) => answer(() => change(table, id, { joined_via }))
      for (const channel of channels) expect(await arrive(channel), channel).toBe("acceptée")
      expect(await arrive(unknown)).toBe(`23514 ${table}_joined_via_values`)
      expect(await arrive(null)).toBe("23502 joined_via")
    })(),
  )

  test(
    "un retrait de classe nomme son auteur, et ne ferme qu'une inscription terminée",
    inRollback(async () => {
      const { id } = await create("classroom_students", { left_at: null })
      const teacher = await person("teacher")
      const close = (values: Values) => answer(() => change("classroom_students", id, values))
      expect(await close({ removed_at: NOW, removed_by_id: teacher.id })).toBe("23514 classroom_students_removed_only_when_left")
      expect(await close({ left_at: NOW, removed_at: NOW })).toBe("23514 classroom_students_removed_by_iff_removed")
      expect(await close({ left_at: NOW, removed_by_id: teacher.id })).toBe("23514 classroom_students_removed_by_iff_removed")
      expect(await close({ left_at: NOW, removed_at: NOW, removed_by_id: teacher.id })).toBe("acceptée")
    }),
  )

  test(
    "un filleul a un seul parrain, jamais lui-même",
    inRollback(async () => {
      const [referrer, referee, other] = [await person("teacher"), await person("teacher"), await person("teacher")]
      const refer = (from: number, to: number) => answer(() => create("referrals", { referrer_id: from, referee_id: to }))
      expect(await refer(referrer.id, referee.id)).toBe("acceptée")
      expect(await refer(other.id, referee.id)).toBe("23505 index_referrals_on_referee_id")
      expect(await refer(referrer.id, referrer.id)).toBe("23514 referrals_not_self")
    }),
  )

  test(
    "une demande d'arrivée a une date de décision exactement quand elle n'attend plus",
    inRollback(async () => {
      const { id } = await create("school_join_requests", { status: "pending" })
      const decide = (values: Values) => answer(() => change("school_join_requests", id, values))
      expect(await decide({ status: "approved" })).toBe("23514 school_join_requests_decided_iff_not_pending")
      expect(await decide({ decided_at: NOW })).toBe("23514 school_join_requests_decided_iff_not_pending")
      expect(await decide({ status: "rejected", decided_at: NOW, decided_via: "team" })).toBe("acceptée")
    }),
  )

  test(
    "un enseignant a un seul départ ouvert par établissement, clos par quelqu'un à une date",
    inRollback(async () => {
      const [teacher, admin, school] = [await person("teacher"), await person("school_admin"), await create("schools")]
      const leave = (school_id: number) =>
        create("teacher_school_departures", { teacher_id: teacher.id, school_id, detached_by_id: admin.id })
      const { id } = await leave(school.id)
      expect(await answer(() => leave(school.id))).toMatch(/^23505 index_teacher_school_departures_/)
      const reinstate = (values: Values) => answer(() => change("teacher_school_departures", id, values))
      expect(await reinstate({ reinstated_at: NOW })).toBe("23514 teacher_school_departures_reinstated_together")
      expect(await reinstate({ reinstated_by_id: admin.id })).toBe("23514 teacher_school_departures_reinstated_together")
      expect(await reinstate({ reinstated_at: NOW, reinstated_by_id: admin.id })).toBe("acceptée")
      expect(await answer(() => leave(school.id))).toBe("acceptée")
      expect(await answer(async () => leave((await create("schools")).id))).toBe("acceptée")
    }),
  )

  test(
    "un départ retient son enseignant, son établissement et son auteur",
    inRollback(async () => {
      const departure = await create("teacher_school_departures")
      for (const id of [departure.teacher_id, departure.detached_by_id]) expect(await answer(() => remove("users", id))).toMatch(/^23503 /)
      expect(await answer(() => remove("schools", departure.school_id))).toMatch(/^23503 /)
    }),
  )
})

describe("direction", () => {
  test(
    "un compte de direction n'a qu'un établissement",
    inRollback(async () => {
      const { user_id } = await create("school_staffs", { position: "deputy" })
      expect(await answer(() => create("school_staffs", { user_id, position: "deputy" }))).toBe("23505 index_school_staffs_on_user_id")
    }),
  )

  test(
    "une direction a l'une des quatre fonctions, jamais aucune",
    inRollback(async () => {
      const { id } = await create("school_staffs")
      const appoint = (position: string | null) => answer(() => change("school_staffs", id, { position }))
      for (const position of ["head", "deputy", "educator", "secretary"]) expect(await appoint(position), position).toBe("acceptée")
      for (const position of ["principal", "censor", ""])
        expect(await appoint(position), position).toBe("23514 school_staffs_position_values")
      expect(await appoint(null)).toBe("23502 position")
    }),
  )

  test(
    "un établissement a un seul chef actif ; un chef archivé ne compte pas",
    inRollback(async () => {
      const school_id = (await create("schools")).id
      const archivist = await person("team")
      const head = (values: Values) => answer(() => make("school_staffs", { position: "head", ...values }))
      expect(await head({ school_id })).toBe("acceptée")
      expect(await head({ school_id })).toMatch(/^23505 index_school_staffs_/)
      expect(await head({ school_id, archived_at: NOW, archived_by_id: archivist.id })).toBe("acceptée")
      expect(await head({})).toBe("acceptée")
    }),
  )

  test(
    "une arrivée vaut invitation par défaut, et un retrait nomme son auteur",
    inRollback(async () => {
      const { id } = await create("school_staffs")
      await change("school_staffs", id, { joined_via: sql`DEFAULT` })
      expect(await db().selectFrom("school_staffs").select("joined_via").where("id", "=", id).executeTakeFirst()).toEqual({
        joined_via: "invitation",
      })
      const archivist = await person("team")
      const set = (values: Values) => answer(() => change("school_staffs", id, values))
      expect(await set({ joined_via: "self" })).toBe("23514 school_staffs_joined_via_values")
      expect(await set({ archived_at: NOW })).toBe("23514 school_staffs_archived_together")
      expect(await set({ archived_by_id: archivist.id })).toBe("23514 school_staffs_archived_together")
      expect(await set({ archived_at: NOW, archived_by_id: archivist.id })).toBe("acceptée")
    }),
  )

  test(
    "une invitation de direction a un établissement et une fonction",
    inRollback(async () => {
      const school_id = (await create("schools")).id
      const invite = (values: Values) => answer(() => make("invitations", { kind: "school_staff", team_role: null, ...values }))
      expect(await invite({ school_id, position: "educator" })).toBe("acceptée")
      expect(await invite({ position: "deputy" })).toBe("23514 invitations_staff_has_school")
      expect(await invite({ school_id, position: null })).toBe("23514 invitations_staff_has_position")
      expect(await invite({ school_id, position: "principal" })).toBe("23514 invitations_position_values")
    }),
  )
})

describe("comptes, classes et imports", () => {
  test(
    "un compte de l'équipe a un rôle d'équipe, et lui seul",
    inRollback(async () => {
      expect(await answer(() => make("users", { role: "team", team_role: null }))).toBe("23514 users_team_role_iff_team")
      expect(await answer(() => make("users", { role: "student", team_role: "admin" }))).toBe("23514 users_team_role_iff_team")
      expect(await answer(() => make("users", { role: "team", team_role: "content" }))).toBe("acceptée")
    }),
  )

  test(
    "un contact est un numéro ivoirien, unique quand il existe",
    inRollback(async () => {
      const user = (contact: string | null) => answer(() => create("users", { contact }))
      for (const contact of ["0712345678", null, null]) expect(await user(contact)).toBe("acceptée")
      expect(await user("0712345678")).toBe("23505 index_users_on_contact")
      for (const contact of ["0912345678", "071234567", "+225071234"])
        expect(await user(contact), contact).toBe("23514 users_contact_format")
    }),
  )

  test(
    "une année scolaire tient sur deux années qui se suivent",
    inRollback(async () => {
      const classroom = (school_year: string) => answer(() => create("classrooms", { school_year }))
      expect(await classroom("2026-2027")).toBe("acceptée")
      for (const year of ["2026-2028", "2026-2026", "2026"]) expect(await classroom(year), year).toBe("23514 classrooms_school_year_format")
    }),
  )

  test(
    "un import garde l'empreinte de son fichier, sauf s'il n'en a pas",
    inRollback(async () => {
      const report = (kind: string) => answer(() => make("import_reports", { kind, status: "completed", checksum_sha256: null }))
      for (const kind of ["school_codes", "classroom_links", "classrooms"]) expect(await report(kind), kind).toBe("acceptée")
      for (const kind of ["schools", "course_tree", "exercises", "drenas"])
        expect(await report(kind), kind).toBe("23514 import_reports_checksum_unless_generation")
    }),
  )

  test(
    "les nombres d'un import terminé tombent juste",
    inRollback(async () => {
      const report = (imported_count: number, error_count: number) =>
        answer(() => make("import_reports", { kind: "schools", total_count: 3, imported_count, skipped_count: 0, error_count }))
      expect(await report(2, 1)).toBe("acceptée")
      expect(await report(2, 0)).toBe("23514 import_reports_completed_counts_add_up")
    }),
  )

  test(
    "un même fichier se réimporte, mais un seul import par type tourne à la fois",
    inRollback(async () => {
      const checksum_sha256 = String(nextNumber()).padStart(64, "0")
      const report = (kind: string, status: string) => answer(() => make("import_reports", { kind, status, checksum_sha256 }))
      for (const status of ["completed", "completed", "queued"]) expect(await report("schools", status)).toBe("acceptée")
      expect(await report("schools", "importing")).toMatch(/^23505 index_import_reports_/)
      expect(await report("drenas", "importing")).toBe("acceptée")
    }),
  )
})
