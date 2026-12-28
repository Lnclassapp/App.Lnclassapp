import { beforeEach, expect, test } from "vitest"
import { ManagePushSettingsPolicy } from "../../../src/communication/policies/manage-push-settings-policy.ts"
import type { PushMotiveSettingRepositoryPort } from "../../../src/communication/ports/push-motive-setting-repository-port.ts"
import { UpdatePushMotiveSetting } from "../../../src/communication/use-cases/update-push-motive-setting.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, OUTSIDERS, partial, unwrap, utc } from "../fakes.ts"

const NOW = utc(2026, 11, 25, 10)
const ADMIN = actor("team", 9, { teamRole: "admin" })
let updates: unknown[]
beforeEach(() => {
  updates = []
})

const settings = partial<PushMotiveSettingRepositoryPort>({
  update: async (input) => {
    updates.push(input)
  },
})
const update = (motive: string, automatic = true, by: typeof ADMIN | null = ADMIN) =>
  new UpdatePushMotiveSetting({ settings, policy: new ManagePushSettingsPolicy(), clock: fixedClock(NOW) }).call({
    actor: by,
    motive,
    automatic,
  })

test("un admin rend « devoir à rendre » automatique : écrit avec son auteur et l'heure", async () => {
  expect(unwrap(await update("assignment_due")).motive).toBe("assignment_due")
  expect(updates).toEqual([{ motive: "assignment_due", automatic: true, by: 9, at: NOW }])
})

test("un admin décoche un motif", async () => {
  expect(codeOf(await update("quiz_prep", false))).toBe("ok")
  expect(updates).toEqual([{ motive: "quiz_prep", automatic: false, by: 9, at: NOW }])
})

test("les membres « content » et « field » de l'équipe sont refusés, rien n'est écrit", async () => {
  for (const teamRole of ["content", "field"])
    expect(codeOf(await update("assignment_due", true, actor("team", 10, { teamRole }))), teamRole).toBe("forbidden")
  expect(updates).toEqual([])
})

test("un enseignant, une direction, un élève et un visiteur sont refusés", async () => {
  for (const by of OUTSIDERS) expect(codeOf(await update("assignment_due", true, by)), by?.role).toBe("forbidden")
  expect(updates).toEqual([])
})

test("chaque motif peut être coché ; un motif inconnu jamais, même forgé", async () => {
  for (const motive of ["inactive", "unfinished", "result", "announcement"]) expect(codeOf(await update(motive)), motive).toBe("ok")
  expect(codeOf(await update("unknown"))).toBe("invalid")
  expect(updates).toHaveLength(4)
})
