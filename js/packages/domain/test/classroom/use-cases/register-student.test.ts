import { beforeEach, describe, expect, it } from "vitest"
import { type StudentRegistrationFields, StudentRegistrationInput } from "../../../src/classroom/dtos/student-registration-input.ts"
import type { Classroom, ClassroomFields } from "../../../src/classroom/entities/classroom.ts"
import { JoinPolicy } from "../../../src/classroom/policies/join-policy.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import type { InviteCodeRepositoryPort } from "../../../src/classroom/ports/invite-code-repository-port.ts"
import type { MembershipRepositoryPort } from "../../../src/classroom/ports/membership-repository-port.ts"
import type { SignupAttributionRepositoryPort } from "../../../src/classroom/ports/signup-attribution-repository-port.ts"
import { RegisterStudent } from "../../../src/classroom/use-cases/register-student.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { SecretDigest } from "../../../src/identity/entities/secret-digest.ts"
import { User } from "../../../src/identity/entities/user.ts"
import type { RegistrationRepositoryPort } from "../../../src/identity/ports/registration-repository-port.ts"
import type { SessionRepositoryPort } from "../../../src/identity/ports/session-repository-port.ts"
import type { School } from "../../../src/school/entities/school.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import {
  actor,
  classroom,
  codeOf,
  FakeEventLog,
  JournalTransaction,
  referential,
  refused,
  school,
  schoolsOf,
  stub,
  taxonomyOf,
  unwrap,
} from "../fakes.ts"

const NOW = new Date("2026-10-07T12:00:00Z")
const KEY = "k".repeat(32)
const TOKEN = "0a1b2c3d4e5f"
const CODE = "k7m4q2"
const INVITE = "k7m4q2zx"
const CONTACT = "0701020304"
const VISITOR = "3f2b8c1e-9d4a-4f6b-8a1c-2e5d7b9a0c11"
const ORIGIN = { source: "whatsapp", campaign: "bac", visitorId: VISITOR, seenAt: new Date("2026-09-27T00:00:00Z") }
const SCHOOL = school({ id: 3, publicId: "sch-3" })
const CLOSED = school({ id: 3, publicId: "sch-3", status: "inactive" })
const open = (fields: ClassroomFields = {}) =>
  classroom({ name: "3e 2", levelId: 4, linkToken: TOKEN, joinCode: CODE, teacherIds: [5], activeStudentsCount: 12, ...fields })
const NOTHING_CHOSEN = { drenaPublicId: null, schoolPublicId: null, levelSlug: null, classroomPublicId: null }

let journal: unknown[][]
let transaction: JournalTransaction
let received: { user: User; pin: string } | null
let askedInviters: string[]
let origins: unknown[]
let eventLog: FakeEventLog
beforeEach(() => {
  journal = []
  transaction = new JournalTransaction(journal)
  received = null
  askedInviters = []
  origins = []
  eventLog = new FakeEventLog()
})

