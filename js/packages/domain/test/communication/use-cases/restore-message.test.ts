import { expect, test } from "vitest"
import { DismissPolicy } from "../../../src/communication/policies/dismiss-policy.ts"
import type { DismissalRepositoryPort } from "../../../src/communication/ports/dismissal-repository-port.ts"
import { RestoreMessage } from "../../../src/communication/use-cases/restore-message.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeReadable, fiches, oneMessage, partial, utc } from "../fakes.ts"

const NOW = utc(2026, 10, 4, 10)
type Options = { by?: Actor; isReadable?: boolean; authorRole?: Actor["role"]; publicId?: string }

/** L'élève 1 réaffiche l'annonce ; ce qui a été effacé et ce que la règle de lecture a reçu. */
const restore = async ({ by = actor("student"), isReadable = true, authorRole = "teacher", publicId = "msg" }: Options = {}) => {
  const readable = new FakeReadable(isReadable)
  const restored: unknown[] = []
  const dismissals = partial<DismissalRepositoryPort>({
    restore: async ({ messageId, userId }) => {
      restored.push([messageId, userId])
      return true
    },
  })
  const messages = oneMessage(fiches(), authorRole)
  const useCase = new RestoreMessage({ messages, readable, dismissals, policy: new DismissPolicy(), clock: fixedClock(NOW) })
  const code = codeOf(await useCase.call({ actor: by, publicId }))
  return { code, restored, asked: readable.asked }
}

test("AN-12 : « Annuler » efface le rejet de l'élève lui-même, pour une annonce qu'il lit", async () => {
  expect(await restore()).toEqual({ code: "ok", restored: [[3, 1]], asked: [1, 4, "msg", NOW] })
})

test.each<[string, Options, string]>([
  ["une annonce que l'élève ne lit pas", { isReadable: false }, "forbidden"],
  ["demandée par une direction", { by: actor("school_admin", 2, { schoolId: 7 }) }, "forbidden"],
  ["AN-13 : une annonce officielle, par une requête forgée", { authorRole: "school_admin" }, "forbidden"],
  ["une annonce inconnue", { publicId: "inconnu" }, "not_found"],
])("%s : refusé, rien n'est effacé", async (_case, options, code) => {
  expect(await restore(options)).toMatchObject({ code, restored: [] })
})
