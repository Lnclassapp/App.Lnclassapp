import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { PushMotive } from "@lnclass/domain/communication/entities/push-motive"
import { expect, test } from "vitest"
import { config } from "#server/config.ts"
import { IllustrationLibraryQuery } from "#server/infrastructure/communication/queries/illustration-library-query.ts"
import { PushInvitationQuery } from "#server/infrastructure/communication/queries/push-invitation-query.ts"
import { PushSettingsQuery } from "#server/infrastructure/communication/queries/push-settings-query.ts"
import { PushUsageQuery } from "#server/infrastructure/communication/queries/push-usage-query.ts"
import { ago, NOW, preference, subscribe, subscriber } from "./push-candidates/support.ts"
import { at, DAY, database, HOUR, illustration, MINUTE, queriesOf, student, teacher, teamMember } from "./support.ts"

database()
const invitation = new PushInvitationQuery()
const show = (studentId: number, scorePercent = 60, shell = false) => invitation.show({ studentId, scorePercent, shell, now: NOW })

test(
  "invitation : après une première réussite (10/20), jamais dans la coque Android ni pour un abonné",
  inRollback(async () => {
    const [awa, ali] = [await student(), await subscriber()]
    expect(await show(awa.id)).toBe(true)
    expect(await show(awa.id, 50)).toBe(true)
    expect(await show(awa.id, 40)).toBe(false)
    expect(await show(awa.id, 60, true)).toBe(false)
    expect(await show(ali.id)).toBe(false)
  }),
)

test(
  "invitation : coupée ou reportée, elle se cache ; le report passé ou une préférence vide la laisse",
  inRollback(async () => {
    const cases = [
      [{ turned_off_at: ago(DAY) }, false],
      [{ invitation_postponed_until: ago(-4 * DAY) }, false],
      [{ invitation_postponed_until: ago(MINUTE) }, true],
      [{}, true],
    ] as const
    for (const [columns, shown] of cases) {
      const { id } = await student()
      await preference(id, columns)
      expect(await show(id), JSON.stringify(columns)).toBe(shown)
    }
  }),
)

test(
  "ligne du profil : cachée tant que rien n'a été accepté, activée, puis coupée ; cachée dans la coque",
  inRollback(async () => {
    const { id: studentId } = await student()
    expect(await invitation.profileState({ userId: studentId })).toBe("hidden")
    await subscribe(studentId)
    expect(await invitation.profileState({ userId: studentId })).toBe("on")
    expect(await invitation.profileState({ userId: studentId, shell: true })).toBe("hidden")
    await preference(studentId, { turned_off_at: NOW })
    expect(await invitation.profileState({ userId: studentId })).toBe("off")

    const postponed = await student()
    await preference(postponed.id, { invitation_postponed_until: ago(-DAY) })
    expect(await invitation.profileState({ userId: postponed.id })).toBe("hidden")
  }),
)

test(
  "usage : élèves abonnés comptés une fois, coupures, envois de la semaine par motif ; trois requêtes",
  inRollback(async () => {
    const usage = () => new PushUsageQuery().call({ now: NOW })
    const empty = await queriesOf(usage)
    expect(empty.result).toEqual({ students: 0, subscriptions: 0, turnedOff: 0, sent: 0, failed: 0, byMotive: {} })
    expect(empty.statements).toHaveLength(3)

    const [awa, ali] = [await subscriber(), await subscriber()]
    await subscribe(awa.id)
    await preference(awa.id, { turned_off_at: ago(DAY) })
    // Un enseignant abonné, qui a coupé : il ne gonfle pas le compte des élèves.
    const yao = await teacher()
    await subscribe(yao.id)
    await preference(yao.id, { turned_off_at: ago(DAY) })
    await preference(ali.id)
    const deliveries: [motive: string, status: string, sentAt?: Date][] = [
      ["inactive", "delivered"],
      ["inactive", "delivered"],
      ["result", "delivered"],
      ["result", "failed"],
      ["announcement", "gone"],
      ["quiz_prep", "retry"],
      ["unfinished", "disabled"],
      ["assignment_due", "delivered", ago(8 * DAY)],
      // Trois exercices annoncés ensemble : une notification.
      ["assignment_new", "delivered"],
      ["assignment_new", "delivered"],
      ["assignment_new", "delivered"],
      ["assignment_new", "delivered", ago(2 * DAY)],
    ]
    for (const [index, [motive, status, sent_at = ago(DAY)]] of deliveries.entries())
      await create("push_deliveries", { user_id: awa.id, motive, status, sent_at, object_key: `cle:${index}` })

    const { result, statements } = await queriesOf(usage)
    const byMotive = { inactive: 2, result: 1, assignment_new: 2 }
    expect(result).toEqual({ students: 2, subscriptions: 3, turnedOff: 1, sent: 5, failed: 2, byMotive })
    expect(statements).toHaveLength(3)
  }),
)