type Options = {
  actor?: Actor | null
  classrooms?: readonly Classroom[]
  schools?: readonly School[]
  taken?: boolean
  refuseMembership?: boolean
  refuseAttribution?: boolean
  inviters?: Readonly<Record<string, number>>
  origin?: typeof ORIGIN | null
}
function register(fields: StudentRegistrationFields = {}, options: Options = {}) {
  const { classrooms = [open()], schools = [SCHOOL], inviters = { [INVITE]: 55 } } = options
  const seen = (step: string, key: string, isIt: (row: Classroom) => boolean) => {
    journal.push([step, key])
    return classrooms.find(isIt) ?? null
  }
  return new RegisterStudent({
    classrooms: stub<ClassroomRepositoryPort>({
      lockByPublicId: async ({ publicId }) => seen("lock", publicId, (row) => row.publicId === publicId),
      lockByLinkToken: async ({ token }) => seen("lock_link", token, (row) => row.linkToken === token),
      findByJoinCode: async ({ code }) => seen("find_code", code, (row) => row.joinCode === code),
    }),
    schools: schoolsOf(...schools),
    taxonomy: taxonomyOf(referential().lookup),
    registrations: stub<RegistrationRepositoryPort>({
      async createStudent(input) {
        received = input
        const { lastName, firstName, contact, gender, role } = input.user
        if (options.taken) return failure("conflict", { contact: ["taken"] })
        journal.push(["user", contact, role])
        return success(new User({ id: 41, publicId: "usr-41", lastName, firstName, contact, gender, role: "student" }))
      },
    }),
    memberships: stub<MembershipRepositoryPort>({
      async addPrimary({ classroomId, studentId, via, at }) {
        if (options.refuseMembership) return failure("conflict", { base: ["already_member"] })
        journal.push(["membership", classroomId, studentId, via, at])
        return success()
      },
    }),
    sessions: stub<SessionRepositoryPort>({
      async create({ userId, tokenDigest, ip, userAgent, at }) {
        journal.push(["session", userId, tokenDigest, ip, userAgent, at])
        return 9
      },
    }),
    attributions: stub<SignupAttributionRepositoryPort>({
      async record({ studentId, classroomId, source, inviterId, at }) {
        if (options.refuseAttribution) return failure("conflict")
        journal.push(["attribution", studentId, classroomId, source, inviterId, at])
        return success()
      },
    }),
    inviteCodes: stub<InviteCodeRepositoryPort>({
      async inviterFor({ code }) {
        askedInviters.push(code)
        return inviters[code] ?? null
      },
    }),
    users: {
      async recordOrigin(input) {
        origins.push(input)
        return true
      },
    },
    policy: new JoinPolicy(),
    transaction,
    digestKey: KEY,
    clock: fixedClock(NOW),
    eventLog,
  }).call({
    actor: options.actor ?? null,
    dto: new StudentRegistrationInput({
      lastName: "KOUASSI",
      firstName: "Aya Marie",
      gender: "female",
      contact: "07 01 02 03 04",
      pin: "4821",
      pinConfirmation: "4821",
      drenaPublicId: "drn-1",
      schoolPublicId: "sch-3",
      levelSlug: "3eme",
      classroomPublicId: "cls-7",
      ...fields,
    }),
    ip: "1.2.3.4",
    userAgent: "Chrome",
    origin: options.origin ?? null,
  })
}
const step = (name: string) => journal.find(([first]) => first === name)
const via = () => step("membership")?.[3]
/** [source, invitant] */
const attribution = () => step("attribution")?.slice(3, 5)
function expectNoAccount() {
  expect(step("user")).toBeUndefined()
  expect(step("membership")).toBeUndefined()
}

