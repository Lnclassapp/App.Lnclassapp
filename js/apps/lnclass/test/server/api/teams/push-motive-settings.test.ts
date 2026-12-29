import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { beforeAll, expect } from "vitest"
import type { PushMotiveSettingReply } from "#contracts/teams/push-motive-settings.ts"
import motives from "#server/api/teams/push-motive-settings.routes.ts"
import { type Client, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { check } from "../communication/support.ts"

withDatabase()
beforeAll(() => void testApp(motives))
const tick = (client: Client, motive: string, automatic: unknown = "1") =>
  client.patch<PushMotiveSettingReply>(`/api/teams/notifications/motives/${motive}`, { automatic })
const settings = () => db().selectFrom("push_motive_settings").select(["motive", "automatic", "updated_by_id"]).orderBy("motive").execute()
const changes = () =>
  db().selectFrom("push_motive_setting_changes").select(["motive", "automatic", "changed_by_id"]).orderBy("id").execute()
const SAVED = { kind: "notice", message: "Réglage enregistré." }
const FAILED = { kind: "alert", message: "Ce réglage n'a pas été enregistré." }

check(
  "un admin coche « Devoir à rendre » : écrit avec son auteur et dans l'historique ; la réponse porte la ligne et l'historique",
  async () => {
    const admin = await signInAs("team", { team_role: "admin", first_name: "Awa", last_name: "Koné" })
    const { status, json } = await tick(admin, "assignment_due")
    expect(status).toBe(200)
    expect(await settings()).toEqual([{ motive: "assignment_due", automatic: true, updated_by_id: admin.user.id }])
    expect(await changes()).toEqual([{ motive: "assignment_due", automatic: true, changed_by_id: admin.user.id }])
    expect(json).toMatchObject({
      mode: { motive: "assignment_due", automatic: true, byName: "Awa K." },
      history: [{ kind: "setting_on", motive: "assignment_due", byName: "Awa K." }],
      flash: SAVED,
    })
  },
)

check("décocher écrit faux et une ligne d'historique ; seule une valeur vraie coche", async () => {
  const admin = await signInAs("team", { team_role: "admin" })
  await create("push_motive_settings", { motive: "quiz_prep", automatic: true, updated_by_id: admin.user.id })
  expect((await tick(admin, "quiz_prep", "0")).json).toMatchObject({ mode: { automatic: false }, flash: SAVED })
  expect(await changes()).toMatchObject([{ motive: "quiz_prep", automatic: false }])
  await tick(admin, "quiz_prep", ["1"])
  expect(await settings()).toMatchObject([{ motive: "quiz_prep", automatic: false }])
})

check("sans la case (rien d'envoyé), le motif se décoche ; un membre content reste refusé", async () => {
  const admin = await signInAs("team", { team_role: "admin" })
  await create("push_motive_settings", { motive: "quiz_prep", automatic: true, updated_by_id: admin.user.id })
  const path = "/api/teams/notifications/motives/quiz_prep"
  expect(await admin.patch(path, {})).toMatchObject({ status: 200, json: { mode: { automatic: false }, flash: SAVED } })
  expect(await settings()).toMatchObject([{ motive: "quiz_prep", automatic: false }])
  expect((await (await signInAs("team", { team_role: "content" })).patch(path, {})).status).toBe(403)
})

check("un membre content ou field est refusé, avec un message et la ligne inchangée ; rien n'est écrit", async () => {
  for (const team_role of ["content", "field"] as const) {
    const reply = await tick(await signInAs("team", { team_role }), "assignment_due")
    expect(reply, team_role).toMatchObject({ status: 403, json: { mode: { motive: "assignment_due", automatic: false }, flash: FAILED } })
    expect(reply.json.history).toBeUndefined()
  }
  expect([await settings(), await changes()]).toEqual([[], []])
})

check("une relance se coche comme les autres ; un motif forgé est refusé, sans ligne", async () => {
  const admin = await signInAs("team", { team_role: "admin" })
  expect((await tick(admin, "inactive")).status).toBe(200)
  const forged = await tick(admin, "nope")
  expect([forged.status, forged.json]).toEqual([422, { flash: FAILED }])
  expect(await settings()).toMatchObject([{ motive: "inactive", automatic: true }])
})

check("un autre rôle ou un visiteur ne change rien", async () => {
  await expectRights(
    "PATCH /api/teams/notifications/motives/assignment_due",
    { visitor: 401, student: 403, teacher: 403, school_admin: 403 },
    { body: { automatic: "1" } },
  )
  expect(await settings()).toEqual([])
})
