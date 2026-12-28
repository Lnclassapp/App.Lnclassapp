import { beforeEach, expect, it } from "vitest"
import { PrivateStudyRoomPolicy } from "../../../src/classroom/policies/private-study-room-policy.ts"
import type { PrivateStudyRoomRepositoryPort } from "../../../src/classroom/ports/private-study-room-repository-port.ts"
import { IssuePrivateStudyRoomInvitation } from "../../../src/classroom/use-cases/issue-private-study-room-invitation.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { success } from "../../../src/shared/result.ts"
import { actor, codeOf, unwrap } from "../fakes.ts"

const NOW = new Date("2026-12-08T10:00:00Z")
const STUDENT = actor({ userId: 5, role: "student" })

let issued: Parameters<PrivateStudyRoomRepositoryPort["issue"]>[0][]
beforeEach(() => {
  issued = []
})
const issue = (role: string | null, guestName: string | null) =>
  new IssuePrivateStudyRoomInvitation({
    rooms: {
      async issue(input) {
        issued.push(input)
        const { role: given, expiresAt, roomId } = input
        return success({ invitation: { publicId: "inv1", role: given, expiresAt, roomPublicId: roomId }, code: "code" })
      },
    },
    clock: fixedClock(NOW),
    policy: PrivateStudyRoomPolicy.manage,
  }).call({ actor: STUDENT, roomId: "r1", role, guestName })

it("une invitation élève ignore le nom d'invité et expire dans 7 jours ; le dépôt reçoit la règle à juger", async () => {
  unwrap(await issue("student", "Ignoré"))
  expect(issued).toEqual([
    {
      actor: STUDENT,
      roomId: "r1",
      role: "student",
      guestName: null,
      expiresAt: new Date("2026-12-15T10:00:00Z"),
      policy: PrivateStudyRoomPolicy.manage,
    },
  ])
})

it("une invitation enseignant garde son nom d'invité", async () => {
  await issue("teacher", "Mme Durand")
  expect(issued.map(({ guestName }) => guestName)).toEqual(["Mme Durand"])
})

it.each([
  { cas: "rôle inconnu", role: "admin", guestName: "x" },
  { cas: "aucun rôle", role: null, guestName: "x" },
  { cas: "enseignant sans nom", role: "teacher", guestName: "" },
  { cas: "nom absent", role: "teacher", guestName: null },
  { cas: "nom trop long", role: "teacher", guestName: "x".repeat(81) },
])("refuse sans rien écrire : $cas", async ({ role, guestName }) => {
  expect(codeOf(await issue(role, guestName))).toBe("invalid")
  expect(issued).toEqual([])
})
