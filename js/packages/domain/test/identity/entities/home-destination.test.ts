import { expect, test } from "vitest"
import { Membership } from "../../../src/classroom/entities/membership.ts"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { HomeDestination } from "../../../src/identity/entities/home-destination.ts"

const NOW = new Date("2026-09-25T00:00:00Z")

const membership = ({ leftAt = null, classroomStatus = "active" }: { leftAt?: Date | null; classroomStatus?: string } = {}) =>
  new Membership({ classroomId: 3, studentId: 1, primary: true, joinedAt: NOW, leftAt, classroomStatus })
const destination = (role: string, { actorSchoolId = null as number | null, schoolId = null as number | null, onboarded = false } = {}) =>
  HomeDestination.for({ actor: new Actor({ userId: 1, role, schoolId: actorSchoolId }), primarySchoolId: schoolId, onboarded })

test("un élève avec une classe principale active va à son accueil", () => {
  expect(destination("student")).toBe("student_home")
  expect(HomeDestination.isEnrolled(membership())).toBe(true)
})

// ADR-0085 §4.3 : l'élève sans classe active arrive sur son accueil, qui propose « Choisis ta classe ».
test.each([
  ["sans classe", null],
  ["sorti", membership({ leftAt: NOW })],
  ["dont la classe est archivée", membership({ classroomStatus: "archived" })],
])("IL-14 : un élève %s n'est inscrit nulle part", (_, current) => {
  expect(HomeDestination.isEnrolled(current)).toBe(false)
})

test("un enseignant sans école attend, sinon onboarding puis accueil", () => {
  expect(destination("teacher", { onboarded: true })).toBe("pending_account")
  expect(destination("teacher", { schoolId: 4 })).toBe("teacher_classrooms")
  expect(destination("teacher", { schoolId: 4, onboarded: true })).toBe("teacher_home")
})

test("l'équipe va à son accueil", () => {
  expect(destination("team")).toBe("team_home")
})

// DS-05 (ADR-0065, UDR-0052) : sans établissement, ReadOwnSchoolPolicy lui refuserait la page ; elle attend, sans boucle.
test("une direction rattachée arrive sur « Travail des élèves », une direction sans établissement attend", () => {
  expect(destination("school_admin", { actorSchoolId: 4 })).toBe("school_admin_classrooms")
  expect(destination("school_admin")).toBe("pending_account")
  expect(HomeDestination.ALL).toContain("school_admin_classrooms")
})
