import { expect, test } from "vitest"
import { SchoolStaffRegistrationInput } from "../../../src/identity/dtos/school-staff-registration-input.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { RegisterSchoolStaffPolicy } from "../../../src/identity/policies/register-school-staff-policy.ts"
import type { RegistrationRepositoryPort } from "../../../src/identity/ports/registration-repository-port.ts"
import { RegisterSchoolStaff } from "../../../src/identity/use-cases/register-school-staff.ts"
import { School } from "../../../src/school/entities/school.ts"
import { Staff } from "../../../src/school/entities/staff.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import type { StaffAttachment, StaffRepositoryPort } from "../../../src/school/ports/staff-repository-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, codeOf, digest, fake, fakeAudit, fakeSessions, granted, Journal, refusal, saved } from "../fakes.ts"

const NOW = new Date("2026-10-04T09:00:00Z")
const KEY = "k".repeat(32)
const SCHOOLS = [
  new School({ id: 31, publicId: "sch-a", drenaId: 1, name: "Lycée Classique d'Abidjan", status: "active", schoolCode: "k7m4qz" }),
  new School({ id: 32, publicId: "sch-closed", drenaId: 1, name: "Lycée fermé", status: "inactive", schoolCode: "abc234" }),
  new School({ id: 33, publicId: "sch-c", drenaId: 2, name: "Lycée en brouillon", status: "draft", schoolCode: "xyz789" }),
]
const FORM = {
  lastName: "Kouassi",
  firstName: "Aya",
  gender: "female",
  contact: "07 01 02 03 04",
  pin: "4821",
  pinConfirmation: "4821",
  schoolCode: "K7M-4QZ",
  position: "secretary",
}

type Options = {
  by?: Actor | null
  /** Le numéro a déjà un compte. */
  taken?: boolean
  /** Directions actives déjà arrivées par le code ; head : un chef est actif. Le vrai dépôt les compte sous un verrou. */
  places?: number
  head?: boolean
  /** Un code que le port ne promet pas, pour vérifier que le cas d'usage ne le prend pas pour un succès. */
  outcome?: string
}
async function register(fields: ConstructorParameters<typeof SchoolStaffRegistrationInput>[0] = {}, options: Options = {}) {
  const { by = null, taken = false, places = 0, head = false, outcome } = options
  const journal = new Journal()
  const registrations = fake<RegistrationRepositoryPort>({
    createSchoolAdmin: async ({ user }) => {
      if (taken) return failure("conflict", { contact: ["taken"] })
      journal.write("user", user.contact, user.role)
      return success(saved(user, 41))
    },
  })
  const schools = fake<SchoolRepositoryPort>({
    findBySchoolCode: async ({ schoolCode }) => SCHOOLS.find((school) => school.schoolCode === schoolCode) ?? null,
  })
  const staffs = fake<StaffRepositoryPort>({
    attachByCode: async (input) => {
      if (outcome) return outcome as StaffAttachment
      if (places >= input.cap) return "cap_reached"
      if (head && input.position === "head") return "head_taken"
      journal.write("staff", input)
      return "attached"
    },
  })
  const useCase = new RegisterSchoolStaff({
    registrations,
    schools,
    staffs,
    sessions: fakeSessions(null, journal),
    auditLog: fakeAudit(journal),
    policy: new RegisterSchoolStaffPolicy(),
    transaction: journal.transaction,
    digestKey: KEY,
    clock: fixedClock(NOW),
  })
  const dto = new SchoolStaffRegistrationInput({ ...FORM, ...fields })
  const run = () => useCase.call({ actor: by, dto, ip: "1.2.3.4", userAgent: "Chrome" })
  return { run, journal, registrations, staffs, schools }
}
async function registered(...args: Parameters<typeof register>) {
  const { run, ...world } = await register(...args)
  return { ...world, result: await run() }
}

test("ID-01 : crée le compte school_admin, le rattache par le code, ouvre la session et l'écrit au journal", async () => {
  const { result, journal, registrations } = await registered()
  const { user, token } = granted(result)
  expect(user).toMatchObject({ id: 41, contact: "0701020304", role: "school_admin" })
  expect(token.length).toBeGreaterThanOrEqual(43)
  const metadata = { school_id: 31, joined_via: "code", position: "secretary" }
  expect(journal.lines).toEqual([
    ["user", "0701020304", "school_admin"],
    ["staff", { userId: 41, schoolId: 31, cap: Staff.CODE_CAP, position: "secretary", at: NOW }],
    ["session", { userId: 41, tokenDigest: digest(token, KEY), ip: "1.2.3.4", userAgent: "Chrome", at: NOW }],
    ["audit", { action: "school_staff.registered", actorId: 41, subjectType: "User", subjectId: 41, metadata, ip: "1.2.3.4", at: NOW }],
  ])
  expect(registrations.received("createSchoolAdmin")).toMatchObject([
    { user: { lastName: "Kouassi", firstName: "Aya", gender: "female" }, pin: "4821" },
  ])
  expect(journal.transaction.calls).toBe(1)
})

