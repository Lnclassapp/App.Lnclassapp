import { db } from "@lnclass/db"
import { Membership } from "@lnclass/domain/classroom/entities/membership"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { HomeDestination, type HomeDestinationName } from "@lnclass/domain/identity/entities/home-destination"

export class HomeDestinationQuery {
  /**
   * UDR enseignant §3.13 : l'accueil porte « Ajoutez vos classes », la déclaration n'est plus une destination d'arrivée ;
   * l'onboarding enregistré ne sert plus qu'à la déclaration elle-même (TeachingSelectionQuery).
   */
  async call({ actor }: { actor: Actor }): Promise<HomeDestinationName> {
    return HomeDestination.for({ actor, primarySchoolId: await primarySchoolId(actor), onboarded: true })
  }

  /** L'élève a une classe principale active ; false pour tout autre rôle. */
  async isEnrolled({ actor }: { actor: Actor }): Promise<boolean> {
    return HomeDestination.isEnrolled(await primaryMembership(actor))
  }
}

async function primaryMembership(actor: Actor): Promise<Membership | null> {
  if (!actor.isStudent) return null
  const row = await db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .where("classroom_students.student_id", "=", actor.userId)
    .where("classroom_students.primary", "=", true)
    .where("classroom_students.left_at", "is", null)
    .limit(1)
    .select(["classroom_students.classroom_id", "classroom_students.joined_at", "classrooms.status"])
    .executeTakeFirst()
  if (!row) return null
  return new Membership({
    classroomId: row.classroom_id,
    studentId: actor.userId,
    primary: true,
    joinedAt: row.joined_at,
    leftAt: null,
    classroomStatus: row.status,
  })
}

async function primarySchoolId(actor: Actor): Promise<number | null> {
  if (!actor.isTeacher) return null
  const row = await db()
    .selectFrom("teacher_schools")
    .where("teacher_id", "=", actor.userId)
    .where("primary", "=", true)
    .limit(1)
    .select("school_id")
    .executeTakeFirst()
  return row?.school_id ?? null
}