describe("inscription", () => {
  it("IL-01 : crée l'élève, l'inscrit aussitôt dans la classe choisie, voie « standard », et ouvre la session", async () => {
    const { user, classroom: joined, token } = unwrap(await register())
    expect([user.id, user.contact, user.role]).toEqual([41, CONTACT, "student"])
    expect(joined.publicId).toBe("cls-7")
    expect(token.length).toBeGreaterThanOrEqual(43)
    expect(journal).toEqual([
      ["lock", "cls-7"],
      ["user", CONTACT, "student"],
      ["membership", 7, 41, "standard", NOW],
      ["attribution", 41, 7, "cold", null, NOW],
      ["session", 41, SecretDigest.hmac(token, { key: KEY }), "1.2.3.4", "Chrome", NOW],
    ])
    expect(received).toMatchObject({ user: { lastName: "KOUASSI", firstName: "Aya Marie", gender: "female" }, pin: "4821" })
    expect(transaction.calls).toBe(1)
  })

  it("TR-cadre-1 : le rôle est imposé, l'entité envoyée n'en porte jamais un autre", async () => {
    await register()
    expect([received?.user.role, received?.user.teamRole]).toEqual(["student", null])
  })

  it("IL-03 : une classe sans aucun enseignant prend l'élève aussitôt", async () => {
    unwrap(await register({}, { classrooms: [open({ teacherIds: [] })] }))
    expect(via()).toBe("standard")
  })

  it("IL-08 : un lien valide donne sa classe, voie « link », et l'emporte sur la classe envoyée", async () => {
    const other = open({ id: 8, publicId: "cls-8", name: "3e 3", linkToken: "ffffffffffff" })
    const result = await register({ linkToken: TOKEN, classroomPublicId: "cls-8" }, { classrooms: [open(), other] })
    expect(unwrap(result).classroom.publicId).toBe("cls-7")
    expect(journal[0]).toEqual(["lock_link", TOKEN])
    expect(step("membership")).toEqual(["membership", 7, 41, "link", NOW])
    expect(journal).not.toContainEqual(["lock", "cls-8"])
  })

  it("IL-08 : avec un lien valide, ni l'établissement, ni le niveau, ni la classe n'ont à être envoyés", async () => {
    unwrap(await register({ linkToken: TOKEN, ...NOTHING_CHOSEN }))
    expect(via()).toBe("link")
  })

  it("CA-B2 : un code donne sa classe, voie « code », sous le verrou ; ni établissement, ni niveau, ni classe envoyés", async () => {
    expect(unwrap(await register({ joinCode: "K7M 4Q2", ...NOTHING_CHOSEN })).classroom.publicId).toBe("cls-7")
    expect(journal.slice(0, 2)).toEqual([
      ["find_code", CODE],
      ["lock", "cls-7"],
    ])
    expect(step("membership")).toEqual(["membership", 7, 41, "code", NOW])
  })

  it("un code l'emporte sur la classe envoyée, et un lien valide l'emporte sur le code", async () => {
    const other = open({ id: 8, publicId: "cls-8", name: "3e 3", linkToken: "ffffffffffff", joinCode: "abcdef" })
    const classrooms = [open(), other]
    expect(unwrap(await register({ joinCode: CODE, classroomPublicId: "cls-8" }, { classrooms })).classroom.publicId).toBe("cls-7")
    journal.length = 0
    await register({ joinCode: "abcdef", linkToken: TOKEN }, { classrooms })
    expect(via()).toBe("link")
  })

  it.each([
    { cas: "inconnu", joinCode: "zzzzzz", options: {} },
    { cas: "mal formé", joinCode: "kfm37", options: {} },
    { cas: "classe archivée", joinCode: CODE, options: { classrooms: [open({ status: "archived" })] } },
    { cas: "établissement inactif", joinCode: CODE, options: { schools: [CLOSED] } },
  ])("CA-B3 : un code qui ne mène à rien est refusé de même, aucun compte ($cas)", async ({ joinCode, options }) => {
    expect(await register({ joinCode }, options)).toEqual(refused("invalid", { join_code: ["unknown"] }))
    expectNoAccount()
  })

  it.each([{}, { linkToken: TOKEN }, { joinCode: CODE }])(
    "IL-05 : une classe pleine est refusée par les trois voies (%j)",
    async (fields) => {
      const full = { classrooms: [open({ activeStudentsCount: 80 })] }
      expect(await register(fields, full)).toEqual(refused("forbidden", { base: ["classroom_full"] }))
      expect(received).toBeNull()
    },
  )

  it.each(["cccccccccccc", "aaaaaaaaaaaa", "bbbbbbbbbbbb"])(
    "IL-09 : un lien inconnu, archivé ou d'établissement inactif retombe sur la classe choisie, voie « standard » (%s)",
    async (linkToken) => {
      const archived = open({ id: 9, publicId: "cls-9", linkToken: "aaaaaaaaaaaa", status: "archived" })
      const closed = open({ id: 10, publicId: "cls-10", schoolId: 4, linkToken: "bbbbbbbbbbbb" })
      const schools = [SCHOOL, school({ id: 4, publicId: "sch-4", status: "inactive" })]
      const result = await register({ linkToken }, { classrooms: [open(), archived, closed], schools })
      expect(unwrap(result).classroom.publicId).toBe("cls-7")
      expect(step("membership")).toEqual(["membership", 7, 41, "standard", NOW])
    },
  )

  it("IL-09 : un lien invalide et aucune classe choisie : la classe est demandée, aucun compte", async () => {
    const result = await register({ linkToken: "cccccccccccc", classroomPublicId: null })
    expect(result).toEqual(refused("invalid", { classroom_public_id: ["blank"] }))
    expect(received).toBeNull()
  })

  it("IL-10 : sans jeton (« Ce n'est pas ta classe ? »), la voie est « standard »", async () => {
    await register({ linkToken: null })
    expect(via()).toBe("standard")
  })

  it.each([
    { cas: "archivée", candidate: open({ status: "archived" }), fields: {} },
    { cas: "d'une autre année", candidate: open({ schoolYear: "2025-2026" }), fields: {} },
    { cas: "d'un autre niveau", candidate: open({ levelId: 99 }), fields: {} },
    { cas: "d'un autre établissement", candidate: open(), fields: { schoolPublicId: "sch-other" } },
    { cas: "d'un niveau non envoyé", candidate: open(), fields: { levelSlug: "6eme" } },
    { cas: "d'un établissement en brouillon", candidate: open({ schoolId: 5 }), fields: { schoolPublicId: "sch-5" } },
    { cas: "inconnue", candidate: open({ publicId: "cls-other" }), fields: {} },
  ])("IL-07 : une classe hors de la liste est refusée en invalid sous la classe, aucun compte ($cas)", async ({ candidate, fields }) => {
    const schools = [SCHOOL, school({ id: 5, publicId: "sch-5", status: "draft" })]
    const result = await register(fields, { classrooms: [candidate], schools })
    expect(result).toEqual(refused("invalid", { classroom_public_id: ["unavailable"] }))
    expect(received).toBeNull()
    expect(journal).toEqual([["lock", "cls-7"]])
  })

  it("une saisie invalide : invalid avec les erreurs du formulaire, rien n'est lu ni écrit", async () => {
    const result = await register({ firstName: "", pinConfirmation: "1357" })
    expect(codeOf(result)).toBe("invalid")
    expect(result.ok ? [] : Object.keys(result.errors).sort()).toEqual(["first_name", "pin_confirmation"])
    expect(journal).toEqual([])
    expect(transaction.calls).toBe(0)
  })

  it("IL-18 : un élève connecté apprend qu'il est déjà inscrit ; tout autre rôle est refusé ; rien n'est lu", async () => {
    const student = actor({ userId: 3, role: "student" })
    expect(await register({}, { actor: student })).toEqual(refused("forbidden", { base: ["already_enrolled"] }))
    for (const role of ["teacher", "school_admin", "team"] as const) {
      expect(await register({}, { actor: actor({ userId: 3, role }) })).toEqual(refused("forbidden"))
    }
    expect(journal).toEqual([])
    expect(received).toBeNull()
  })

  it("IL-19 : un numéro déjà utilisé : conflict sur le numéro, aucune adhésion", async () => {
    expect(await register({}, { taken: true })).toEqual(refused("conflict", { contact: ["taken"] }))
    expect(journal).toEqual([["lock", "cls-7"]])
  })

  it("atomicité : si l'adhésion échoue, le compte créé est annulé avec elle", async () => {
    expect(await register({}, { refuseMembership: true })).toEqual(refused("conflict", { base: ["already_member"] }))
    expect(journal).toEqual([])
    expect(transaction.calls).toBe(1)
  })
})

