import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { AccountLookupModel } from "#contracts/teams/account-lookups.ts"
import accountDeletions from "#server/api/teams/account-deletions.routes.ts"
import accountLookups from "#server/api/teams/account-lookups.routes.ts"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { exerciseWith, gapRow, sessionRow } from "../../../assessment/repositories/support.ts"
import { clientFor, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf, ownedBy, type Person, person, requestFor, requests } from "./accounts-support.ts"

withDatabase()
testApp([accountDeletions, accountLookups])

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
const deletion = (user: { public_id: string }) => `/api/teams/accounts/${user.public_id}/deletion`
const reload = (user: { id: number }) => db().selectFrom("users").selectAll().where("id", "=", user.id).executeTakeFirstOrThrow()
const failure = (user_id: number | null) =>
  create("login_attempts", { contact: "0511223344", user_id, succeeded: false, kind: "pin", created_at: new Date(Date.now() - 3_600_000) })

it(
  "le compte est anonymisé table par table ; rien d'un autre élève ne bouge, et la date de la demande va au journal",
  inRollback(async () => {
    const [student, other] = [await person(), await create("users")]
    const exercise = await exerciseWith()
    const learned = async (user: Person) => {
      const pair = { student_id: user.id, exercise_id: exercise.id }
      const session = await sessionRow({ ...pair, status: "completed", score_percent: 80 })
      await create("question_attempts", { exercise_session_id: session.id, question_id: exercise.questions[0]?.id ?? 0 })
      await create("exercise_badges", { ...pair, exercise_session_id: session.id, level: "gold" })
      await gapRow(user.id, exercise.essential_id ?? 0, { source_session_id: session.id })
      await create("analytics_events", { name: "exercise_completed", user_id: user.id, role: "student" })
      await create("analytics_weekly_actives", { week_start: "2026-11-30", user_id: user.id, role: "student" })
      await create("classroom_students", { student_id: user.id })
      await create("pin_recovery_codes", { user_id: user.id })
      await clientFor(user)
      return session.id
    }
    const kept = async (user: Person, sessionId: number) => {
      const rowsOf = async (table: "exercise_sessions" | "exercise_badges" | "knowledge_gaps") =>
        (await db().selectFrom(table).select("id").where("student_id", "=", user.id).execute()).length
      const attempts = db().selectFrom("question_attempts").select("id").where("exercise_session_id", "=", sessionId)
      const active = db().selectFrom("classroom_students").select("id").where("student_id", "=", user.id).where("left_at", "is", null)
      return {
        sessions: await ownedBy("sessions", user),
        codes: await ownedBy("pin_recovery_codes", user),
        events: await ownedBy("analytics_events", user),
        weeks: await ownedBy("analytics_weekly_actives", user),
        exercises: await rowsOf("exercise_sessions"),
        badges: await rowsOf("exercise_badges"),
        gaps: await rowsOf("knowledge_gaps"),
        attempts: (await attempts.execute()).length,
        classrooms: (await active.execute()).length,
      }
    }
    const [mine, theirs] = [await learned(student), await learned(other)]
    const everything = { sessions: 1, codes: 1, events: 1, weeks: 1, exercises: 1, badges: 1, gaps: 1, attempts: 1, classrooms: 1 }
    expect(await kept(student, mine)).toEqual(everything)
    for (const id of [student.id, null, null]) await failure(id)
    const admin = await signInAs("team")

    expect(await admin.post(deletion(student), { requested_on: day(-3) })).toMatchObject({
      status: 200,
      json: { requestedOn: day(-3), flash: { kind: "notice", message: "Compte de Awa Koné supprimé." } },
    })

    const gone = await reload(student)
    expect(gone).toMatchObject({ first_name: "Compte", last_name: "supprimé", contact: null, anonymized_at: expect.any(Date) })
    expect(gone.pin_digest).not.toBe(student.pin_digest)
    expect(await new UserRepository().findByContact({ contact: "0511223344" })).toBeNull()
    expect(await kept(student, mine)).toEqual(Object.fromEntries(Object.keys(everything).map((name) => [name, 0])))
    expect(await kept(other, theirs)).toEqual(everything)
    expect(await reload(other)).toEqual(other)
    // Le numéro libéré peut être repris : ni échec ni verrou de l'ancien titulaire.
    expect(await db().selectFrom("login_attempts").select("id").execute()).toEqual([])
    expect((await new LoginAttemptRepository().consecutiveFailures({ contact: "0511223344", kind: "pin" })).count).toBe(0)
    expect(await auditsOf("user.anonymized")).toEqual([
      { actor_id: admin.user.id, subject_type: "User", subject_id: student.id, metadata: { requested_on: day(-3) } },
    ])
  }),
)

