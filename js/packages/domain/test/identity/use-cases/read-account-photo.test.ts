import { expect, test } from "vitest"
import { Membership } from "../../../src/classroom/entities/membership.ts"
import type { MembershipRepositoryPort } from "../../../src/classroom/ports/membership-repository-port.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { ReadUserPolicy } from "../../../src/identity/policies/read-user-policy.ts"
import { ReadAccountPhoto } from "../../../src/identity/use-cases/read-account-photo.ts"
import { actor, codeOf, fake, fakePhotos, fakeTeachings, fakeUsers, granted, PHOTO, user } from "../fakes.ts"

const STUDENT = user("student", 20, { publicId: "stu20", firstName: "Awa", lastName: "Koné" })
const TEACHER = user("teacher", 5, { publicId: "tea5", firstName: "Yao", lastName: "Brou" })

const membership = (classroomId = 3, classroomStatus = "active") =>
  new Membership({ classroomId, studentId: 20, primary: true, joinedAt: new Date("2026-09-01"), leftAt: null, classroomStatus })
/** Un enseignant est dans son établissement courant : le 1 par défaut. */
const teacher = (userId: number, schoolId = 1) => actor("teacher", userId, { schoolId })

type Options = { target?: string; joined?: Membership | null; hasPhotos?: boolean }
const read = (by: Actor | null, { target = "stu20", joined = membership(), hasPhotos = true }: Options = {}) =>
  new ReadAccountPhoto({
    users: fakeUsers([STUDENT, TEACHER]),
    memberships: fake<MembershipRepositoryPort>({ primaryFor: async ({ studentId }) => (studentId === 20 ? joined : null) }),
    // La classe 3 est dans l'établissement 1, la classe 9 dans l'établissement 2.
    teachings: fakeTeachings({ 5: [3, 9], 6: [9] }, { 3: 1, 9: 2 }),
    photos: fakePhotos(new Map(hasPhotos ? [20, 5].map((id) => [id, PHOTO]) : [])),
    policy: new ReadUserPolicy(),
  }).call({ actor: by, targetPublicId: target })

test.each([
  ["l'élève", actor("student", 20)],
  ["l'équipe", actor("team", 7)],
  ["l'enseignant de sa classe", teacher(5)],
])("%s lit la photo", async (_who, by) => {
  expect(granted(await read(by))).toEqual(PHOTO)
})

test("l'enseignant la lit encore quand la classe est archivée : la liste de classe montre toujours l'élève", async () => {
  expect(codeOf(await read(teacher(5), { joined: membership(3, "archived") }))).toBe("ok")
})

test.each<[string, Actor | null, Options]>([
  ["un autre élève", actor("student", 21), {}],
  ["l'enseignant d'une autre classe", teacher(6), {}],
  ["un enseignant pour un élève sans classe", teacher(5), { joined: null }],
  ["un enseignant pour un collègue", teacher(6), { target: "tea5" }],
  ["un visiteur", null, {}],
])("%s est refusé", async (_who, by, options) => {
  expect(codeOf(await read(by, options))).toBe("forbidden")
})

// Revue de la PR #250, constat 3 (ADR-0094 §10).
test("un enseignant de deux établissements ne lit pas, dans A, la photo d'un élève de sa classe de B ; dans B, il la lit", async () => {
  expect(codeOf(await read(teacher(5), { joined: membership(9) }))).toBe("forbidden")
  expect(codeOf(await read(teacher(5, 2), { joined: membership(9) }))).toBe("ok")
})

test("un compte inconnu, ou sans photo, est introuvable", async () => {
  expect(codeOf(await read(actor("team", 7), { target: "nobody" }))).toBe("not_found")
  expect(codeOf(await read(actor("student", 20), { hasPhotos: false }))).toBe("not_found")
})