describe("attribution", () => {
  it.each([
    { cas: "un lien avec s=qr", fields: { linkToken: TOKEN, arrivalSource: "qr" }, expected: ["qr", null], asked: [] },
    {
      cas: "un lien avec un code d'invitation",
      fields: { linkToken: TOKEN, inviteCode: INVITE.toUpperCase() },
      expected: ["student_invite", 55],
      asked: [INVITE],
    },
    {
      cas: "le code d'invitation l'emporte sur s=qr",
      fields: { linkToken: TOKEN, arrivalSource: "qr", inviteCode: INVITE },
      expected: ["student_invite", 55],
      asked: [INVITE],
    },
    { cas: "un lien nu", fields: { linkToken: TOKEN }, expected: ["teacher_link", null], asked: [] },
    { cas: "un s autre que qr", fields: { linkToken: TOKEN, arrivalSource: "whatsapp" }, expected: ["teacher_link", null], asked: [] },
    { cas: "le code de la classe", fields: { joinCode: CODE, inviteCode: INVITE }, expected: ["code", null], asked: [] },
    { cas: "la cascade", fields: { inviteCode: INVITE, arrivalSource: "qr" }, expected: ["cold", null], asked: [] },
    {
      cas: "un lien mort retombé sur la cascade",
      fields: { linkToken: "cccccccccccc", inviteCode: INVITE, arrivalSource: "qr" },
      expected: ["cold", null],
      asked: [],
    },
    {
      cas: "un invitant inconnu ou anonymisé",
      fields: { linkToken: TOKEN, inviteCode: "zzzzzzzz" },
      expected: ["teacher_link", null],
      asked: ["zzzzzzzz"],
    },
    {
      cas: "un invitant inconnu, avec s=qr",
      fields: { linkToken: TOKEN, inviteCode: "zzzzzzzz", arrivalSource: "qr" },
      expected: ["qr", null],
      asked: ["zzzzzzzz"],
    },
    { cas: "un code d'invitation mal formé", fields: { linkToken: TOKEN, inviteCode: "  " }, expected: ["teacher_link", null], asked: [] },
  ])("$cas → $expected", async ({ fields, expected, asked }) => {
    unwrap(await register(fields))
    expect(attribution()).toEqual(expected)
    expect(askedInviters).toEqual(asked)
  })

  it("une inscription refusée n'en écrit aucune ; une écriture refusée annule le compte et l'adhésion", async () => {
    await register({}, { taken: true })
    expect(attribution()).toBeUndefined()
    journal.length = 0
    expect(codeOf(await register({}, { refuseAttribution: true }))).toBe("conflict")
    expect(journal).toEqual([])
  })
})