it(
  "la fenêtre nomme l'élève et laisse la date vide sans demande enregistrée",
  inRollback(async () => {
    const student = await person()
    const { status, json } = await (await signInAs("team")).get(`${deletion(student)}/new`)
    expect([status, json]).toEqual([200, { publicId: student.public_id, displayName: "Awa Koné", requestedOn: null, today: day(0) }])
  }),
)

it(
  "la demande enregistrée donne sa date à la fenêtre, et passe en « traitée » avec le compte",
  inRollback(async () => {
    const [student, admin] = [await person(), await signInAs("team")]
    await requestFor(student, day(-6), await create("users", { role: "team" }))
    expect((await admin.get(`${deletion(student)}/new`)).json).toMatchObject({ requestedOn: day(-6) })
    expect((await admin.post(deletion(student), { requested_on: day(-6) })).status).toBe(200)
    expect(await requests()).toMatchObject([{ status: "processed", closed_by_id: admin.user.id, closed_at: expect.any(Date) }])
    expect(await auditsOf("user.anonymized")).toMatchObject([{ metadata: { requested_on: day(-6) } }])
  }),
)

it(
  "une date absente ou future est refusée : rien ne change, la demande reste en attente",
  inRollback(async () => {
    const [student, admin] = [await person(), await signInAs("team")]
    await requestFor(student, day(0), admin.user)
    for (const [requested_on, message] of [
      ["", "Saisissez la date à laquelle la demande a été reçue."],
      [day(1), "La date de la demande ne peut pas être dans le futur."],
    ])
      expect(await admin.post(deletion(student), { requested_on })).toMatchObject({
        status: 422,
        json: { errors: { requested_on: [message] } },
      })
    expect(await reload(student)).toEqual(student)
    expect(await auditsOf("user.anonymized")).toEqual([])
    expect(await requests()).toMatchObject([{ status: "pending" }])
  }),
)

it(
  "seul l'admin de l'équipe supprime : 403 pour tous les autres, à qui la recherche ne propose rien",
  inRollback(async () => {
    const student = await person()
    const denied = [
      await signInAs("student"),
      await signInAs("teacher"),
      await signInAs("school_admin"),
      await signInAs("team", { team_role: "content" }),
      await signInAs("team", { team_role: "field" }),
    ]
    for (const client of denied) {
      expect((await client.get(`${deletion(student)}/new`)).status).toBe(403)
      expect((await client.post(deletion(student), { requested_on: day(0) })).status).toBe(403)
      if (client.user.role !== "team") continue
      const { json } = await client.get<AccountLookupModel>("/api/teams/accounts?contact=0511223344")
      expect(json.account).toMatchObject({ publicId: student.public_id, canDelete: false })
    }
    expect((await reload(student)).anonymized_at).toBeNull()
  }),
)

it(
  "enseignant, membre de l'équipe, compte déjà supprimé ou inconnu : 404",
  inRollback(async () => {
    const admin = await signInAs("team")
    const others = [
      await create("users", { role: "teacher" }),
      await create("users", { role: "team", team_role: "content" }),
      await create("users", { anonymized_at: new Date() }),
      { public_id: "inconnu" },
    ]
    for (const user of others) {
      expect((await admin.get(`${deletion(user)}/new`)).status).toBe(404)
      expect((await admin.post(deletion(user), { requested_on: day(0) })).status).toBe(404)
    }
    expect(await auditsOf("user.anonymized")).toEqual([])
  }),
)

it(
  "la recherche ne propose la suppression que pour un élève",
  inRollback(async () => {
    await person()
    await person({ role: "teacher", contact: "0511223355" })
    const admin = await signInAs("team")
    const canDelete = async (contact: string) =>
      (await admin.get<AccountLookupModel>(`/api/teams/accounts?contact=${contact}`)).json.account?.canDelete
    expect([await canDelete("0511223344"), await canDelete("0511223355")]).toEqual([true, false])
  }),
)
