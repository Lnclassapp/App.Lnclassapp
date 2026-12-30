import type { Actor } from "../../identity/entities/actor.ts"

const AUDIENCES = ["all", "students", "teachers", "school_admins", "classrooms"] as const
const STATUSES = ["draft", "scheduled", "published", "archived", "withdrawn"] as const
export type MessageAudience = (typeof AUDIENCES)[number]
export type MessageStatus = (typeof STATUSES)[number]
type Role = Actor["role"]

export type MessageFields = {
  readonly id: number | null
  readonly publicId: string | null
  readonly authorId: number
  readonly title: string
  readonly body: string
  readonly audience: MessageAudience
  readonly schoolId: number | null
  readonly classroomIds: readonly number[]
  /** Une clé de base, ou null quand illustrationId désigne un dessin de l'équipe : la base impose exactement l'un des deux. */
  readonly illustration: string | null
  readonly status: MessageStatus
  readonly publishedAt: Date | null
  readonly endsAt: Date | null
  readonly editedAt: Date | null
  readonly withdrawnAt: Date | null
  readonly withdrawnById: number | null
  readonly theme: string
  readonly illustrationId: number | null
  readonly pushRequested: boolean
}
type Required = "authorId" | "title" | "body" | "audience" | "illustration" | "status"
export type NewMessage = Pick<MessageFields, Required> & Partial<Omit<MessageFields, Required>>

/**
 * Une annonce, carte courte et signée. « Terminée » n'est pas un statut : une annonce publiée dont endsAt est passée l'est,
 * la lecture la filtre.
 */
export class Message implements MessageFields {
  static readonly AUDIENCES = AUDIENCES
  static readonly PUSH_AUDIENCES: readonly string[] = ["all", "students"]
  static readonly STATUSES = STATUSES
  static readonly ILLUSTRATIONS: readonly string[] = [
    "info",
    "calendar",
    "homework",
    "sheets",
    "exam",
    "meeting",
    "celebration",
    "holidays",
  ]
  static readonly TITLE_MAX = 60
  static readonly BODY_MAX = 140
  /** Dix mots au plus, comme sur la carte. */
  static readonly BODY_WORDS_MAX = 10
  /** Le plus grand côté d'une image jointe, en pixels : une photo de téléphone (4032 px) passe. */
  static readonly IMAGE_MAX_SIDE = 4096
  /** L'audio dure 10 s au plus, avec 0,3 s de marge d'encodeur, et pèse 1 Mo au plus. */
  static readonly AUDIO_MAX_SECONDS = 10
  static readonly AUDIO_SLACK_SECONDS = 0.3
  static readonly AUDIO_MAX_MEGABYTES = 1
  static readonly THEMES: readonly string[] = [
    "ciel",
    "lagune",
    "menthe",
    "citron",
    "mangue",
    "corail",
    "hibiscus",
    "lavande",
    "indigo",
    "nuit",
  ]
  static readonly DEFAULT_THEME = "ciel"
  /** En ligne 30 jours après sa parution (en millisecondes). */
  static readonly DURATION = 30 * 86_400_000
  /** Annonces en ligne par auteur, au plus (un enseignant : par établissement). */
  static readonly LIVE_CAP = 3

  readonly id: number | null
  readonly publicId: string | null
  readonly authorId: number
  readonly title: string
  readonly body: string
  readonly audience: MessageAudience
  readonly schoolId: number | null
  readonly classroomIds: readonly number[]
  readonly illustration: string | null
  readonly status: MessageStatus
  readonly publishedAt: Date | null
  readonly endsAt: Date | null
  readonly editedAt: Date | null
  readonly withdrawnAt: Date | null
  readonly withdrawnById: number | null
  readonly theme: string
  readonly illustrationId: number | null
  readonly pushRequested: boolean

  constructor(fields: NewMessage) {
    this.id = fields.id ?? null
    this.publicId = fields.publicId ?? null
    this.authorId = fields.authorId
    this.title = fields.title
    this.body = fields.body
    this.audience = fields.audience
    this.schoolId = fields.schoolId ?? null
    this.classroomIds = fields.classroomIds ?? []
    this.illustration = fields.illustration
    this.status = fields.status
    this.publishedAt = fields.publishedAt ?? null
    this.endsAt = fields.endsAt ?? null
    this.editedAt = fields.editedAt ?? null
    this.withdrawnAt = fields.withdrawnAt ?? null
    this.withdrawnById = fields.withdrawnById ?? null
    this.theme = fields.theme ?? Message.DEFAULT_THEME
    this.illustrationId = fields.illustrationId ?? null
    this.pushRequested = fields.pushRequested ?? false
  }

  with(changes: Partial<MessageFields>): Message {
    return new Message({ ...this, ...changes })
  }

  /** Archivée ou retirée : ni modification, ni republication. */
  get isFrozen(): boolean {
    return this.status === "archived" || this.status === "withdrawn"
  }

  get isByClassrooms(): boolean {
    return this.audience === "classrooms"
  }

  /** Le plafond se compte par établissement pour les annonces d'un enseignant ; null : tout l'auteur. */
  get capSchoolId(): number | null {
    return Message.capSchoolId(this)
  }

  static capSchoolId({ audience, schoolId }: { audience: string | null; schoolId: number | null }): number | null {
    return audience === "classrooms" ? schoolId : null
  }

  /** Seule l'équipe prévient les élèves, et seulement par une annonce qui les vise. */
  static isPushAllowed({ authorRole, audience }: { authorRole: Role; audience: string | null }): boolean {
    return authorRole === "team" && audience !== null && Message.PUSH_AUDIENCES.includes(audience)
  }

  /** Officielle = écrite par une direction ; rien ne le stocke. */
  isOfficial({ authorRole }: { authorRole: Role | null }): boolean {
    return authorRole === "school_admin"
  }

  /**
   * Qui peut la retirer : l'équipe, toute annonce d'un autre auteur ; la direction, celles des enseignants de son
   * établissement. Le statut est l'affaire de la policy.
   */
  isModeratableBy(actor: Actor, { authorRole }: { authorRole: Role | null }): boolean {
    if (actor.role === "team") return this.authorId !== actor.userId
    return actor.role === "school_admin" && authorRole === "teacher" && this.schoolId === actor.schoolId
  }
}