test("ID-02, ID-04 : plafond atteint, le compte créé est annulé dans la transaction", async () => {
  const { result, journal, registrations } = await registered({}, { places: 3 })
  expect(refusal(result)).toEqual(["conflict", { base: ["cap_reached"] }])
  expect(registrations.received("createSchoolAdmin")).toHaveLength(1)
  expect(journal.lines).toEqual([])
  expect(journal.transaction.calls).toBe(1)
})

test("ED-12 : un second chef d'établissement est refusé, le compte créé est annulé", async () => {
  const { result, journal, registrations } = await registered({ position: "head" }, { head: true })
  expect(refusal(result)).toEqual(["conflict", { position: ["head_taken"] }])
  expect(registrations.received("createSchoolAdmin")).toHaveLength(1)
  expect(journal.lines).toEqual([])
})

test.each<[string, ConstructorParameters<typeof SchoolStaffRegistrationInput>[0], object]>([
  ["ED-10 : sans fonction", { position: null }, { position: ["blank"] }],
  ["ED-10 : avec une fonction vide", { position: "" }, { position: ["blank"] }],
  ["ED-10 : avec la fonction « principal »", { position: "principal" }, { position: ["blank"] }],
  ["ED-10 : avec la fonction « proviseur »", { position: "proviseur" }, { position: ["blank"] }],
  ["ID-05 : avec le code d'un établissement en brouillon", { schoolCode: "XYZ-789" }, { school_code: ["inclusion"] }],
  ["ID-05 : avec le code d'un établissement désactivé", { schoolCode: "ABC-234" }, { school_code: ["inclusion"] }],
  ["ID-05 : avec un code inconnu", { schoolCode: "ZZZ-999" }, { school_code: ["inclusion"] }],
  ["avec un ancien code de classe, mal formé", { schoolCode: "KFM 37" }, { school_code: ["invalid"] }],
  ["avec une saisie invalide", { pinConfirmation: "1357", gender: "" }, { pin_confirmation: ["confirmation"], gender: ["inclusion"] }],
])("%s, rien n'est créé", async (_title, fields, errors) => {
  const { result, journal } = await registered(fields)
  expect(refusal(result)).toEqual(["invalid", errors])
  expect(journal.lines).toEqual([])
  expect(journal.transaction.calls).toBe(0)
})

test("une saisie invalide est refusée avant toute recherche", async () => {
  const { schools, registrations } = await registered({ pinConfirmation: "1357" })
  expect([...schools.called, ...registrations.called]).toEqual([])
})

test("ED-11 : la fonction choisie passe au rattachement et au journal", async () => {
  const { result, journal, staffs } = await registered({ position: "deputy" })
  granted(result)
  expect(staffs.received("attachByCode")).toMatchObject([{ position: "deputy" }])
  expect(journal.of("audit")).toMatchObject([["audit", { metadata: { school_id: 31, joined_via: "code", position: "deputy" } }]])
})

test.each<[string, string, Options]>([
  ["ED-11 : le chef d'établissement, quand la place est libre", "head", {}],
  ["ED-12 : une autre fonction, quand le chef est déjà actif", "educator", { head: true }],
  ["ID-03 : une direction sous le plafond", "secretary", { places: 2 }],
])("%s, s'inscrit", async (_title, position, options) => {
  expect(codeOf((await registered({ position }, options)).result)).toBe("ok")
})

test("un code d'attache inconnu du port lève et annule le compte, il n'ouvre pas de session", async () => {
  const { run, journal, registrations } = await register({}, { outcome: "unexpected" })
  await expect(run()).rejects.toThrow(/unexpected/)
  expect(registrations.received("createSchoolAdmin")).toHaveLength(1)
  expect(journal.lines).toEqual([])
})

test("ID-06 : un numéro déjà lié à un compte est un conflit, rien n'est écrit", async () => {
  const { result, journal } = await registered({}, { taken: true })
  expect(refusal(result)).toEqual(["conflict", { contact: ["taken"] }])
  expect(journal.lines).toEqual([])
})

test("un acteur connecté ne s'inscrit pas", async () => {
  const { result, journal } = await registered({}, { by: actor("teacher", 1) })
  expect(codeOf(result)).toBe("forbidden")
  expect(journal.lines).toEqual([])
})