describe("journal des événements", () => {
  it("signup_completed porte la source du premier contact, la campagne et le visiteur", async () => {
    unwrap(await register({}, { origin: ORIGIN }))
    const [event, ...others] = eventLog.named("signup_completed")
    expect(others).toEqual([])
    expect(event).toMatchObject({
      dedupKey: "user:41",
      userId: 41,
      role: "student",
      schoolId: 3,
      classroomId: 7,
      visitorId: VISITOR,
      occurredAt: NOW,
    })
    expect(event?.properties).toEqual({ source: "whatsapp", campaign: "bac", flow: "standard" })
  })

  it("l'origine est copiée sur le compte", async () => {
    await register({}, { origin: ORIGIN })
    expect(origins).toEqual([{ userId: 41, ...ORIGIN }])
  })

  it("sans origine, l'inscription est attribuée à « direct »", async () => {
    await register()
    expect(eventLog.named("signup_completed")[0]?.properties).toMatchObject({ source: "direct" })
    expect(origins).toMatchObject([{ source: "direct", visitorId: null }])
  })

  it("classroom_joined est écrit une fois pour la nouvelle classe", async () => {
    await register({}, { origin: ORIGIN })
    expect(eventLog.named("classroom_joined")).toMatchObject([{ dedupKey: "join:41:7", userId: 41, classroomId: 7 }])
  })

  it("une invitation par le code d'un camarade écrit referral_signup ; sans invitant, aucun", async () => {
    await register({}, { origin: ORIGIN })
    expect(eventLog.named("referral_signup")).toEqual([])
    await register({ linkToken: TOKEN, inviteCode: INVITE }, { origin: ORIGIN })
    const [event, ...others] = eventLog.named("referral_signup")
    expect(others).toEqual([])
    expect(event?.dedupKey).toBe("referral:41")
    expect(event?.properties).toEqual({ source: "whatsapp", inviter_role: "student" })
  })

  it("un journal qui échoue ne fait jamais échouer l'inscription", async () => {
    eventLog.failNext = true
    unwrap(await register({}, { origin: ORIGIN }))
    expect(eventLog.events.map(({ name }) => name)).toEqual(["classroom_joined"])
    expect(origins).toHaveLength(1)
  })

  it("une inscription refusée n'écrit aucun événement", async () => {
    await register({ contact: "" }, { origin: ORIGIN })
    expect(eventLog.events).toEqual([])
    expect(origins).toEqual([])
  })
})
