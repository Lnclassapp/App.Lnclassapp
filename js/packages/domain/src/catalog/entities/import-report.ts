import type { ImportError } from "./import-error.ts"
import type { ImportFileReport } from "./import-file-report.ts"

const RUNNING = ["queued", "validating", "importing"] as const
const STATUSES = [...RUNNING, "completed", "rejected", "failed"] as const
export type ImportStatus = (typeof STATUSES)[number]

type Attributes = {
  readonly id: number
  readonly publicId: string
  readonly kind: string
  readonly status: ImportStatus
  readonly formatVersion: number | null
  readonly totalCount: number
  readonly importedCount: number
  readonly skippedCount: number
  readonly errorCount: number
  readonly processedCount: number
  readonly details: Readonly<Record<string, unknown>>
  readonly importErrors: readonly ImportError[]
  readonly importedById: number | null
  readonly startedAt: Date | null
  readonly finishedAt: Date | null
}

/**
 * Rapport persisté d'un import. totalCount = importedCount + skippedCount + errorCount ; importErrors : 1 000 au plus ; files : dans l'ordre
 * d'envoi, vide pour un rapport sans fichier ; createdAt : le lancement (ADR-0096 : une régénération saute ce qui a changé depuis).
 */
export class ImportReport implements Attributes {
  static readonly RUNNING: readonly ImportStatus[] = RUNNING
  static readonly STATUSES: readonly ImportStatus[] = STATUSES

  readonly id: number
  readonly publicId: string
  readonly kind: string
  readonly status: ImportStatus
  readonly formatVersion: number | null
  readonly totalCount: number
  readonly importedCount: number
  readonly skippedCount: number
  readonly errorCount: number
  readonly processedCount: number
  readonly details: Readonly<Record<string, unknown>>
  readonly importErrors: readonly ImportError[]
  readonly importedById: number | null
  readonly startedAt: Date | null
  readonly finishedAt: Date | null
  readonly files: readonly ImportFileReport[]
  readonly createdAt: Date | null

  constructor(input: Attributes & { files?: readonly ImportFileReport[]; createdAt?: Date | null }) {
    this.id = input.id
    this.publicId = input.publicId
    this.kind = input.kind
    this.status = input.status
    this.formatVersion = input.formatVersion
    this.totalCount = input.totalCount
    this.importedCount = input.importedCount
    this.skippedCount = input.skippedCount
    this.errorCount = input.errorCount
    this.processedCount = input.processedCount
    this.details = input.details
    this.importErrors = input.importErrors
    this.importedById = input.importedById
    this.startedAt = input.startedAt
    this.finishedAt = input.finishedAt
    this.files = input.files ?? []
    this.createdAt = input.createdAt ?? null
  }

  get isRunning(): boolean {
    return ImportReport.RUNNING.includes(this.status)
  }
}
