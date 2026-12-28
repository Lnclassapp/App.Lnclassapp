export type RevisionCampaignStatus = "draft" | "active" | "closed"

type Attributes = {
  readonly id: number
  readonly publicId: string
  readonly shortPath: string
  readonly status: RevisionCampaignStatus
  readonly publishedAt: Date | null
  readonly essentialId: number | null
  readonly notionName: string | null
  readonly courseName: string | null
  readonly levelName: string | null
  readonly available: boolean
  readonly destinationId: string | null
  readonly destinationUrl: string | null
}

/** Campagne de fiche invitée. available : la notion et sa leçon sont publiées ; destinationId et destinationUrl : le groupe WhatsApp servi. */
export class RevisionCampaign implements Attributes {
  readonly id: number
  readonly publicId: string
  readonly shortPath: string
  readonly status: RevisionCampaignStatus
  readonly publishedAt: Date | null
  readonly essentialId: number | null
  readonly notionName: string | null
  readonly courseName: string | null
  readonly levelName: string | null
  readonly available: boolean
  readonly destinationId: string | null
  readonly destinationUrl: string | null

  constructor(input: Attributes) {
    this.id = input.id
    this.publicId = input.publicId
    this.shortPath = input.shortPath
    this.status = input.status
    this.publishedAt = input.publishedAt
    this.essentialId = input.essentialId
    this.notionName = input.notionName
    this.courseName = input.courseName
    this.levelName = input.levelName
    this.available = input.available
    this.destinationId = input.destinationId
    this.destinationUrl = input.destinationUrl
  }

  get isActive(): boolean {
    return this.status === "active"
  }

  get isDraft(): boolean {
    return this.status === "draft"
  }

  /** Une adresse publiée une fois reste celle de la campagne. */
  get isPathEditable(): boolean {
    return this.publishedAt === null
  }

  /** Ouverte au public : ouverte par l'équipe, sa notion et sa leçon publiées. */
  get isOpenToGuests(): boolean {
    return this.isActive && this.available
  }
}
