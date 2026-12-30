import { expect, test } from "vitest"
import { StudyRoomResultsPolicy } from "../../../src/classroom/policies/study-room-results-policy.ts"

const student = { userId: 4, invitationId: null, student: true, grader: false }
const grader = { userId: null, invitationId: 9, student: false, grader: true }
const session = { automatic: false, participation: "enrolled" as const, organizerId: 1, organizerInvitationId: null }
const reading = { copies: true, ranking: true, grading: false, publishing: false }

test.each([
  ["un correcteur note et publie", grader, session, { ...reading, grading: true, publishing: true }],
  ["un correcteur ne publie pas un sujet automatique", grader, { ...session, automatic: true }, { ...reading, grading: true }],
  ["un participant lit les copies", student, session, reading],
  ["un absent lit le classement, pas les copies", student, { ...session, participation: "none" as const }, { ...reading, copies: false }],
  ["un participant retiré ne lit rien", student, { ...session, participation: "removed" as const }, null],
  ["un inconnu ne lit rien", { ...student, student: false }, session, null],
  ["l'organisateur publie", { ...student, userId: 1 }, session, { ...reading, publishing: true }],
  ["l'organisateur ne publie pas un sujet automatique", { ...student, userId: 1 }, { ...session, automatic: true }, reading],
  [
    "l'organisateur invité publie",
    { ...student, invitationId: 9 },
    { ...session, organizerInvitationId: 9 },
    { ...reading, publishing: true },
  ],
  ["sans organisateur connu, personne ne publie", { ...student, userId: null }, { ...session, organizerId: null }, reading],
])("%s", (_title, viewer, state, expected) => {
  expect(StudyRoomResultsPolicy.read(viewer, state)).toEqual(expected)
})
