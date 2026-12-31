import { db, sql } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { PushMotive } from "@lnclass/domain/communication/entities/push-motive"
import { PushMotiveSetting } from "@lnclass/domain/communication/entities/push-motive-setting"
import { expect, test } from "vitest"
import { PushMotiveSettingRepository } from "#server/infrastructure/communication/repositories/push-motive-setting-repository.ts"
import { DAY, HOUR, pick, rows, shift, teamMember, testDatabase } from "./support.ts"

testDatabase()
const settings = new PushMotiveSettingRepository()
const AT = new Date("2026-11-25T09:00:00Z")

async function setup() {
  const by = (await teamMember()).id
  const update = ({ motive = "assignment_due", automatic = true, at = AT } = {}) => settings.update({ motive, automatic, by, at })
  return { by, update }
}

test(
  "sans ligne, aucun motif n'est automatique ; cocher ouvre le motif, décocher le referme",
  inRollback(async () => {
    expect([await settings.automaticMotives(), await settings.all()]).toEqual([new Set(), []])
    const { by, update } = await setup()
    await update()
    expect(await settings.all()).toEqual([
      new PushMotiveSetting({ motive: "assignment_due", automatic: true, updatedById: by, updatedAt: AT }),
    ])
    await update({ motive: "quiz_prep" })
    expect(await settings.automaticMotives()).toEqual(new Set(["assignment_due", "quiz_prep"]))
    await update({ automatic: false, at: shift(AT, HOUR) })
    expect(await settings.automaticMotives()).toEqual(new Set(["quiz_prep"]))
    expect(await rows("push_motive_settings")).toHaveLength(2)
  }),
)

test(
  "chaque écriture ajoute une ligne d'historique",
  inRollback(async () => {
    const { by, update } = await setup()
    await update()
    await update({ automatic: false, at: shift(AT, HOUR) })
    expect(await rows("push_motive_setting_changes")).toMatchObject([
      { motive: "assignment_due", automatic: true, changed_by_id: by, changed_at: AT },
      { motive: "assignment_due", automatic: false, changed_by_id: by, changed_at: shift(AT, HOUR) },
    ])
  }),
)

test(
  "tout ou rien : si l'historique échoue, le réglage n'a pas changé",
  inRollback(async () => {
    const { update } = await setup()
    await update({ automatic: false })
    await sql`ALTER TABLE push_motive_setting_changes ADD CONSTRAINT panne CHECK (NOT automatic)`.execute(db())
    await expect(update({ at: shift(AT, HOUR) })).rejects.toThrow(/panne/)
    expect(pick(await settings.all(), "automatic")).toEqual([false])
    expect(await rows("push_motive_setting_changes")).toHaveLength(1)
  }),
)

test(
  "la base accepte tous les motifs, rendus par ordre alphabétique, et refuse un motif inconnu",
  inRollback(async () => {
    const { update } = await setup()
    await expect(update({ motive: "promo" })).rejects.toThrow(/check constraint/)
    expect([await rows("push_motive_settings"), await rows("push_motive_setting_changes")]).toEqual([[], []])
    for (const motive of PushMotive.ALL) await update({ motive })
    expect(pick(await settings.all(), "motive")).toEqual([...PushMotive.ALL].sort())
  }),
)

test(
  "l'historique de plus de 90 jours est purgé, pas le réglage",
  inRollback(async () => {
    const { update } = await setup()
    await update({ at: shift(AT, -91 * DAY) })
    await update({ motive: "quiz_prep" })
    expect(await settings.purgeChangesBefore({ before: shift(AT, -90 * DAY) })).toBe(1)
    expect(pick(await rows("push_motive_setting_changes"), "motive")).toEqual(["quiz_prep"])
    expect(await settings.all()).toHaveLength(2)
  }),
)
