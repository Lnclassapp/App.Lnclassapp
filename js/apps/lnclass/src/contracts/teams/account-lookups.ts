import type { Role, TeamRole } from "@lnclass/domain/identity/entities/user"
import { z } from "zod"

export type LookupAccount = {
  publicId: string
  displayName: string
  photoUrl: string | null
  role: Role
  /** Le compte de la personne qui cherche : aucun geste. */
  ownAccount: boolean
  /** Élève seulement ; null sans classe active. */
  classroomName: string | null
  /** Équipe seulement. */
  teamRole: TeamRole | null
  secondFactorConfirmed: boolean
  canIssueCode: boolean
  canResetSecondFactor: boolean
  canDelete: boolean
}
/** GET /teams/accounts?contact=… : account null si rien n'est cherché ou trouvé. */
export type AccountLookupModel = { contact: string; account: LookupAccount | null }

export const AccountLookupQueryParams = z.object({ contact: z.string().default("") })
