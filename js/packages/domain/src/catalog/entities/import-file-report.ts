import type { ImportError } from "./import-error.ts"

const STATUSES = ["pending", "read", "rejected"] as const
export type ImportFileStatus = (typeof STATUSES)[number]

/** Bilan d'un fichier dans un rapport : pas encore traité (pending), lu (ses éléments sont comptés) ou refusé (motif dans reason). */
export class ImportFileReport {
  static readonly STATUSES = STATUSES

  readonly name: string
  readonly byteSize: number
  readonly status: ImportFileStatus
  readonly reason: ImportError | null
  readonly imported: number
  readonly skipped: number
  readonly errors: number

  constructor(input: {
    name: string
    byteSize: number
    status?: string
    reason?: ImportError | null
    imported?: number
    skipped?: number
    errors?: number
  }) {
    const status = STATUSES.find((known) => known === (input.status ?? "pending"))
    if (status === undefined) throw new RangeError(`statut de fichier inconnu : ${JSON.stringify(input.status)}`)
    this.name = input.name
    this.byteSize = input.byteSize
    this.status = status
    this.reason = input.reason ?? null
    this.imported = input.imported ?? 0
    this.skipped = input.skipped ?? 0
    this.errors = input.errors ?? 0
  }

  get isRejected(): boolean {
    return this.status === "rejected"
  }

  /** Deux fichiers du même nom, pris dans deux dossiers, restent distincts : « cours.json », « cours.json (2) ». */
  static displayNames(names: readonly string[]): string[] {
    const seen = new Map<string, number>()
    return names.map((name) => {
      const rank = (seen.get(name) ?? 0) + 1
      seen.set(name, rank)
      return rank === 1 ? name : `${name} (${rank})`
    })
  }
}
