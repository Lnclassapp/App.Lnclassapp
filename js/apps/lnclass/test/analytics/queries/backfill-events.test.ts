import { db, sql } from "@lnclass/db"
import { create, nextNumber } from "@lnclass/db/testing"
import type { EventName } from "@lnclass/domain/analytics/entities/event"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { expect } from "vitest"
import { BackfillEvents, type BackfillInput } from "#server/infrastructure/analytics/queries/backfill-events.ts"
import { RollupWeeklyActives } from "#server/infrastructure/analytics/queries/rollup-weekly-actives.ts"
import { check, joinClass, logEvent, logSignup, onTestDatabase, sole, update } from "./support.ts"

onTestDatabase()

const AT = new Date("2026-03-01T23:59:30Z")
const DAY = "2026-03-01"
const after = (seconds: number) => new Date(AT.getTime() + seconds * 1000)
const backfill = (options: BackfillInput = {}) => new BackfillEvents({ batchSize: 2 }).call(options)
const events = (name: EventName) =>
  db().selectFrom("analytics_events").selectAll().where("name", "=", name).orderBy("occurred_at").execute()
const keysOf = async (name: EventName) => (await events(name)).map((event) => event.dedup_key)
const properties = (event: { properties: unknown }) => event.properties as Record<string, unknown>
const teacher = () => create("users", { role: "teacher" })
const total = async () => (await db().selectFrom("analytics_events").select("id").execute()).length

async function setup() {
  const classroom = await create("classrooms")
  const student = await create("users", { created_at: AT, origin_source: "whatsapp" })
  await joinClass(student.id, classroom.id, { joined_at: AT })
  return { classroom, student }
}

const assign = (classroom_id: number, assigned_by_id: number, batch_public_id: string) =>
  create("classroom_assignments", { classroom_id, assigned_by_id, batch_public_id, assigned_at: AT })
const card = (given: Parameters<typeof create<"billing_activation_cards">>[1]) =>
  create("billing_activation_cards", { serial: nextNumber(), code: `code-${nextNumber()}`, price_xof: 10_000, activated_at: AT, ...given })

/** Un parrainage, une invitation d'élève, un partage et une visite. */
async function growthFacts(classroom: { id: number; school_id: number }, invitedId: number, visitorId: number | null) {
  const sharer = await teacher()
  const referee = await teacher()
  await create("referrals", {
    referrer_id: (await teacher()).id,
    referee_id: referee.id,
    school_id: classroom.school_id,
    source: "sponsor",
    created_at: AT,
  })
  const inviter = await create("users")
  await create("signup_attributions", {
    student_id: invitedId,
    classroom_id: classroom.id,
    source: "student_invite",
    inviter_id: inviter.id,
  })
  await create("referral_shares", { user_id: sharer.id, channel: "whatsapp", created_at: AT })
  await create("growth_visits", { source: "whatsapp", campaign: "rentree", created_at: AT, student_id: visitorId })
  return { sharer, referee }
}

check("inscription, classe, leçon et séances portent les clés des use cases en direct", async () => {
  const { classroom, student } = await setup()
  const read = await create("essential_reads", { student_id: student.id, first_read_at: AT })
  const session = await create("exercise_sessions", {
    student_id: student.id,
    status: "completed",
    score_percent: 80,
    started_at: after(-60),
    completed_at: AT,
  })
  await backfill()
  const keys = {
    active_day: `active:${student.id}:${DAY}`,
    classroom_joined: `join:${student.id}:${classroom.id}`,
    exercise_completed: `done:${session.public_id}`,
    exercise_started: `start:${session.public_id}`,
    lesson_read: `read:${student.id}:${read.essential_id}`,
    signup_completed: `user:${student.id}`,
  }
  const own = (await db().selectFrom("analytics_events").selectAll().where("user_id", "=", student.id).execute()).map((event) => [
    event.name,
    event.dedup_key,
  ])
  expect(own.sort()).toEqual(Object.entries(keys))
  expect(await db().selectFrom("analytics_events").select("backfilled").distinct().execute()).toEqual([{ backfilled: true }])
  const done = sole(await events("exercise_completed"))
  expect(done).toMatchObject({ school_id: classroom.school_id, classroom_id: classroom.id, role: "student" })
  expect(properties(done)).toEqual({ exercise_id: session.exercise_id, score: 80, duration_s: 60, assigned: false })
  const signup = (await events("signup_completed")).find((event) => event.user_id === student.id)
  expect(signup && properties(signup)).toEqual({ source: "whatsapp" })
})

