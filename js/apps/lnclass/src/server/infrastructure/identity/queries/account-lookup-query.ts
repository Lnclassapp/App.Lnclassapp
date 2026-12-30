import { db } from "@lnclass/db"
import { Contact } from "@lnclass/domain/identity/entities/contact"
import { PhotoVersions } from "./photo-versions.ts"

/** ownAccount : le compte de la personne qui cherche, sur lequel aucune action n'est permise ; photoVersion : null sans photo. */
export type AccountLookupQueryRow = {
  publicId: string
  displayName: string
  role: string
  teamRole: string | null
  classroomName: string | null
  secondFactorConfirmed: boolean
  ownAccount: boolean
  photoVersion: string | null
}

/** Un compte par son numéro exact : ni annuaire, ni recherche partielle (ADR-0032). */
export class AccountLookupQuery {
  /** null : numéro inconnu ou hors format. */
  async call({ contact, viewerId }: { contact: string | null; viewerId: number }): Promise<AccountLookupQueryRow | null> {
    const normalized = Contact.normalize(contact)
    if (normalized === null) return null

    const user = await db()
      .selectFrom("users")
      .where("contact", "=", normalized)
      .select(["id", "public_id", "first_name", "last_name", "role", "team_role"])
      .limit(1)
      .executeTakeFirst()
    if (!user) return null

    return {
      publicId: user.public_id,
      displayName: `${user.first_name} ${user.last_name}`,
      role: user.role,
      teamRole: user.team_role,
      classroomName: await classroomName(user.id),
      secondFactorConfirmed: await isSecondFactorConfirmed(user.id),
      ownAccount: user.id === viewerId,
      photoVersion: (await PhotoVersions.for({ userIds: [user.id] })).get(user.id) ?? null,
    }
  }
}

async function classroomName(userId: number): Promise<string | null> {
  const row = await db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .where("classroom_students.student_id", "=", userId)
    .where("classroom_students.primary", "=", true)
    .where("classroom_students.left_at", "is", null)
    .limit(1)
    .select("classrooms.name")
    .executeTakeFirst()
  return row?.name ?? null
}

async function isSecondFactorConfirmed(userId: number): Promise<boolean> {
  const row = await db()
    .selectFrom("totp_credentials")
    .where("user_id", "=", userId)
    .where("confirmed_at", "is not", null)
    .limit(1)
    .select("id")
    .executeTakeFirst()
  return row !== undefined
}
