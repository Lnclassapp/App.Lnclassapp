import { expect, test } from "vitest"
import type { TeacherRegistrationFields } from "../../../src/identity/dtos/teacher-registration-input.ts"
import { actor, codeOf, digest, granted, refusal, registerTeacher, type TeacherRegistration } from "../fakes.ts"

const NOW = new Date("2026-10-07T12:00:00Z")
const NO_SCHOOL = { drenaPublicId: null, schoolPublicId: null }
const WAYS = [
  ["0a1b2c3d4e5f", "colleague"],
  ["dddddddddddd", "direction"],
  ["eeeeeeeeeeee", "team"],
] as const

const register = (fields: TeacherRegistrationFields = {}, options: Omit<TeacherRegistration, "at" | "fields"> = {}) =>
  registerTeacher({ at: NOW, fields, ...options })
const ATTACHMENT = ["school", { teacherId: 41, schoolId: 31, primary: true, at: NOW }]
const materials = (materialIds: number[]) => ["materials", { teacherId: 41, schoolId: 31, materialIds, at: NOW }]
const auditLine = (via: string) => [
  "audit",
  {
    action: "school.changed",
    actorId: 41,
    at: NOW,
    subjectType: "School",
    subjectId: 31,
    metadata: { change: "teacher_joined", via },
    ip: "1.2.3.4",
  },
]

test("IE-01 : par la voie standard, l'enseignant est créé, rattaché à titre principal, connecté ; sans jeton, aucun lien cherché", async () => {
  const { result, journal, registrations, inviteLinks } = await register()
  const { user, token } = granted(result)
  expect(user).toMatchObject({ id: 41, contact: "0501020304", role: "teacher" })
  expect(token.length).toBeGreaterThanOrEqual(43)
  expect(journal.lines).toEqual([
    ["user", "0501020304", "teacher", "standard"],
    ATTACHMENT,
    materials([5]),
    auditLine("standard"),
    ["session", { userId: 41, tokenDigest: digest(token, "k".repeat(32)), ip: "1.2.3.4", userAgent: "Chrome", at: NOW }],
  ])
  expect(registrations.received("createTeacher")).toMatchObject([
    { user: { lastName: "KOUASSI", firstName: "Aya Marie", gender: "female", role: "teacher", teamRole: null }, pin: "4821" },
  ])
  expect(journal.transaction.calls).toBe(1)
  expect(inviteLinks.called).toEqual([])
})

test("CA-J3 : l'inscription garde une seule matière", async () => {
  const { journal } = await register({ materialSlug: "physique-chimie" })
  expect(journal.of("materials")).toEqual([materials([6])])
})

test("IE-03 : le nom et les prénoms passent tels que tapés, espaces réduits, casse gardée", async () => {
  const { registrations } = await register({ lastName: "N'GUESSAN", firstName: "Konan  Jean-Baptiste" })
  expect(registrations.received("createTeacher")).toMatchObject([{ user: { lastName: "N'GUESSAN", firstName: "Konan Jean-Baptiste" } }])
})

test("IE-06 : par le lien d'un collègue, l'établissement du lien, la voie « colleague », et le parrainage compté", async () => {
  const { result, journal, inviteLinks } = await register({ inviteToken: " 0A1B2C3D4E5F ", ...NO_SCHOOL })
  granted(result)
  expect(inviteLinks.received("resolve")).toEqual([{ token: "0a1b2c3d4e5f" }])
  expect(journal.lines.slice(0, 4)).toEqual([
    ["user", "0501020304", "teacher", "colleague"],
    ATTACHMENT,
    materials([5]),
    ["referral", { referrerId: 7, refereeId: 41, schoolId: 31, source: "link", at: NOW }],
  ])
  expect(journal.transaction.calls).toBe(1)
})

test("IE-06 : un parrainage refusé par la base n'empêche pas l'inscription", async () => {
  const { result, journal } = await register({ inviteToken: "0a1b2c3d4e5f" }, { refuses: "referral" })
  granted(result)
  expect(journal.of("school")).toEqual([ATTACHMENT])
  expect(journal.of("referral")).toEqual([])
})

test.each(WAYS.slice(1))("IE-07, IE-08 : par le lien %s, la voie « %s », sans parrain", async (inviteToken, channel) => {
  const { result, journal } = await register({ inviteToken, ...NO_SCHOOL })
  granted(result)
  expect(journal.lines.slice(0, 2)).toEqual([["user", "0501020304", "teacher", channel], ATTACHMENT])
  expect(journal.of("referral")).toEqual([])
})

test("ADR-0083 §4.1 : avec un lien valide, l'établissement envoyé par le formulaire est ignoré", async () => {
  const { journal } = await register({ inviteToken: "eeeeeeeeeeee", drenaPublicId: "drn-abj2", schoolPublicId: "sch-other" })
  expect(journal.lines.slice(0, 2)).toEqual([["user", "0501020304", "teacher", "team"], ATTACHMENT])
})

