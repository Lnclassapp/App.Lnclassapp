import type { Result } from "../../shared/result.ts"
import type { ImportError } from "../entities/import-error.ts"
import type { ImportFileReport } from "../entities/import-file-report.ts"
import type { ImportReport } from "../entities/import-report.ts"

/** Libre et propre au type : les clés vont telles quelles en base (jsonb), jamais un secret. */
export type ImportDetails = Readonly<Record<string, unknown>>
export type ImportCounts = {
  readonly totalCount: number
  readonly importedCount: number
  readonly skippedCount: number
  readonly errorCount: number
}

/** Rapports d'import, d'un ou plusieurs fichiers, de la mise en file à la fin. */
export interface ImportReportRepositoryPort {
  /**
   * Rapport queued. checksumSha256 null sans fichier (génération des classes, ADR-0056) ; files : en attente, dans l'ordre d'envoi ;
   * details : ce que le lancement mémorise (ADR-0096). Refus : conflict { kind: ["already_running"] }.
   */
  create(input: {
    kind: string
    checksumSha256: string | null
    importedById: number
    at: Date
    files?: readonly ImportFileReport[]
    details?: ImportDetails
  }): Promise<Result<ImportReport>>
  /** Chargement automatique : un rapport rejeté d'emblée, sans fichier, jamais en cours (il ne bloque aucun import). */
  recordRejection(input: {
    kind: string
    checksumSha256: string
    importedById: number
    at: Date
    errors: readonly ImportError[]
  }): Promise<ImportReport>
  /** L'empreinte du dernier rapport de ce type terminé sans erreur dont le fichier s'appelle fileName : une leçon refusée sera retentée. */
  lastLoadedChecksum(input: { kind: string; fileName: string }): Promise<string | null>
  find(input: { id: number }): Promise<ImportReport | null>
  findByPublicId(input: { publicId: string }): Promise<ImportReport | null>
  /**
   * Passe failed les rapports validating ou importing sans signe de vie (updated_at, rafraîchi par claim, resume et advance) depuis
   * `before`, et les rapports queued créés avant `before`. Rend leur nombre.
   */
  failStale(input: { kind: string; before: Date; at: Date }): Promise<number>
  /**
   * ADR-0123 §9 : passe failed les rapports en cours (queued, validating, importing) du type, d'un seul fichier dont le nom commence par
   * `prefix`, quel que soit leur âge. Rend leurs public_id.
   */
  failRunningNamed(input: { kind: string; prefix: string; at: Date }): Promise<readonly string[]>
  /** UPDATE … SET status = 'validating' WHERE status = 'queued' ; false : déjà pris. */
  claim(input: { id: number; at: Date }): Promise<boolean>
  /** ADR-0096 : reprend un rapport validating ou importing (tâche tuée puis relancée), started_at = at. */
  resume(input: { id: number; at: Date }): Promise<boolean>
  /** Ne touche qu'un rapport encore en cours ; false : il ne l'est plus, l'appelant s'arrête. formatVersion absent : inchangé. */
  advance(input: { id: number; status: "validating" | "importing"; processedCount: number; formatVersion?: number }): Promise<boolean>
  /**
   * errors : tronqué à ImportKind.MAX_ERRORS ; files : fichiers traités, null (ou absent) pour garder ceux du rapport. Comme advance, ne
   * touche qu'un rapport encore en cours ; false : rien n'est écrit.
   */
  finish(input: {
    id: number
    status: "completed" | "rejected" | "failed"
    counts: ImportCounts
    details: ImportDetails
    errors: readonly ImportError[]
    at: Date
    files?: readonly ImportFileReport[] | null
  }): Promise<boolean>
}
