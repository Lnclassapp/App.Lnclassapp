import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { JoinPageModel } from "#contracts/classroom/joins.ts"
import type { StudentRegistrationModel } from "#contracts/classroom/student-registrations.ts"
import classroomCodes from "#server/api/classroom/classroom-codes.routes.ts"
import joins from "#server/api/classroom/joins.routes.ts"
import schoolSignupLinks from "#server/api/classroom/school-signup-links.routes.ts"
import studentRegistrations from "#server/api/classroom/student-registrations.routes.ts"
import studentEntries from "#server/api/identity/student-entries.routes.ts"
import { type Client, visitor } from "../../../support/index.ts"
import { enter } from "../identity/sign-in-support.ts"

export const SIGNUP_ROUTES = [classroomCodes, joins, schoolSignupLinks, studentRegistrations, studentEntries]
export const SIGNUP = "/api/student-signup"
export const NEW_CONTACT = "0701020304"
export const VISITOR_ID = "0b9d2f43-7b1e-4c7e-9a55-3f0b7f6d1c11"
export const WELCOMED = { redirect: "/students", flash: { kind: "notice", message: "Bienvenue dans ta classe !" } }

type Sent = { redirect?: string; flash?: { kind: string; message: string } }
export type SignupReply = StudentRegistrationModel & Sent
export type JoinReply = JoinPageModel & Sent
type Fields = Record<string, unknown>

/** Le lycée, son niveau et une classe ouverte ; `body` : une inscription complète par la cascade. */
export async function signupSetup(attributes: Parameters<typeof create<"classrooms">>[1] = {}) {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const school = await create("schools", { drena_id: drena.id, name: "Lycée Moderne de Cocody" })
  const level = await create("levels", { name: "3ème" })
  const open = (name: string, more: Parameters<typeof create<"classrooms">>[1] = {}) =>
    create("classrooms", { school_id: school.id, level_id: level.id, name, ...more })
  const classroom = await open("3e 2", attributes)
  const body = (overrides: Fields = {}): Fields => ({
    last_name: "KOUASSI",
    first_name: "Aya Marie",
    gender: "female",
    contact: "07 01 02 03 04",
    pin: "4821",
    pin_confirmation: "4821",
    drena_public_id: drena.public_id,
    school_public_id: school.public_id,
    level_slug: level.slug,
    classroom_public_id: classroom.public_id,
    ...overrides,
  })
  const register = (overrides: Fields = {}, client: Client = visitor(), options?: Parameters<Client["post"]>[2]) =>
    client.post<SignupReply>(SIGNUP, body(overrides), options)
  return { drena, school, level, classroom, open, body, register }
}

/** Le parcours réel d'un numéro inconnu : le numéro, puis le code tapé une fois. */
export async function enterAsNew(client: Client, linkToken: string | null = null, contact = NEW_CONTACT): Promise<Client> {
  const link = linkToken === null ? {} : { link_token: linkToken }
  await enter(client, { contact, ...link })
  await enter(client, { pin: "4821", ...link })
  return client
}

/** Un visiteur qui a déjà son cookie d'origine. */
export function knownVisitor(source = "whatsapp", campaign: string | null = null): Client {
  const client = visitor()
  client.sign("lnc_origin", { v: VISITOR_ID, s: source, c: campaign, t: "2026-11-01" })
  return client
}

export const userOf = (contact = NEW_CONTACT) => db().selectFrom("users").selectAll().where("contact", "=", contact).executeTakeFirst()
export const membershipsOf = async (studentId: number) => {
  const rows = await db().selectFrom("classroom_students").selectAll().where("student_id", "=", studentId).orderBy("id").execute()
  return rows
}
export async function enrolled(classroomId: number, attributes: Parameters<typeof create<"classroom_students">>[1] = {}) {
  const student = await create("users", { role: "student" })
  await create("classroom_students", {
    classroom_id: classroomId,
    student_id: student.id,
    primary: true,
    joined_via: "standard",
    ...attributes,
  })
  return student
}
