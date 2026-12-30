const KINDS = ["study_room_report", "pending_teacher", "deletion_request"] as const
export type InboxItemKind = (typeof KINDS)[number]

/** Une ligne de « À traiter » de l'accueil de l'équipe ; reference : identifiant public de l'objet, account : libellé déjà affichable. */
export class InboxItem {
  static readonly KINDS = KINDS

  readonly kind: InboxItemKind
  readonly reference: string
  readonly account: string
  readonly since: Date

  constructor(fields: { kind: InboxItemKind; reference: string; account: string; since: Date }) {
    if (!KINDS.includes(fields.kind)) throw new Error(`sorte de ligne inconnue : ${fields.kind}`)
    this.kind = fields.kind
    this.reference = fields.reference
    this.account = fields.account
    this.since = fields.since
  }

  /** L'ancienneté fait l'ordre du jour. */
  static oldestFirst(items: readonly InboxItem[]): InboxItem[] {
    return items.toSorted((a, b) => a.since.getTime() - b.since.getTime())
  }

  /** Jours entiers d'attente, jamais négatifs. */
  ageDays(now: Date): number {
    return Math.max(Math.floor((now.getTime() - this.since.getTime()) / 86_400_000), 0)
  }
}
