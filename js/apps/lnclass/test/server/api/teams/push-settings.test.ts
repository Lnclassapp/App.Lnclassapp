import { create } from "@lnclass/db/testing"
import { PushMotive } from "@lnclass/domain/communication/entities/push-motive"
import { afterEach, beforeAll, beforeEach, expect, vi } from "vitest"
import type { PushSettingsModel } from "#contracts/teams/push-settings.ts"
import pushSettings from "#server/api/teams/push-settings.routes.ts"
import { configure } from "#server/config.ts"
import { type Client, config, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { check, DAY, HOUR, shift } from "../communication/support.ts"

const API = "/api/teams/notifications"
const NOW = new Date("2026-11-25T12:00:00Z")
withDatabase()
beforeAll(() => void testApp(pushSettings))
const push = (changes: Partial<ReturnType<typeof config>["push"]>) => configure({ ...config(), push: { ...config().push, ...changes } })
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  push({
    deliveryEnabled: true,
    publicKey: "BPublicKeyForTests",
    privateKey: "PrivateKeyForTests",
    subject: "mailto:equipe@example.test",
  })
})
afterEach(() => {
  configure(null)
  vi.useRealTimers()
})
const read = async (client: Client) => {
  const reply = await client.get<PushSettingsModel>(API)
  expect(reply.status).toBe(200)
  return reply.json
}
const awa = () => create("users", { role: "team", first_name: "Awa", last_name: "Koné" })
const changed = (motive: string, automatic: boolean, changed_by_id: number, changed_at: Date) =>
  create("push_motive_setting_changes", { motive, automatic, changed_by_id, changed_at })

check("la page est à toute l'équipe, à personne d'autre", async () => {
  await expectRights(`GET ${API}`, { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 200 })
  for (const team_role of ["admin", "content", "field"] as const)
    expect((await read(await signInAs("team", { team_role }))).canManage, team_role).toBe(team_role === "admin")
})

check("les huit motifs, dans l'ordre de priorité, avec leur exemple ; rien de coché au départ, historique vide", async () => {
  const { modes, history } = await read(await signInAs("team"))
  expect(modes.map(({ motive }) => motive)).toEqual([...PushMotive.PRIORITY])
  expect(modes.every(({ automatic }) => !automatic)).toBe(true)
  expect(modes.find(({ motive }) => motive === "assignment_new")?.example).toContain("t'a donné 3 exercices")
  expect(modes.find(({ motive }) => motive === "teacher_assignment")?.example).toBe(
    "2 classes ont cours aujourd'hui et attendent votre exercice.",
  )
  expect(history).toEqual([])
})

check("un motif coché dit par qui et quand", async () => {
  const at = new Date("2026-11-20T09:00:00Z")
  await create("push_motive_settings", { motive: "assignment_due", automatic: true, updated_by_id: (await awa()).id, updated_at: at })
  const { modes } = await read(await signInAs("team"))
  expect(modes.find(({ motive }) => motive === "assignment_due")).toMatchObject({
    automatic: true,
    byName: "Awa K.",
    at: at.toISOString(),
  })
  expect(modes.find(({ motive }) => motive === "quiz_prep")?.automatic).toBe(false)
})

check("l'interrupteur et la configuration, jamais la valeur d'une clé", async () => {
  const admin = await signInAs("team")
  expect((await admin.get(API)).text).not.toMatch(/PublicKey|PrivateKey|mailto:/)
  const state = async () => {
    const { switchOn, configured } = await read(admin)
    return { switchOn, configured }
  }
  expect(await state()).toEqual({ switchOn: true, configured: true })
  push({ privateKey: null })
  expect(await state()).toEqual({ switchOn: true, configured: false })
  push({ deliveryEnabled: false })
  expect(await state()).toEqual({ switchOn: false, configured: false })
})

check("l'historique : 14 jours, le plus récent d'abord, envois validés compris, sans nom d'élève", async () => {
  const { id } = await awa()
  const student = await create("users", { first_name: "Eleve", last_name: "Secret" })
  const approval = await create("push_approvals", {
    motive: "inactive",
    approved_by_id: id,
    approved_at: shift(NOW, -2 * HOUR),
    recipients_count: 1,
  })
  await create("push_approval_recipients", { push_approval_id: approval.id, user_id: student.id, object_key: "inactive:3" })
  await changed("assignment_due", true, id, shift(NOW, -DAY))
  await changed("quiz_prep", false, id, shift(NOW, -20 * DAY))
  const { json, text } = await (await signInAs("team")).get<PushSettingsModel>(API)
  expect(json.history).toMatchObject([
    { kind: "approval", motive: "inactive", byName: "Awa K.", count: 1, at: "2026-11-25T10:00:00.000Z" },
    { kind: "setting_on", motive: "assignment_due", byName: "Awa K." },
  ])
  expect(text).not.toMatch(/Secret|Eleve/)
})

check("les anciennes adresses du plan et de la validation n'existent plus", async () => {
  const admin = await signInAs("team")
  expect((await admin.get(`${API}/plan`)).status).toBe(404)
  expect((await admin.post(`${API}/approvals`, { motive: "inactive" })).status).toBe(404)
})