check("un compte anonymisé ne revient pas : ni inscription, ni classe", async () => {
  const { student } = await setup()
  await update("users", student.id, { anonymized_at: AT })
  await backfill()
  expect(await db().selectFrom("analytics_events").selectAll().where("user_id", "=", student.id).execute()).toEqual([])
})

check("aucune source ne ramène un compte anonymisé, ni dans le journal ni dans l'agrégat hebdomadaire", async () => {
  const { classroom } = await setup()
  const invited = await create("users")
  const carded = await create("users")
  const { sharer, referee } = await growthFacts(classroom, invited.id, carded.id)
  await assign(classroom.id, sharer.id, "Batch000000009")
  await card({ state: "activated", student_id: carded.id, school_id: classroom.school_id })
  const gone = [sharer.id, referee.id, invited.id, carded.id]
  for (const id of gone) await update("users", id, { anonymized_at: AT })
  await backfill()
  await new RollupWeeklyActives().call({ weeks: [SchoolWeek.containing(DAY)] })
  for (const table of ["analytics_events", "analytics_weekly_actives"] as const)
    expect(await db().selectFrom(table).select("user_id").where("user_id", "in", gone).execute()).toEqual([])
})

check("le jour est celui d'Abidjan, UTC+0", async () => {
  await setup()
  await backfill()
  expect(sole(await events("signup_completed")).occurred_on).toBe(DAY)
})

check("une deuxième reprise n'écrit rien de plus, même pour un instant à la microseconde", async () => {
  const { student } = await setup()
  await create("exercise_sessions", { student_id: student.id, status: "started" })
  const attempt = await create("login_attempts", { user_id: student.id, succeeded: true, kind: "pin", created_at: AT })
  await sql`UPDATE login_attempts SET created_at = '2026-03-01 23:59:30.123456' WHERE id = ${attempt.id}`.execute(db())
  await backfill()
  const before = await total()
  expect(await keysOf("login_succeeded")).toEqual([null])
  expect((await backfill()).written).toBe(0)
  expect(await total()).toBe(before)
})

check("un fait déjà journalisé en direct n'est pas doublé", async () => {
  const { student } = await setup()
  await logSignup(student.id, { at: AT })
  await backfill()
  expect((await events("signup_completed")).map((event) => event.backfilled)).toEqual([false])
})

check("les faits sans clé s'arrêtent au premier événement direct du même nom ; un échec n'est pas une connexion", async () => {
  const { student } = await setup()
  for (const [seconds, succeeded] of [
    [0, true],
    [1, false],
    [3600, true],
  ] as const)
    await create("login_attempts", { user_id: student.id, succeeded, kind: "pin", created_at: after(seconds) })
  await logEvent("login_succeeded", { at: after(1800), user_id: student.id, properties: { kind: "pin" } })
  await backfill()
  expect((await events("login_succeeded")).map((event) => event.backfilled)).toEqual([true, false])
})

check("un envoi d'exercices donne un événement par classe, avec son nombre d'exercices", async () => {
  const { classroom } = await setup()
  const { id } = await teacher()
  for (let n = 0; n < 2; n++) await assign(classroom.id, id, "Batch000000001")
  await backfill()
  const event = sole(await events("assignment_created"))
  expect([event.dedup_key, properties(event)]).toEqual([`assign:Batch000000001:${classroom.id}`, { exercises: 2 }])
  expect((await events("active_day")).filter((day) => day.user_id === id).map((day) => day.dedup_key)).toEqual([`active:${id}:${DAY}`])
})

