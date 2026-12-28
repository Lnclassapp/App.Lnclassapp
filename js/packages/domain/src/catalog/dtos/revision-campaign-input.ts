import { Errors } from "../../shared/errors.ts"
import { RevisionShortPath } from "../entities/revision-short-path.ts"
import { isBlank } from "../entities/ruby-text.ts"
import { WhatsappInvite } from "../entities/whatsapp-invite.ts"

type Field = string | null | undefined

/** Saisie de l'équipe pour une campagne : notion (slug), adresse courte (vide : la prochaine rN) et invitation WhatsApp. */
export class RevisionCampaignInput {
  static readonly modelKey = "dtos/catalog/revision_campaign_input"

  readonly notion: string | null
  readonly shortPath: string
  readonly whatsappUrl: string | null
  /** L'adresse retenue, null si elle n'est pas une invitation. */
  readonly invite: string | null
  readonly errors = new Errors()

  constructor(attributes: { notion?: Field; shortPath?: Field; whatsappUrl?: Field } = {}) {
    this.notion = attributes.notion ?? null
    this.shortPath = RevisionShortPath.normalize(attributes.shortPath ?? null)
    this.whatsappUrl = attributes.whatsappUrl ?? null
    this.invite = WhatsappInvite.normalize(this.whatsappUrl)

    const pathError = isBlank(this.shortPath) ? null : RevisionShortPath.error(this.shortPath)
    if (pathError !== null) this.errors.add("short_path", pathError)
    if (this.invite === null) this.errors.add("whatsapp_url", isBlank(this.whatsappUrl) ? "blank" : "invalid")
  }

  get isValid(): boolean {
    return this.errors.empty
  }
}
