import { db } from "@lnclass/db"
import { InviteCode } from "@lnclass/domain/classroom/entities/invite-code"
import type { InviteCodeRepositoryPort } from "@lnclass/domain/classroom/ports/invite-code-repository-port"
import { failure, type Result, success } from "@lnclass/domain/shared/result"

const ATTEMPTS = 3

/** Code d'invitation opaque d'un élève : créé au premier besoin, stable ensuite. */
export class InviteCodeRepository implements InviteCodeRepositoryPort {
  async codeFor({ studentId }: { studentId: number }): Promise<Result<string>> {
    const existing = await this.#existing(studentId)
    if (existing) return success(existing)

    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const code = InviteCode.generate()
      if (await this.insert({ studentId, code })) return success(code)
      // Rien d'inséré : le code de l'élève existe (course) ; sinon le code tiré était pris.
      const raced = await this.#existing(studentId)
      if (raced) return success(raced)
    }
    console.error(`InviteCodeRepository: code unavailable for student_id=${studentId}`)
    return failure("unavailable")
  }

  async inviterFor({ code }: { code: string }): Promise<number | null> {
    const normalized = InviteCode.normalize(code)
    if (normalized === null || !InviteCode.isValid(normalized)) return null
    const row = await db()
      .selectFrom("student_invite_codes")
      .innerJoin("users", "users.id", "student_invite_codes.student_id")
      .select("student_invite_codes.student_id")
      .where("student_invite_codes.code", "=", normalized)
      .where("users.anonymized_at", "is", null)
      .limit(1)
      .executeTakeFirst()
    return row?.student_id ?? null
  }

  /** Faux quand l'élève ou le code est déjà pris. Ouvert aux tests, qui y simulent une course. */
  protected async insert({ studentId, code }: { studentId: number; code: string }): Promise<boolean> {
    const row = await db()
      .insertInto("student_invite_codes")
      .values({ student_id: studentId, code })
      .onConflict((conflict) => conflict.doNothing())
      .returning("id")
      .executeTakeFirst()
    return row !== undefined
  }

  async #existing(studentId: number): Promise<string | null> {
    const row = await db().selectFrom("student_invite_codes").select("code").where("student_id", "=", studentId).executeTakeFirst()
    return row?.code ?? null
  }
}
