import { beforeEach, expect, it } from "vitest"
import { InviteClassmatesPolicy } from "../../../src/classroom/policies/invite-classmates-policy.ts"
import type { InviteCodeRepositoryPort } from "../../../src/classroom/ports/invite-code-repository-port.ts"
import { InviteClassmates } from "../../../src/classroom/use-cases/invite-classmates.ts"
import { failure, type Result, success } from "../../../src/shared/result.ts"
import { actor, refused, stub, unwrap } from "../fakes.ts"

const STUDENT = actor({ userId: 7, role: "student" })
const TARGET = { name: "3e B", schoolName: "Collège Moderne", linkToken: "abc123def456" }

let asked: number[]
beforeEach(() => {
  asked = []
})
const invite = (by = STUDENT, classroom: typeof TARGET | null = TARGET, code: Result<string> = success("k7m4q2zp")) =>
  new InviteClassmates({
    inviteCodes: stub<InviteCodeRepositoryPort>({
      async codeFor({ studentId }) {
        asked.push(studentId)
        return code
      },
    }),
    policy: new InviteClassmatesPolicy(),
  }).call({ actor: by, classroom })

it("une classe active donne l'invitation avec le code de l'élève", async () => {
  expect(unwrap(await invite())).toEqual({
    classroomName: "3e B",
    schoolName: "Collège Moderne",
    linkToken: "abc123def456",
    code: "k7m4q2zp",
  })
  expect(asked).toEqual([7])
})

it("sans classe active : aucun code n'est créé", async () => {
  expect(await invite(STUDENT, null)).toEqual(refused("not_found"))
  expect(asked).toEqual([])
})

it.each(["teacher", "school_admin", "team"] as const)("un autre rôle est refusé avant toute écriture (%s)", async (role) => {
  expect(await invite(actor({ userId: 1, role }))).toMatchObject({ ok: false, code: "forbidden" })
  expect(asked).toEqual([])
})

it("un code impossible à tirer fait échouer l'invitation", async () => {
  expect(await invite(STUDENT, TARGET, failure("unavailable"))).toEqual(refused("unavailable"))
})
