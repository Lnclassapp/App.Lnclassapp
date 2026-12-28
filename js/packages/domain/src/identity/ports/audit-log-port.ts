export type AuditMetadata = Readonly<Record<string, unknown>>

/** Un événement ; ses métadonnées gardent les clés de Rails (snake_case) et ne portent aucun secret. */
export type AuditEntry = {
  action: string
  actorId: number | null
  at: Date
  subjectType?: string | null
  subjectId?: number | null
  metadata?: AuditMetadata
}

/** Contrat du journal d'audit (ADR-0050, 0080, 0096). */
export interface AuditLogPort {
  /** Une action hors de AuditAction.ALL lève une erreur. → true */
  record(input: AuditEntry & { ip?: string | null }): Promise<boolean>
  /** Un seul INSERT, sans IP ; une action hors de AuditAction.ALL lève une erreur. → événements écrits */
  recordMany(input: { entries: readonly AuditEntry[] }): Promise<number>
  /** Vide l'IP des événements créés strictement avant `at`, par lots ; l'événement reste (ADR-0080). → événements traités */
  eraseIpsBefore(input: { at: Date; batchSize: number }): Promise<number>
}
