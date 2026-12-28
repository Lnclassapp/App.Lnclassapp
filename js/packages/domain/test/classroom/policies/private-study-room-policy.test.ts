import { expect, test } from "vitest"
import { PrivateStudyRoomPolicy } from "../../../src/classroom/policies/private-study-room-policy.ts"
import { actor } from "./support.ts"

const member = (admin: boolean, revokedAt: Date | null = null) => ({ admin, revokedAt })
const other = actor("student", { userId: 2 })

test.each([
  ["un visiteur", null, null, false, false],
  ["un non-élève, même propriétaire", actor("teacher"), null, false, false],
  ["le propriétaire, sans adhésion", actor("student"), null, true, true],
  ["un membre actif", other, member(false), true, false],
  ["un membre admin", other, member(true), true, true],
  ["un membre révoqué", other, member(false, new Date()), false, false],
  ["un admin révoqué", other, member(true, new Date()), false, false],
  ["un inconnu", other, null, false, false],
])("%s", (_who, someone, membership, read, manage) => {
  const input = { actor: someone, ownerId: 1, membership }
  expect([PrivateStudyRoomPolicy.read(input), PrivateStudyRoomPolicy.manage(input)]).toEqual([read, manage])
})
