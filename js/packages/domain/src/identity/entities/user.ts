import { isBlank, squish } from "../../shared/natural-key.ts"
import { Validated } from "../validation.ts"
import { Contact } from "./contact.ts"

const ROLES = ["student", "teacher", "school_admin", "team"] as const
const TEAM_ROLES = ["admin", "content", "field"] as const
const GENDERS = ["male", "female"] as const

export type Role = (typeof ROLES)[number]
export type TeamRole = (typeof TEAM_ROLES)[number]
export type Gender = (typeof GENDERS)[number]

export type UserFields = {
  readonly id?: number | null
  readonly publicId?: string | null
  readonly lastName?: string | null
  readonly firstName?: string | null
  readonly contact?: string | null
  readonly gender?: string | null
  readonly role: string
  readonly teamRole?: string | null
  readonly anonymizedAt?: Date | null
}

export class User extends Validated {
  static readonly modelKey = "entities/identity/user"
  static readonly NAME_FORMAT = /^[\p{L}\p{M}'’ -]+$/u
  static readonly ROLES = ROLES
  static readonly TEAM_ROLES = TEAM_ROLES
  static readonly GENDERS = GENDERS

  readonly lastName: string | null
  readonly firstName: string | null
  readonly contact: string | null
  readonly gender: string | null
  readonly role: string
  readonly teamRole: string | null
  readonly anonymizedAt: Date | null
  readonly #id: number | null
  readonly #publicId: string | null

  constructor(fields: UserFields) {
    super()
    this.#id = fields.id ?? null
    this.#publicId = fields.publicId ?? null
    this.lastName = squishOrNull(fields.lastName)
    this.firstName = squishOrNull(fields.firstName)
    this.contact = fields.contact ?? null
    this.gender = fields.gender ?? null
    this.role = fields.role
    this.teamRole = fields.teamRole ?? null
    this.anonymizedAt = fields.anonymizedAt ?? null
  }

  /** Un compte à créer n'a pas encore d'id ni de public_id : les lire est une faute de programmation. */
  get id(): number {
    return saved(this.#id)
  }

  get publicId(): string {
    return saved(this.#publicId)
  }

  get displayName(): string {
    return `${this.firstName ?? ""} ${this.lastName ?? ""}`
  }

  get isTeam(): boolean {
    return this.role === "team"
  }

  get isStudent(): boolean {
    return this.role === "student"
  }

  get isAnonymized(): boolean {
    return this.anonymizedAt !== null
  }

  protected validate(): void {
    this.requireName("last_name", this.lastName, 50, User.NAME_FORMAT)
    this.requireName("first_name", this.firstName, 80, User.NAME_FORMAT)
    this.requireInclusion("gender", this.gender, GENDERS)
    this.requireInclusion("role", this.role, ROLES)
    if (this.isTeam) this.requireInclusion("team_role", this.teamRole, TEAM_ROLES)
    else if (!isBlank(this.teamRole)) this.errors.add("team_role", "present")
    if (this.contact !== null && !Contact.FORMAT.test(this.contact)) this.errors.add("contact", "invalid")
  }
}

const squishOrNull = (value: string | null | undefined): string | null => (value == null ? null : squish(value))

function saved<T>(value: T | null): T {
  if (value === null) throw new Error("compte non enregistré : ni id ni public_id")
  return value
}
