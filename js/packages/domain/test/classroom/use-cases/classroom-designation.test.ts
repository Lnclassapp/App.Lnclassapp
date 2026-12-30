import { beforeEach, expect, it } from "vitest"
import { type StudentRegistrationFields, StudentRegistrationInput } from "../../../src/classroom/dtos/student-registration-input.ts"
import type { Classroom, ClassroomFields } from "../../../src/classroom/entities/classroom.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import { ClassroomDesignation } from "../../../src/classroom/use-cases/classroom-designation.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { classroom, codeOf, referential, refused, school, schoolsOf, stub, taxonomyOf, unwrap } from "../fakes.ts"

const NOW = new Date("2026-10-08T12:00:00Z")
const TOKEN = "0a1b2c3d4e5f"
const CODE = "k7m4q2"
const open = (fields: ClassroomFields = {}) => classroom({ name: "3e 2", levelId: 4, linkToken: TOKEN, joinCode: CODE, ...fields })
const ARCHIVED = { classrooms: [open({ status: "archived" })] }
const choice = (fields: StudentRegistrationFields = {}) =>
  new StudentRegistrationInput({ schoolPublicId: "sch-3", levelSlug: "3eme", classroomPublicId: "cls-7", ...fields })

let locks: unknown[]
beforeEach(() => {
  locks = []
})

type Options = { classrooms?: readonly Classroom[]; status?: string; underLock?: (row: Classroom) => Classroom }
function designation({ classrooms = [open()], status = "active", underLock = (row) => row }: Options = {}): ClassroomDesignation {
  const repository = stub<ClassroomRepositoryPort>({
    async lockByPublicId({ publicId }) {
      locks.push(publicId)
      const row = classrooms.find((candidate) => candidate.publicId === publicId)
      return row ? underLock(row) : null
    },
    async lockByLinkToken({ token }) {
      locks.push(token)
      return classrooms.find((row) => row.linkToken === token) ?? null
    },
    async findByJoinCode({ code }) {
      locks.push(["find", code])
      return classrooms.find((row) => row.joinCode === code) ?? null
    },
  })
  const schools = schoolsOf(school({ id: 3, publicId: "sch-3", status }))
  return new ClassroomDesignation({ classrooms: repository, schools, taxonomy: taxonomyOf(referential().lookup), clock: fixedClock(NOW) })
}

it("IL-08 : un lien valide désigne sa classe, voie « link », sous le verrou", async () => {
  expect(await designation().linked(TOKEN)).toEqual({ classroom: open(), via: "link" })
  expect(locks).toEqual([TOKEN])
})

it("IL-09 : pas de jeton, jeton inconnu, classe archivée ou établissement qui n'est pas actif ne désignent rien", async () => {
  expect(await designation().linked(null)).toBeNull()
  expect(locks).toEqual([])
  expect(await designation().linked("ffffffffffff")).toBeNull()
  expect(await designation(ARCHIVED).linked(TOKEN)).toBeNull()
  expect(await designation({ status: "inactive" }).linked(TOKEN)).toBeNull()
})

it("ADR-0088 : seul le jeton d'une classe archivée d'un établissement actif est un lien archivé", async () => {
  expect(await designation(ARCHIVED).isArchivedLink(TOKEN)).toBe(true)
  for (const token of [TOKEN, null, "ffffffffffff"]) expect(await designation().isArchivedLink(token)).toBe(false)
  expect(await designation({ ...ARCHIVED, status: "inactive" }).isArchivedLink(TOKEN)).toBe(false)
})

it("IL-01 : la classe choisie dans la cascade, voie « standard », sous le verrou", async () => {
  expect(unwrap(await designation().chosen(choice()))).toEqual({ classroom: open(), via: "standard" })
  expect(locks).toEqual(["cls-7"])
})

it("aucune classe choisie est refusée sous le champ, sans verrou", async () => {
  expect(await designation().chosen(choice({ classroomPublicId: null }))).toEqual(refused("invalid", { classroom_public_id: ["blank"] }))
  expect(locks).toEqual([])
})

it.each([
  { cas: "inconnue", options: {}, dto: choice({ classroomPublicId: "cls-9" }) },
  { cas: "archivée", options: ARCHIVED, dto: choice() },
  { cas: "de l'an dernier", options: { classrooms: [open({ schoolYear: "2025-2026" })] }, dto: choice() },
  { cas: "d'un autre niveau", options: {}, dto: choice({ levelSlug: "tle" }) },
  { cas: "d'un autre établissement", options: {}, dto: choice({ schoolPublicId: "sch-4" }) },
  { cas: "d'un établissement qui n'est pas actif", options: { status: "draft" }, dto: choice() },
])("une classe hors de la cascade est refusée sous le champ : $cas", async ({ options, dto }) => {
  expect(await designation(options).chosen(dto)).toEqual(refused("invalid", { classroom_public_id: ["unavailable"] }))
})

it("CA-B2 : un code désigne sa classe, voie « code », trouvée puis relue sous le verrou", async () => {
  expect(await designation().coded(CODE)).toEqual({ classroom: open(), via: "code" })
  expect(locks).toEqual([["find", CODE], "cls-7"])
})

it("un code changé entre la lecture et le verrou ne désigne rien : l'ancien code n'entre plus après le changement", async () => {
  expect(await designation({ underLock: () => open({ joinCode: "p3r8wx" }) }).coded(CODE)).toBeNull()
  expect(locks).toEqual([["find", CODE], "cls-7"])
})

it("CA-B3 : pas de code, code inconnu, classe archivée et établissement qui n'est pas actif ne désignent rien, de même", async () => {
  expect(await designation().coded(null)).toBeNull()
  expect(locks).toEqual([])
  expect(await designation().coded("zzzzzz")).toBeNull()
  expect(await designation(ARCHIVED).coded(CODE)).toBeNull()
  expect(await designation({ status: "inactive" }).coded(CODE)).toBeNull()
})

it("un code envoyé désigne sa classe, la cascade est ignorée ; un code inconnu est refusé sous le code", async () => {
  const found = await designation().codedOrChosen(choice({ joinCode: "K7M 4Q2", classroomPublicId: "cls-9" }))
  expect(unwrap(found)).toEqual({ classroom: open(), via: "code" })
  const unknown = refused("invalid", { join_code: ["unknown"] })
  expect(await designation().codedOrChosen(choice({ joinCode: "zzz zzz" }))).toEqual(unknown)
  expect(await designation(ARCHIVED).codedOrChosen(choice({ joinCode: CODE }))).toEqual(unknown)
})

it("sans code, codedOrChosen est la cascade", async () => {
  expect(unwrap(await designation().codedOrChosen(choice())).via).toBe("standard")
})

it("designate : un lien l'emporte, puis le code, puis la cascade ; un lien mort ne retombe pas sur le code", async () => {
  expect(unwrap(await designation().designate(choice({ linkToken: TOKEN, joinCode: CODE }))).via).toBe("link")
  expect(unwrap(await designation().designate(choice({ joinCode: CODE }))).via).toBe("code")
  expect(unwrap(await designation().designate(choice())).via).toBe("standard")
  expect(codeOf(await designation().designate(choice({ linkToken: "ffffffffffff", joinCode: CODE })))).toBe("not_found")
})