test.each([
  ["inconnu", "cccccccccccc"],
  ["d'un collègue d'un établissement désactivé", "aaaaaaaaaaaa"],
  ["d'un collègue sans établissement", "bbbbbbbbbbbb"],
  ["de l'équipe pour un établissement désactivé", "ffffffffffff"],
  ["vide (IE-10 : « Ce n'est pas votre établissement ? »)", ""],
])("IE-09 : un lien %s retombe sur la voie standard, sans parrainage", async (_title, inviteToken) => {
  const { result, journal } = await register({ inviteToken })
  granted(result)
  expect(journal.lines.slice(0, 2)).toEqual([["user", "0501020304", "teacher", "standard"], ATTACHMENT])
  expect(journal.of("referral")).toEqual([])
})

test("IE-09 : un jeton mal formé n'est même pas cherché", async () => {
  const { journal, inviteLinks } = await register({ inviteToken: "usr-41" })
  expect(inviteLinks.called).toEqual([])
  expect(journal.lines[0]).toEqual(["user", "0501020304", "teacher", "standard"])
})

test.each<[string, TeacherRegistrationFields, object]>([
  [
    "IE-09 : un lien invalide sans établissement choisi",
    { inviteToken: "aaaaaaaaaaaa", ...NO_SCHOOL },
    { drena_public_id: ["blank"], school_public_id: ["blank"] },
  ],
  ["IE-11 : un établissement désactivé", { schoolPublicId: "sch-closed" }, { school_public_id: ["inclusion"] }],
  ["IE-11 : un établissement en brouillon", { schoolPublicId: "sch-draft" }, { school_public_id: ["inclusion"] }],
  ["IE-11 : un établissement inconnu", { schoolPublicId: "sch-nope" }, { school_public_id: ["inclusion"] }],
  ["IE-11 : un établissement d'une autre DRENA", { schoolPublicId: "sch-other" }, { school_public_id: ["inclusion"] }],
  ["IE-11 : une DRENA inconnue", { drenaPublicId: "drn-nope" }, { drena_public_id: ["inclusion"] }],
  [
    "IE-11 : ni DRENA ni établissement",
    { drenaPublicId: "", schoolPublicId: "" },
    { drena_public_id: ["blank"], school_public_id: ["blank"] },
  ],
  [
    "pas d'oracle : l'établissement n'est jugé qu'une fois la matière connue",
    { schoolPublicId: "sch-closed", materialSlug: "latin" },
    { material_slug: ["inclusion"] },
  ],
  ["IE-05 : des prénoms absents", { firstName: " " }, { first_name: ["blank"] }],
  ["une saisie invalide", { pin: "12", contact: "" }, { pin: ["invalid"], contact: ["blank"] }],
])("%s : refusé, rien n'est écrit", async (_title, fields, errors) => {
  const { result, journal, registrations } = await register(fields)
  expect(refusal(result)).toEqual(["invalid", errors])
  expect(registrations.called).toEqual([])
  expect(journal.lines).toEqual([])
  expect(journal.transaction.calls).toBe(0)
})

test("IE-12 : un numéro déjà pris est un conflit sur le numéro, sans aucune ligne", async () => {
  const { result, journal } = await register({}, { refuses: "contact" })
  expect(refusal(result)).toEqual(["conflict", { contact: ["taken"] }])
  expect(journal.lines).toEqual([])
})

test("IE-13 : une personne connectée est refusée avant toute lecture", async () => {
  const by = actor("team", 3, { teamRole: "admin" })
  const { result, journal, registrations, inviteLinks } = await register({ inviteToken: "0a1b2c3d4e5f" }, { by })
  expect(codeOf(result)).toBe("forbidden")
  expect([...registrations.called, ...inviteLinks.called]).toEqual([])
  expect(journal.transaction.calls).toBe(0)
})

test.each([[null, "standard"] as const, ...WAYS])(
  "IE-23 : le lien %s écrit une ligne d'audit teacher_joined, avec l'établissement et la voie « %s »",
  async (inviteToken, via) => {
    const { journal } = await register({ inviteToken })
    expect(journal.of("audit")).toEqual([auditLine(via)])
  },
)

test("atomicité : un rattachement raté annule le compte, et aucune ligne d'audit ne reste (IE-23)", async () => {
  const { result, journal, registrations } = await register({}, { refuses: "attachment" })
  expect(codeOf(result)).toBe("conflict")
  expect(registrations.received("createTeacher")).toHaveLength(1)
  expect(journal.lines).toEqual([])
  expect(journal.transaction.calls).toBe(1)
})
