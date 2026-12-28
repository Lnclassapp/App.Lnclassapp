import { db } from "@lnclass/db"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import type { AssignableMembers } from "@lnclass/domain/crm/use-cases/assignable-members"
import { isBlank } from "@lnclass/domain/shared/natural-key"

export type AssignableMembersQueryRow = { userId: number; publicId: string; name: string }

export const fullName = (first: string | null, last: string | null): string => [first, last].filter((part) => !isBlank(part)).join(" ")

/** Membres de l'équipe à qui l'on peut confier une école ou une relance (« admin » et « field », non anonymisés), triés par nom. */
export class AssignableMembersQuery implements AssignableMembers {
  async call(): Promise<AssignableMembersQueryRow[]> {
    const rows = await db()
      .selectFrom("users")
      .where("role", "=", "team")
      .where("team_role", "in", ManageCrmPolicy.TEAM_ROLES)
      .where("anonymized_at", "is", null)
      .orderBy("first_name")
      .orderBy("last_name")
      .orderBy("id")
      .select(["id", "public_id", "first_name", "last_name"])
      .execute()
    return rows.map((row) => ({ userId: row.id, publicId: row.public_id, name: fullName(row.first_name, row.last_name) }))
  }
}
