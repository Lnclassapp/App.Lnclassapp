import type { Result } from "../../shared/result.ts"
import type { RelayPoint } from "../entities/relay-point.ts"

/** Points relais et leurs écoles. */
export interface RelayPointRepositoryPort {
  /** Triés par nom. */
  list(): Promise<RelayPoint[]>
  find(input: { publicId: string }): Promise<RelayPoint | null>
  /** Crée (sans id) ou met à jour (avec id) le point relais et remplace ses écoles. */
  save(input: { relayPoint: RelayPoint; schoolIds: readonly number[] }): Promise<Result<RelayPoint>>
  /** Points relais actifs qui desservent l'école. */
  forSchool(input: { schoolId: number }): Promise<RelayPoint[]>
}
