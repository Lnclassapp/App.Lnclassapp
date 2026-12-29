import { create } from "@lnclass/db/testing"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { expect } from "vitest"
import { TeamInboxQuery } from "#server/infrastructure/analytics/queries/team-inbox-query.ts"
import { check, logEvent, logSignup, onTestDatabase, sole, statementsOf } from "./support.ts"

onTestDatabase()

const NOW = new Date("2026-12-09T10:00:00Z")
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000)
const query = new TeamInboxQuery()

const student = (first_name = "Awa", last_name = "Koné") => create("users", { first_name, last_name })
const reportOn = (study_room_post_id: number, created_at: Date) => create("study_room_reports", { study_room_post_id, created_at })

async function report({ author, at, resolved = false }: { author: { id: number }; at: Date; resolved?: boolean }) {
  const post = await create("study_room_posts", { author_id: author.id, body: "À instruire" })
  const closed = resolved ? { resolved_at: at, resolved_by_id: author.id } : {}
  await create("study_room_reports", { study_room_post_id: post.id, created_at: at, ...closed })
  return post
}

const joinRequest = (given: Parameters<typeof create<"school_join_requests">>[1] = {}) =>
  create("school_join_requests", { status: "pending", created_at: daysAgo(1), ...given })

const deletion = (user: { id: number }, requested_on: string, status = "pending") =>
  create("account_deletion_requests", {
    user_id: user.id,
    requested_on,
    recorded_by_id: user.id,
    status,
    ...(status === "pending" ? {} : { closed_at: NOW, closed_by_id: user.id }),
  })

check("les trois sortes, du plus ancien au plus récent, avec compte, référence et date", async () => {
  const post = await report({ author: await student("Aya", "Koné"), at: daysAgo(2) })
  const school = await create("schools", { name: "Lycée de Bouaké" })
  const teacher = await create("users", { role: "teacher", first_name: "Kofi", last_name: "Yao" })
  await joinRequest({ school_id: school.id, teacher_id: teacher.id, created_at: daysAgo(6) })
  const pupil = await student("Ama", "Diallo")
  await deletion(pupil, "2026-12-04")
  const items = await query.pendingItems({ limit: 10 })
  expect(items.map(({ kind, reference, account, since }) => ({ kind, reference, account, since }))).toEqual([
    { kind: "pending_teacher", reference: school.public_id, account: "Kofi Yao · Lycée de Bouaké", since: daysAgo(6) },
    { kind: "deletion_request", reference: pupil.public_id, account: "Ama Diallo", since: new Date("2026-12-04T00:00:00Z") },
    { kind: "study_room_report", reference: post.public_id, account: "Aya Koné", since: daysAgo(2) },
  ])
})

check("ce qui est déjà traité n'attend personne", async () => {
  await report({ author: await student(), at: daysAgo(3), resolved: true })
  for (const status of ["approved", "rejected"]) await joinRequest({ status, decided_at: NOW })
  for (const status of ["processed", "cancelled"]) await deletion(await student(), "2026-12-06", status)
  expect(await query.pendingItems({ limit: 10 })).toEqual([])
})

check("plusieurs signalements d'un message : une ligne, aussi ancienne que le premier", async () => {
  const post = await report({ author: await student(), at: daysAgo(3) })
  await reportOn(post.id, daysAgo(1))
  expect(sole(await query.pendingItems({ limit: 10 }))).toMatchObject({ reference: post.public_id, since: daysAgo(3) })
})

check("un message d'enseignant invité porte le nom de l'invité, celui d'un élève invité n'en a pas", async () => {
  const room = await create("private_study_rooms")
  for (const [role, guest_name, days] of [
    ["teacher", "Mme Durand", 2],
    ["student", null, 1],
  ] as const) {
    const invitation = await create("private_study_room_invitations", { private_study_room_id: room.id, role, guest_name })
    const post = await create("study_room_posts", { private_study_room_id: room.id, author_id: null, author_invitation_id: invitation.id })
    await reportOn(post.id, daysAgo(days))
  }
  expect((await query.pendingItems({ limit: 10 })).map((item) => item.account)).toEqual(["Mme Durand", ""])
})

