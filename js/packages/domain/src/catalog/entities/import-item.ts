import type { ImportError } from "./import-error.ts"

/**
 * Verdict d'un élément racine. key : clé de doublon normalisée, en texte (JSON.stringify pour une clé à plusieurs valeurs : un Set de
 * JavaScript compare une liste par identité) ; plan : ce que l'adaptateur écrira, opaque pour le moteur.
 */
export class ImportItem<Plan = unknown> {
  readonly path: string
  readonly key: string | null
  readonly plan: Plan | null
  readonly errors: readonly ImportError[]

  constructor(input: { path: string; key?: string | null; plan?: Plan | null; errors?: readonly ImportError[] }) {
    this.path = input.path
    this.key = input.key ?? null
    this.plan = input.plan ?? null
    this.errors = input.errors ?? []
  }

  get isValid(): boolean {
    return this.errors.length === 0
  }

  with(changes: { errors: readonly ImportError[] }): ImportItem<Plan> {
    return new ImportItem({ path: this.path, key: this.key, plan: this.plan, errors: changes.errors })
  }
}