test(
  "réglages : un par motif dans l'ordre de priorité, avec un exemple ; l'interrupteur et les clés",
  inRollback(async () => {
    const fatou = await teamMember({ first_name: "Fatou", last_name: "Élise" })
    const settings = { motive: "assignment_due", automatic: true, updated_by_id: fatou.id, updated_at: ago(DAY) }
    await db().deleteFrom("push_motive_settings").execute()
    await create("push_motive_settings", settings)
    const push = { ...config().push, publicKey: "cle", privateKey: "cle", subject: "mailto:essai@example.org", deliveryEnabled: true }

    const page = await new PushSettingsQuery({ push }).call({ now: NOW })
    expect(page.modes.map((mode) => mode.motive)).toEqual(PushMotive.PRIORITY)
    const modes = Object.fromEntries(page.modes.map((mode) => [mode.motive, mode]))
    expect(modes.assignment_due).toMatchObject({ automatic: true, byName: "Fatou É.", at: ago(DAY) })
    expect(modes.inactive).toMatchObject({ automatic: false, byName: null, at: null })
    expect(modes.quiz_prep?.example).toBe("Prépare ton interro de Maths de demain : 2 exercices.")
    expect(modes.assignment_new?.example).toBe("Ton prof de Maths t'a donné 3 exercices.")
    expect([page.switchOn, page.configured]).toEqual([true, true])

    const off = await new PushSettingsQuery({ push: { ...push, privateKey: " ", deliveryEnabled: false } }).call({ now: NOW })
    expect([off.switchOn, off.configured]).toEqual([false, false])
  }),
)

test(
  "réglages : l'historique des 14 jours, validations et changements mêlés, le plus récent d'abord",
  inRollback(async () => {
    const fatou = await teamMember({ first_name: "Fatou", last_name: "Bah" })
    const change = (automatic: boolean, changed_at: Date) =>
      create("push_motive_setting_changes", { motive: "result", automatic, changed_by_id: fatou.id, changed_at })
    await change(true, ago(3 * DAY))
    await change(false, ago(DAY))
    await change(true, ago(14 * DAY + MINUTE))
    const approval = { motive: "inactive", approved_by_id: fatou.id, recipients_count: 12 }
    await create("push_approvals", { ...approval, approved_at: ago(2 * DAY) })
    await create("push_approvals", { ...approval, approved_at: ago(15 * DAY) })

    const by = { byName: "Fatou B." }
    expect((await new PushSettingsQuery().call({ now: NOW })).history).toEqual([
      { ...by, kind: "setting_off", at: ago(DAY), motive: "result", count: null },
      { ...by, kind: "approval", at: ago(2 * DAY), motive: "inactive", count: 12 },
      { ...by, kind: "setting_on", at: ago(3 * DAY), motive: "result", count: null },
    ])
  }),
)

test(
  "bibliothèque d'illustrations : retirées comprises, par date d'ajout ; le compte ajoute les 8 de base aux proposées",
  inRollback(async () => {
    const fatou = await teamMember()
    const bus = await illustration("Bus", fatou, { created_at: at(10, 5) })
    const old = await illustration("Ancien", fatou, { created_at: at(10, 1), retired_at: ago(HOUR) })
    const query = new IllustrationLibraryQuery()

    const rows = await query.call()
    expect(rows.map(({ illustration: { publicId, isRetired }, addedAt }) => [publicId, isRetired, addedAt])).toEqual([
      [old.public_id, true, at(10, 1)],
      [bus.public_id, false, at(10, 5)],
    ])
    expect(rows[1]?.illustration.shapes).toEqual(bus.shapes)
    expect(await query.count()).toBe(9)
  }),
)
