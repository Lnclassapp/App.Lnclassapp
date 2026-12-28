/** Ressource assignable à une classe : un exercice seul (clé = public_id). ADR-0072 §4.1 : cours et fiches ne s'assignent plus. */
export class Assignable {
  static readonly TYPES: readonly string[] = ["Exercise"]

  readonly type: string
  readonly id: number
  readonly key: string
  readonly name: string | null

  constructor({ type, id, key, name = null }: { type: string; id: number; key: string; name?: string | null }) {
    if (!Assignable.TYPES.includes(type)) throw new Error(`type assignable inconnu : ${type}`)
    this.type = type
    this.id = id
    this.key = key
    this.name = name
  }
}
