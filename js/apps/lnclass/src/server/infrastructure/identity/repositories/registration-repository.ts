import { db, isUniqueViolation, transaction } from "@lnclass/db"
import type { User } from "@lnclass/domain/identity/entities/user"
import type { RegistrationRepositoryPort } from "@lnclass/domain/identity/ports/registration-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"
import { acceptInvitation } from "./invitation-repository.ts"
import { digestPin } from "./pin-digest.ts"
import { toUser, USER_COLUMNS } from "./user-repository.ts"

type Account = { user: User; pin: string }

export class RegistrationRepository implements RegistrationRepositoryPort {
  createStudent(input: Account): Promise<Result<User>> {
    return register(input, "student")
  }

  createTeacher({ joinedVia, ...account }: Account & { joinedVia: string }): Promise<Result<User>> {
    return register(account, "teacher", null, async (userId, now) => {
      await db()
        .insertInto("teacher_profiles")
        .values({ user_id: userId, joined_via: joinedVia, created_at: now, updated_at: now })
        .execute()
    })
  }

  createSchoolAdmin(input: Account): Promise<Result<User>> {
    return register(input, "school_admin")
  }

  createFromInvitation({ invitationId, at, ...account }: Account & { invitationId: number; at: Date }): Promise<Result<User>> {
    const { role, teamRole } = account.user
    return register(account, role, teamRole, (userId) => acceptInvitation({ id: invitationId, userId, at }))
  }
}

/** Point de sauvegarde : l'index unique refusé n'invalide pas la transaction du use case. */
const register = async (
  { user, pin }: Account,
  role: string | null,
  teamRole: string | null = null,
  complete?: (userId: number, now: Date) => Promise<void>,
): Promise<Result<User>> => {
  const { lastName, firstName, contact, gender } = user
  if (lastName === null || firstName === null || gender === null || role === null) throw new RangeError("compte incomplet")
  const pinDigest = await digestPin(pin)
  try {
    const row = await transaction(
      async () => {
        const now = new Date()
        const created = await db()
          .insertInto("users")
          .values({
            public_id: newPublicId(),
            last_name: lastName,
            first_name: firstName,
            contact,
            gender,
            role,
            team_role: teamRole,
            pin_digest: pinDigest,
            created_at: now,
            updated_at: now,
          })
          .returning(USER_COLUMNS)
          .executeTakeFirstOrThrow()
        await complete?.(created.id, now)
        if (role === "teacher") requestHqPass("full")
        return created
      },
      { requiresNew: true },
    )
    return success(toUser(row))
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    return failure("conflict", { contact: ["taken"] })
  }
}
