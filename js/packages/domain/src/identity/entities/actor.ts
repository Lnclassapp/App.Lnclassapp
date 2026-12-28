import { StaffPosition } from "../../school/entities/staff-position.ts"
import { type Role, User } from "./user.ts"

export type ActorFields = {
  readonly userId: number
  readonly role: string
  readonly teamRole?: string | null
  readonly schoolId?: number | null
  readonly staffPosition?: string | null
}

const isRole = (role: string): role is Role => (User.ROLES as readonly string[]).includes(role)

/** staffPosition : la fonction d'une direction, null pour tout autre rôle (ADR-0092). Une direction sans fonction n'a que les lectures. */
export class Actor {
  static readonly ROLES = User.ROLES

  readonly userId: number
  readonly role: Role
  readonly teamRole: string | null
  readonly schoolId: number | null
  readonly staffPosition: string | null

  constructor({ userId, role, teamRole = null, schoolId = null, staffPosition = null }: ActorFields) {
    if (!isRole(role)) throw new Error(`rôle inconnu : ${role}`)
    this.userId = userId
    this.role = role
    this.teamRole = teamRole
    this.schoolId = schoolId
    this.staffPosition = staffPosition
  }

  get isStudent(): boolean {
    return this.role === "student"
  }

  get isTeacher(): boolean {
    return this.role === "teacher"
  }

  get isSchoolAdmin(): boolean {
    return this.role === "school_admin"
  }

  get isTeam(): boolean {
    return this.role === "team"
  }

  /** Direction de rang « gestion » (chef d'établissement, adjoint ou directeur des études), ADR-0092 §4.3. */
  get isSchoolManagement(): boolean {
    return this.isSchoolAdmin && StaffPosition.isManagement(this.staffPosition)
  }
}
