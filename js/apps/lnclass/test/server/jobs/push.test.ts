import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { addDays, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { afterEach, beforeEach, expect, it, type MockInstance, vi } from "vitest"
import { t } from "#i18n/server.ts"
import { configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import { WebPushGateway } from "#server/infrastructure/communication/gateways/web-push-gateway.ts"
import deliverPushNotifications from "#server/jobs/communication/deliver-push-notifications.job.ts"
import purgePushData from "#server/jobs/communication/purge-push-data.job.ts"
import { ago, completed, courseIn, NOW, sendSheet, subscriber } from "../../communication/queries/push-candidates/support.ts"
import { classroom, teacher } from "../../communication/queries/support.ts"
import { DAY, HOUR, pick, teamMember } from "../../communication/repositories/support.ts"
import { config, withDatabase } from "../../support/index.ts"

type Deliver = WebPushGateway["deliver"]
let gateway: MockInstance<Deliver>
let lines: { event?: string }[]

withDatabase()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  gateway = vi.spyOn(WebPushGateway.prototype, "deliver").mockResolvedValue("delivered")
  lines = []
  captureLogs((line) => lines.push(JSON.parse(line)))
})
afterEach(() => {
  captureLogs(null)
  configure(null)
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const open = (deliveryEnabled: boolean) => configure({ ...config(), push: { ...config().push, deliveryEnabled } })
const tick = async (motive: "inactive" | "assignment_due" | "teacher_assignment") =>
  create("push_motive_settings", { motive, automatic: true, updated_by_id: (await teamMember()).id, updated_at: NOW })
const sent = () => gateway.mock.calls.map(([{ message }]) => message.body)
const statuses = async () => pick(await db().selectFrom("push_deliveries").select("status").execute(), "status")
const delivery = (user_id: number, object_key: string, sent_at: Date) =>
  create("push_deliveries", { user_id, motive: "result", object_key, sent_at, status: "delivered" })

/** Un élève abonné, dont la dernière session finie date de trois jours. */
async function inactive() {
  const student = await subscriber()
  await completed(student.id, (await courseIn("Maths")).id, ago(3 * DAY))
  return student
}

it(
  "case décochée, un passage n'envoie rien et ne note rien",
  inRollback(async () => {
    await inactive()
    open(true)
    expect(await deliverPushNotifications.perform({})).toEqual({})
    expect(sent()).toEqual([])
    expect(await statuses()).toEqual([])
  }),
)

it(
  "interrupteur fermé : aucun appel au service, l'envoi est noté disabled ; le compte se journalise, vide compris",
  inRollback(async () => {
    await inactive()
    await tick("inactive")
    open(false)
    expect(await deliverPushNotifications.perform({})).toEqual({ disabled: 1 })
    expect(sent()).toEqual([])
    expect(await statuses()).toEqual(["disabled"])
    vi.setSystemTime(new Date("2026-11-18T03:00:00Z"))
    expect(await deliverPushNotifications.perform({})).toEqual({})
    expect(lines.filter(({ event }) => event === "push_notifications")).toMatchObject([{ byStatus: { disabled: 1 } }, { byStatus: {} }])
  }),
)

it(
  "l'élève inactif depuis 3 jours reçoit son message une seule fois",
  inRollback(async () => {
    await inactive()
    await tick("inactive")
    open(true)
    expect(await deliverPushNotifications.perform({})).toEqual({ delivered: 1 })
    expect(sent()).toEqual([t("communication.push.messages.inactive.body")])
    expect(await statuses()).toEqual(["delivered"])
    expect(await db().selectFrom("push_subscriptions").select("last_success_at").execute()).toEqual([{ last_success_at: NOW }])

    expect(await deliverPushNotifications.perform({})).toEqual({})
    expect(gateway).toHaveBeenCalledTimes(1)
  }),
)

it(
  "« Devoir à rendre » coché part pour tous, avec sa matière",
  inRollback(async () => {
    await tick("assignment_due")
    const group = await classroom()
    await subscriber(group.id)
    const course = await courseIn("Géographie", group.level_id)
    await sendSheet(3, {
      classroomId: group.id,
      courseId: course.id,
      assigned_by_id: (await teacher()).id,
      batch_public_id: "AUTO0000000000",
      due_on: addDays(toCalendarDate(NOW), 1),
    })
    open(true)
    expect(await deliverPushNotifications.perform({})).toEqual({ delivered: 1 })
    expect(sent()).toEqual([t("communication.push.messages.assignment_due.body", { material: "Géographie" })])
  }),
)

it(
  "le rappel de l'enseignant : trois par jour au plus, un seul si le passage se rejoue dans l'heure ; rien une fois l'exercice donné",
  inRollback(async () => {
    const room = await classroom(null, { school_year: "2026-2027" })
    const pupil = await create("users", { role: "student" })
    await create("classroom_students", { classroom_id: room.id, student_id: pupil.id, primary: true })
    const yao = await teacher({ classrooms: [room] })
    await create("push_subscriptions", { user_id: yao.id })
    await create("classroom_session_days", { teacher_id: yao.id, classroom_id: room.id, weekday: 3 })
    await tick("teacher_assignment")
    open(true)
    const passAt = async (time: string) => {
      vi.setSystemTime(new Date(`2026-11-18T${time}:00Z`))
      return deliverPushNotifications.perform({})
    }
    for (const time of ["09:45", "10:00", "10:15", "11:00", "14:00", "14:30"]) await passAt(time)
    const body = t("communication.push.messages.teacher_assignment.body", { count: 1 })
    expect(sent()).toEqual([body, body])
    expect(gateway.mock.calls[0]?.[0].message.url).toMatch(/^\/courses\?level=.*&push=teacher_assignment%3A2026-11-18%3A10$/)

    const course = await courseIn("Maths", room.level_id)
    const today = { classroomId: room.id, courseId: course.id, assigned_by_id: yao.id, assigned_at: new Date("2026-11-18T16:00:00Z") }
    await sendSheet(1, today)
    expect(await passAt("19:00")).toEqual({})
    expect(sent()).toHaveLength(2)
  }),
)

it.each([
  ["dix envois déjà partis ce jour : plus rien ne part", 10, 3 * HOUR, {}],
  ["un envoi parti il y a une heure ne bloque pas l'élève", 1, HOUR, { delivered: 1 }],
])("%s", (_title, count, since, tally) =>
  inRollback(async () => {
    const student = await inactive()
    await tick("inactive")
    for (let index = 0; index < count; index++) await delivery(student.id, `result:${index}`, ago(since))
    open(true)
    expect(await deliverPushNotifications.perform({})).toEqual(tally)
  })(),
)

it(
  "des clés d'envoi absentes se signalent une fois par passage",
  inRollback(async () => {
    gateway.mockRestore()
    await inactive()
    await tick("inactive")
    configure({ ...config(), push: { publicKey: null, privateKey: null, subject: null, deliveryEnabled: true } })
    await deliverPushNotifications.perform({})
    expect(lines.filter(({ event }) => event === "push_vapid_missing")).toMatchObject([{ level: "warn", students: 1 }])
  }),
)

it("un seul passage à la fois, tous les quarts d'heure ; la purge à 5 h", () => {
  expect(deliverPushNotifications).toMatchObject({ exclusive: true, cron: "*/15 * * * *" })
  expect(purgePushData.cron).toBe("0 5 * * *")
})

it(
  "la purge efface abonnements muets depuis 60 jours, envois, validations et réglages de plus de 90 jours",
  inRollback(async () => {
    const { id: user_id } = await create("users", { role: "student" })
    const team = await teamMember()
    const subscription = (columns: object) => create("push_subscriptions", { user_id, ...columns })
    await subscription({ last_success_at: ago(61 * DAY) })
    await subscription({ created_at: ago(61 * DAY), updated_at: ago(61 * DAY) })
    const kept = [await subscription({ last_success_at: ago(59 * DAY) }), await subscription({ created_at: NOW, updated_at: NOW })]
    await delivery(user_id, "vieux", ago(91 * DAY))
    const recentDelivery = await delivery(user_id, "recent", ago(89 * DAY))
    const approval = (motive: string, at: Date) =>
      create("push_approvals", { motive, on_date: toCalendarDate(at), approved_by_id: team.id, approved_at: at })
    const oldApproval = await approval("unfinished", ago(91 * DAY))
    await create("push_approval_recipients", { push_approval_id: oldApproval.id, user_id, object_key: "unfinished:x" })
    const recentApproval = await approval("result", ago(89 * DAY))
    const change = (changed_at: Date) =>
      create("push_motive_setting_changes", { motive: "assignment_due", automatic: true, changed_by_id: team.id, changed_at })
    await change(ago(91 * DAY))
    const recentChange = await change(ago(89 * DAY))

    expect(await purgePushData.perform({})).toEqual({ subscriptions: 2, deliveries: 1, approvals: 1, settingChanges: 1 })

    const ids = async (table: "push_subscriptions" | "push_deliveries" | "push_approvals" | "push_motive_setting_changes") =>
      pick(await db().selectFrom(table).select("id").orderBy("id").execute(), "id")
    expect(await ids("push_subscriptions")).toEqual(pick(kept, "id"))
    expect(await ids("push_deliveries")).toEqual([recentDelivery.id])
    expect(await ids("push_approvals")).toEqual([recentApproval.id])
    expect(await ids("push_motive_setting_changes")).toEqual([recentChange.id])
    expect(await db().selectFrom("push_approval_recipients").select("id").execute()).toEqual([])

    await purgePushData.perform({})
    expect(lines.filter(({ event }) => event === "push_data_purged")).toMatchObject([
      { subscriptions: 2, deliveries: 1, approvals: 1, settingChanges: 1 },
      { subscriptions: 0, deliveries: 0, approvals: 0, settingChanges: 0 },
    ])
  }),
)
