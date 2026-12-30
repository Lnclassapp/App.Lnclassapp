import { expect, test } from "vitest"
import { DismissPolicy } from "../../../src/communication/policies/dismiss-policy.ts"
import type { DismissalRepositoryPort } from "../../../src/communication/ports/dismissal-repository-port.ts"
import { DismissMessage } from "../../../src/communication/use-cases/dismiss-message.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeReadable, fiches, oneMessage, partial, utc } from "../fakes.ts"

const NOW = utc(2026, 10, 4, 10)

/** L'élève 1 masque l'annonce ; ce qui a été écrit et ce que la règle de lecture a reçu. */
const dismiss = async (options: { isReadable?: boolean; authorRole?: Actor["role"]; publicId?: string } = {}) => {
  const { isReadable = true, authorRole = "teacher", publicId = "msg" } = options
  const readable = new FakeReadable(isReadable)
  const dismissed: unknown[] = []
  const dismissals = partial<DismissalRepositoryPort>({
    dismiss: async ({ messageId, userId, at }) => {
      dismissed.push([messageId, userId, at])
      return true
    },
  })
  const messages = oneMessage(fiches(), authorRole)
  const useCase = new DismissMessage({ messages, readable, dismissals, policy: new DismissPolicy(), clock: fixedClock(NOW) })
  const code = codeOf(await useCase.call({ actor: actor("student"), publicId }))
  return { code, dismissed, asked: readable.asked }
}

test("AN-12 : l'élève masque une annonce qu'il lit maintenant : le rejet est écrit, à l'heure", async () => {
  expect(await dismiss()).toEqual({ code: "ok", dismissed: [[3, 1, NOW]], asked: [1, 4, "msg", NOW] })
})

test.each([
  ["AN-13 : une annonce officielle", { authorRole: "school_admin" as const }, "forbidden"],
  ["une annonce que l'élève ne lit pas", { isReadable: false }, "forbidden"],
  ["une annonce inconnue", { publicId: "inconnu" }, "not_found"],
])("%s est refusée, aucun rejet n'est écrit", async (_case, options, code) => {
  expect(await dismiss(options)).toMatchObject({ code, dismissed: [] })
})
