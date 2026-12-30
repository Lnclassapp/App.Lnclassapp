import { db } from "@lnclass/db"
import type { SignupSource } from "@lnclass/domain/classroom/entities/signup-source"
import type { SignupAttributionRepositoryPort } from "@lnclass/domain/classroom/ports/signup-attribution-repository-port"
import { type Result, success } from "@lnclass/domain/shared/result"

type Attribution = { studentId: number; classroomId: number; source: SignupSource; inviterId: number | null; at: Date }

/** Source d'inscription d'un élève, écrite une seule fois ; une ligne existante reste inchangée. */
export class SignupAttributionRepository implements SignupAttributionRepositoryPort {
  async record({ studentId, classroomId, source, inviterId, at }: Attribution): Promise<Result> {
    await db()
      .insertInto("signup_attributions")
      .values({ student_id: studentId, classroom_id: classroomId, source, inviter_id: inviterId, created_at: at })
      .onConflict((conflict) => conflict.column("student_id").doNothing())
      .execute()
    return success()
  }
}
