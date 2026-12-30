/**
 * Ce que l'adaptateur prépare une fois. existingKeys : clés de doublon en base (une clé à plusieurs valeurs y est un texte, voir ImportItem) ;
 * data : référentiels propres à l'adaptateur (lookup, slugs pris…).
 */
export class ImportContext<Data extends object = Record<string, unknown>, Target = unknown> {
  readonly target: Target
  readonly existingKeys: ReadonlySet<string>
  readonly data: Data

  constructor(input: { target: Target; existingKeys: ReadonlySet<string>; data: Data }) {
    this.target = input.target
    this.existingKeys = input.existingKeys
    this.data = input.data
  }

  with<Next extends object>(changes: { data: Next }): ImportContext<Next, Target> {
    return new ImportContext({ target: this.target, existingKeys: this.existingKeys, data: changes.data })
  }
}
