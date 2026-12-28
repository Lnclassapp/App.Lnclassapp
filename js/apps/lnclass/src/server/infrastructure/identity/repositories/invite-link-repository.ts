import { db } from "@lnclass/db"
import {
  InviteLink,
  type InviteLinkChannel,
  type InviteLinkRepositoryPort,
} from "@lnclass/domain/identity/ports/invite-link-repository-port"

const ACTIVE = "active"

export class InviteLinkRepository implements InviteLinkRepositoryPort {
  /** Un jeton commun à plusieurs tables (48 bits chacune) reste possible : le collègue passe d'abord (ADR-0083 §5). */
  async resolve({ token }: { token: string }): Promise<InviteLink | null> {
    return (
      (await colleague(token)) ??
      (await sponsor(token)) ??
      (await school(token, "direction", "direction_invite_token")) ??
      (await school(token, "team", "team_invite_token"))
    )
  }
}

/** « Inviter un collègue de mon établissement ». Parti, il n'a plus de ligne : lien inconnu. Anonymisé : lien invalide. */
const colleague = async (token: string): Promise<InviteLink | null> => {
  const row = await db()
    .selectFrom("teacher_schools")
    .innerJoin("users", "users.id", "teacher_schools.teacher_id")
    .innerJoin("schools", "schools.id", "teacher_schools.school_id")
    .select(["teacher_schools.teacher_id", "teacher_schools.school_id", "schools.status", "users.anonymized_at"])
    .where("teacher_schools.invite_token", "=", token)
    .executeTakeFirst()
  if (!row) return null
  const [schoolId, schoolActive] = row.anonymized_at ? [null, false] : [row.school_id, row.status === ACTIVE]
  return new InviteLink({ schoolId, schoolActive, channel: "colleague", referrerId: row.teacher_id })
}

/** « Inviter un autre collègue » : le jeton du profil, sans établissement ; anonymisé, sans parrain, donc invalide. */
const sponsor = async (token: string): Promise<InviteLink | null> => {
  const row = await db()
    .selectFrom("teacher_profiles")
    .innerJoin("users", "users.id", "teacher_profiles.user_id")
    .select(["teacher_profiles.user_id", "users.anonymized_at"])
    .where("teacher_profiles.referral_token", "=", token)
    .executeTakeFirst()
  if (!row) return null
  const referrerId = row.anonymized_at ? null : row.user_id
  return new InviteLink({ schoolId: null, schoolActive: false, channel: "colleague", referrerId, sponsor: true })
}

const school = async (
  token: string,
  channel: InviteLinkChannel,
  column: "direction_invite_token" | "team_invite_token",
): Promise<InviteLink | null> => {
  const row = await db().selectFrom("schools").select(["id", "status"]).where(column, "=", token).executeTakeFirst()
  return row ? new InviteLink({ schoolId: row.id, schoolActive: row.status === ACTIVE, channel, referrerId: null }) : null
}
