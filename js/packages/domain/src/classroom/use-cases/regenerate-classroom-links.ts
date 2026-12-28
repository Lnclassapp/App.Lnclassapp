import type { AuditMetadata } from "../../identity/ports/audit-log-port.ts"
import type { RegenerationCandidate } from "../../school/entities/regeneration-candidate.ts"
import {
  RegenerateInBulk,
  type RegenerateInBulkDependencies,
  type RegenerationBatchInput,
} from "../../school/use-cases/regenerate-in-bulk.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"

/** Régénère en masse les liens des classes actives d'une sélection d'établissements, sans jamais les écrire ailleurs (ADR-0096). */
export class RegenerateClassroomLinks extends RegenerateInBulk {
  readonly #classrooms: ClassroomRepositoryPort

  constructor({ classrooms, ...deps }: RegenerateInBulkDependencies & { classrooms: ClassroomRepositoryPort }) {
    super(deps)
    this.#classrooms = classrooms
  }

  protected fetch(input: RegenerationBatchInput): Promise<readonly RegenerationCandidate[]> {
    return this.#classrooms.linkRegenerationBatch(input)
  }

  protected replace(input: { candidates: readonly RegenerationCandidate[]; at: Date; unchangedSince: Date }): Promise<readonly number[]> {
    const { candidates, at, unchangedSince } = input
    return this.#classrooms.rotateLinkTokens({ ids: candidates.map(({ id }) => id), at, unchangedSince })
  }

  /** Sujet : l'établissement de la classe, comme l'archivage d'une classe ; jamais le jeton (ADR-0096 §4.4). */
  protected auditEntry({ schoolId, publicId }: RegenerationCandidate): { subjectId: number; metadata: AuditMetadata } {
    return { subjectId: schoolId, metadata: { change: "classroom_link_changed", classroom_public_id: publicId } }
  }
}