check("la limite garde les plus anciens des trois sources", async () => {
  for (const days of [1, 9]) await report({ author: await student(), at: daysAgo(days) })
  await joinRequest({ created_at: daysAgo(7) })
  for (const on of ["2026-12-08", "2026-12-01"]) await deletion(await student(), on)
  const items = await query.pendingItems({ limit: 3 })
  expect(items.map((item) => [item.kind, item.ageDays(NOW)])).toEqual([
    ["study_room_report", 9],
    ["deletion_request", 8],
    ["pending_teacher", 7],
  ])
})

check("seules les sortes demandées sont lues ; trois requêtes au plus, quel que soit le nombre de lignes", async () => {
  for (let n = 0; n < 3; n++) {
    await report({ author: await student(), at: daysAgo(1) })
    await joinRequest()
    await deletion(await student(), "2026-12-08")
  }
  const kinds = (await query.pendingItems({ limit: 10, kinds: ["deletion_request"] })).map((item) => item.kind)
  expect(kinds).toEqual(["deletion_request", "deletion_request", "deletion_request"])
  expect(await query.pendingItems({ limit: 10, kinds: [] })).toEqual([])
  expect(await statementsOf(() => query.pendingItems({ limit: 20 }))).toHaveLength(3)
})

check("les inscrits d'un jour : tous les rôles, ce jour-là seulement", async () => {
  await logSignup(1, { at: "2026-12-09", role: "student" })
  await logSignup(2, { at: "2026-12-09", role: "teacher" })
  await logSignup(3, { at: "2026-12-08", role: "student" })
  await logEvent("lesson_read", { at: "2026-12-09", user_id: 4 })
  expect([await query.signupsOn({ date: "2026-12-09" }), await query.signupsOn({ date: "2026-12-10" })]).toEqual([2, 0])
})

check("les apprenants entre deux jours : élèves distincts avec un exercice terminé, null s'il n'y en a pas", async () => {
  const [from, to] = ["2026-12-07", "2026-12-08"]
  await logEvent("exercise_completed", { at: from, user_id: 1 })
  for (const user_id of [1, 2]) await logEvent("exercise_completed", { at: to, user_id })
  await logEvent("exercise_completed", { at: to, user_id: 3, role: "teacher" })
  await logEvent("exercise_completed", { at: "2026-12-09", user_id: 4 })
  await logEvent("lesson_read", { at: to, user_id: 5 })
  expect(await query.learnersBetween({ from, to })).toBe(2)
  expect(await query.learnersBetween({ from: "2026-11-30", to: "2026-12-01" })).toBeNull()
})

check("les établissements à risque sont ceux que la santé des écoles marque ainsi", async () => {
  const week = SchoolWeek.containing("2026-11-30")
  const [risk, steady] = [await create("schools"), await create("schools")]
  for (const { id } of [risk, steady]) await logEvent("assignment_created", { at: week.sunday, user_id: 9, role: "teacher", school_id: id })
  const actives = async (count: number, first: number, week_start: string, school_id: number) => {
    for (let n = 0; n < count; n++) await create("analytics_weekly_actives", { week_start, user_id: first + n, role: "student", school_id })
  }
  await actives(10, 100, week.shift(-4).monday, risk.id)
  await actives(3, 100, week.monday, risk.id)
  await actives(2, 200, week.monday, steady.id)
  expect(await query.atRiskSchoolsCount({ week })).toBe(1)
})

check("une demande dont l'auteur a rejoint un établissement par ailleurs n'attend plus", async () => {
  const teacher = await create("users", { role: "teacher" })
  await joinRequest({ teacher_id: teacher.id })
  expect(await query.pendingItems({ limit: 10 })).toHaveLength(1)
  await create("teacher_schools", { teacher_id: teacher.id })
  expect(await query.pendingItems({ limit: 10 })).toEqual([])
})
