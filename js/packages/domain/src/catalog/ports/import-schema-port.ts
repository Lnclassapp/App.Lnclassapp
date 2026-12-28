import type { ImportError } from "../entities/import-error.ts"

/** Contrôle d'un document par le schéma config/schemas/<format>.v<version>.json. */
export interface ImportSchemaPort {
  /** Erreurs de code « schema », avec leur chemin JSON. */
  validate(input: { format: string; version: number; document: Readonly<Record<string, unknown>> }): Promise<readonly ImportError[]>
}