check("cartes, versements et envois reviennent avec leurs montants figés", async () => {
  const { classroom, student } = await setup()
  const team = await create("users", { role: "team" })
  const place = { student_id: student.id, school_id: classroom.school_id }
  const on = await card({ ...place, state: "activated" })
  const off = await card({ ...place, state: "cancelled", cancelled_at: after(60), cancelled_by_id: team.id })
  const remittance = await create("billing_remittances", { amount_xof: 5_000, recorded_by_id: team.id, created_at: AT })
  const delivery = await create("push_deliveries", { user_id: student.id, status: "delivered", sent_at: AT })
  await create("push_deliveries", { user_id: student.id, status: "failed", sent_at: AT })
  // Deux exercices annoncés ensemble : une seule notification.
  const grouped = { user_id: student.id, motive: "assignment_new", status: "delivered", sent_at: AT }
  const announced = await create("push_deliveries", { ...grouped, object_key: "assignment_new:a" })
  await create("push_deliveries", { ...grouped, object_key: "assignment_new:b" })
  await backfill()
  expect(new Set(await keysOf("card_activated"))).toEqual(new Set([`card:${on.public_id}:on`, `card:${off.public_id}:on`]))
  expect((await events("card_activated")).map(properties)).toEqual([{ price_xof: 10_000 }, { price_xof: 10_000 }])
  expect(sole(await events("card_cancelled"))).toMatchObject({ dedup_key: `card:${off.public_id}:off`, user_id: team.id, role: "team" })
  const paid = sole(await events("remittance_recorded"))
  expect([paid.dedup_key, properties(paid)]).toEqual([`remit:${remittance.id}`, { amount_xof: 5_000 }])
  expect(await keysOf("push_sent")).toEqual([`push:${delivery.id}`, `push:${announced.id}`])
})

check("classes, parrainages, invitations, partages et visites reviennent, ceux sans clé une seule fois", async () => {
  const { classroom, student } = await setup()
  const { referee } = await growthFacts(classroom, student.id, null)
  await backfill()
  await backfill()
  expect(await keysOf("class_created")).toContain(`class:${classroom.id}`)
  const referrals = await events("referral_signup")
  expect(referrals.map((event) => event.dedup_key).sort()).toEqual([`referral:${referee.id}`, `referral:${student.id}`].sort())
  const invited = referrals.find((event) => event.user_id === student.id)
  expect(invited && properties(invited)).toEqual({ source: "student_invite", inviter_role: "student" })
  expect(properties(sole(await events("share_clicked")))).toEqual({ channel: "whatsapp" })
  expect(properties(sole(await events("visit_landed")))).toEqual({ source: "whatsapp", campaign: "rentree" })
})

check("les faits sans source ne reviennent pas", async () => {
  await setup()
  await backfill()
  for (const name of ["push_opened", "pwa_installed", "invite_opened", "signup_started", "app_opened"] as const)
    expect(await events(name)).toEqual([])
})

check("les jours repris sont rendus, et agrégés sur demande", async () => {
  await setup()
  expect((await backfill({ rollup: true })).days).toContain(DAY)
  const days = await db().selectFrom("analytics_daily_counts").select("day").distinct().execute()
  expect(days.map((row) => row.day)).toContain(DAY)
})

check("un envoi fait par une direction est repris sans jour actif pour elle", async () => {
  const { classroom } = await setup()
  const admin = await create("users", { role: "school_admin" })
  await assign(classroom.id, admin.id, "Batch000000002")
  await backfill()
  expect(sole(await events("assignment_created")).role).toBe("school_admin")
  expect((await events("active_day")).filter((event) => event.user_id === admin.id)).toEqual([])
})

check("chaque lot est annoncé : sa source, son dernier id, les événements écrits", async () => {
  const { student } = await setup()
  const reports: unknown[] = []
  await backfill({ only: ["users"], onBatch: (...report) => reports.push(report) })
  expect(reports).toEqual([["users", student.id, 1]])
})

check("les lots s'enchaînent jusqu'au dernier ; une reprise se limite à des sources et repart après un id", async () => {
  await setup()
  for (let n = 0; n < 4; n++) await create("users")
  const { written, rows, lastIds } = await backfill({ only: ["users"] })
  expect([written, rows]).toEqual([5, 5])
  expect(await db().selectFrom("analytics_events").select("name").distinct().execute()).toEqual([{ name: "signup_completed" }])
  expect(await new BackfillEvents().call({ only: ["users"], after: lastIds })).toEqual({ written: 0, rows: 0, days: [], lastIds: {} })
})
