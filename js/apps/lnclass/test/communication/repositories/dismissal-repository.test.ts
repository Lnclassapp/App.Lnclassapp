import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { DismissalRepository } from "#server/infrastructure/communication/repositories/dismissal-repository.ts"
import { HOUR, pick, rows, shift, testDatabase } from "./support.ts"

testDatabase()
const dismissals = new DismissalRepository()
const AT = new Date("2026-10-04T10:00:00Z")

test(
  "masquer écrit une ligne à l'heure donnée ; une seconde fois garde la première, sans erreur",
  inRollback(async () => {
    const message = await create("messages")
    const user = await create("users")
    const ids = { messageId: message.id, userId: user.id }
    expect(await dismissals.dismiss({ ...ids, at: AT })).toBe(true)
    expect(await dismissals.dismiss({ ...ids, at: shift(AT, HOUR) })).toBe(true)
    expect(await rows("message_dismissals")).toMatchObject([{ message_id: message.id, user_id: user.id, dismissed_at: AT }])
  }),
)

test(
  "réafficher retire le rejet de ce compte seul, et dit s'il y en avait un",
  inRollback(async () => {
    const message = await create("messages")
    const [awa, other] = [await create("users"), await create("users")]
    for (const { id } of [awa, other]) await create("message_dismissals", { message_id: message.id, user_id: id })
    expect(await dismissals.restore({ messageId: message.id, userId: awa.id })).toBe(true)
    expect(await dismissals.restore({ messageId: message.id, userId: awa.id })).toBe(false)
    expect(pick(await rows("message_dismissals"), "user_id")).toEqual([other.id])
  }),
)
