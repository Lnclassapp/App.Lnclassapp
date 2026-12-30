import { create, inRollback } from "@lnclass/db/testing"
import { PushApproval } from "@lnclass/domain/communication/entities/push-approval"
import { expect, test } from "vitest"
import { PushApprovalRepository } from "#server/infrastructure/communication/repositories/push-approval-repository.ts"
import { PushDataEraser } from "#server/infrastructure/communication/repositories/push-data-eraser.ts"
import { DAY, pick, rows, shift, testDatabase } from "./support.ts"

testDatabase()
const approvals = new PushApprovalRepository()
const AT = new Date("2026-11-25T10:12:00Z")

const approve = async (days = 0, motive = "inactive") => {
  const row = await create("push_approvals", {
    on_date: shift(AT, days * DAY)
      .toISOString()
      .slice(0, 10),
    motive,
    approved_at: shift(AT, days * DAY),
    recipients_count: 2,
  })
  for (const object_key of ["inactive:a", "inactive:b"]) await create("push_approval_recipients", { push_approval_id: row.id, object_key })
  return row
}

test(
  "history rend les validations depuis une date, la plus récente d'abord, en entités",
  inRollback(async () => {
    await approve(-20, "result")
    const [older, latest] = [await approve(-3), await approve()]
    const history = await approvals.history({ since: shift(AT, -14 * DAY) })
    expect(pick(history, "id")).toEqual([latest.id, older.id])
    expect(history[0]).toEqual(
      new PushApproval({
        id: latest.id,
        onDate: "2026-11-25",
        motive: "inactive",
        approvedById: latest.approved_by_id,
        approvedAt: AT,
        recipientsCount: 2,
      }),
    )
  }),
)

test(
  "purgeBefore supprime les validations de plus de 90 jours avec leurs destinataires",
  inRollback(async () => {
    await approve(-100)
    const kept = await approve()
    expect(await approvals.purgeBefore({ before: shift(AT, -90 * DAY) })).toBe(1)
    expect(pick(await rows("push_approvals"), "id")).toEqual([kept.id])
    expect(pick(await rows("push_approval_recipients"), "push_approval_id")).toEqual([kept.id, kept.id])
  }),
)

test(
  "la base refuse un motif inconnu",
  inRollback(() => expect(approve(0, "promo")).rejects.toThrow(/check constraint/)),
)

test(
  "anonymiser un élève efface ses lignes des quatre tables, et les siennes seules ; la validation reste",
  inRollback(async () => {
    const [student, other] = [await create("users"), await create("users")]
    const approval = await create("push_approvals")
    for (const { id } of [student, other]) {
      await create("push_subscriptions", { user_id: id })
      await create("push_preferences", { user_id: id })
      await create("push_deliveries", { user_id: id, motive: "inactive", status: "delivered" })
      await create("push_approval_recipients", { user_id: id, push_approval_id: approval.id })
    }
    expect(await new PushDataEraser().eraseFor({ userId: student.id })).toBe(true)
    for (const table of ["push_subscriptions", "push_preferences", "push_deliveries", "push_approval_recipients"] as const)
      expect(pick(await rows(table), "user_id"), table).toEqual([other.id])
    expect(pick(await rows("push_approvals"), "id")).toEqual([approval.id])
  }),
)
