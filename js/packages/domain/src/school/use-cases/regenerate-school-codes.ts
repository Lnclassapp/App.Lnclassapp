import type { AuditMetadata } from "../../identity/ports/audit-log-port.ts"
import type { RegenerationCandidate } from "../entities/regeneration-candidate.ts"
import { SchoolCode } from "../entities/school-code.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import { RegenerateInBulk, type RegenerateInBulkDependencies, type RegenerationBatchInput } from "./regenerate-in-bulk.ts"

/** Régénère en masse les codes d'établissement d'une sélection, sans jamais les écrire ailleurs (ADR-0057, 0096). */
export class RegenerateSchoolCodes extends RegenerateInBulk {
  readonly #schools: SchoolRepositoryPort
  #taken = new Set<string>()

  constructor({ schools, ...deps }: RegenerateInBulkDependencies & { schools: SchoolRepositoryPort }) {
    super(deps)
    this.#schools = schools
  }

  /** Les codes pris sont lus une fois ; chaque tirage complète l'ensemble (SchoolCode.generateUnique). */
  protected override async prepare(): Promise<void> {
    this.#taken = await this.#schools.takenSchoolCodes()
  }

  protected fetch({ selection, createdBefore, afterId, limit }: RegenerationBatchInput): Promise<readonly RegenerationCandidate[]> {
    return this.#schools.codeRegenerationBatch({ selection, createdBefore, afterId, limit })
  }

  protected replace(input: { candidates: readonly RegenerationCandidate[]; at: Date; unchangedSince: Date }): Promise<readonly number[]> {
    const { candidates, at, unchangedSince } = input
    const codes = SchoolCode.generateUnique({ count: candidates.length, taken: this.#taken })
    const rows = codes.flatMap((schoolCode, index) => {
      const candidate = candidates[index]
      return candidate ? [{ id: candidate.id, schoolCode }] : []
    })
    return this.#schools.replaceSchoolCodes({ rows, at, unchangedSince })
  }

  /** La forme de « Régénérer le code » un par un, sans le code (ADR-0096 §4.4). */
  protected auditEntry({ id, publicId }: RegenerationCandidate): { subjectId: number; metadata: AuditMetadata } {
    return { subjectId: id, metadata: { change: "code_regenerated", public_id: publicId } }
  }
}
