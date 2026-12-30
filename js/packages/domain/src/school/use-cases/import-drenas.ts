import { ImportContext } from "../../catalog/entities/import-context.ts"
import { ImportError, type ImportErrorCode, type ImportErrorParams } from "../../catalog/entities/import-error.ts"
import { ImportItem } from "../../catalog/entities/import-item.ts"
import { isHash } from "../../catalog/entities/ruby-text.ts"
import type { Importer, ImportWritten } from "../../catalog/use-cases/importer.ts"
import { newPublicId } from "../../shared/public-id.ts"
import { type Result, success } from "../../shared/result.ts"
import { Drena } from "../entities/drena.ts"
import { ManageSchoolPolicy } from "../policies/manage-school-policy.ts"
import type { DrenaRepositoryPort, DrenaRow } from "../ports/drena-repository-port.ts"

type Data = { readonly takenNames: ReadonlySet<string> }

/** Import des DRENA : chaque ligne ne porte que son nom ; le slug drena-… en est tiré et sert de clé de doublon (ADR-0066). */
export class ImportDrenas implements Importer<Data, DrenaRow> {
  static readonly KIND = "drenas"
  /** Le moteur autorise l'auteur par le registre des types (ImportKind) ; c'est la même policy. */
  static readonly POLICY = ManageSchoolPolicy
  readonly #drenas: DrenaRepositoryPort

  constructor({ drenas }: { drenas: DrenaRepositoryPort }) {
    this.#drenas = drenas
  }

  /** Un import de DRENA n'a pas de cible. */
  async resolveTarget(): Promise<Result> {
    return success()
  }

  /** Clés de doublon : les slugs en base. Les noms pris servent à l'erreur taken. */
  async prepare({ target }: { target: unknown }): Promise<ImportContext<Data>> {
    const existingKeys = new Set((await this.#drenas.idsBySlug()).keys())
    return new ImportContext({ target, existingKeys, data: { takenNames: await this.#drenas.takenNames() } })
  }

  /** Une ligne dont le slug existe déjà est un doublon, que le moteur ignore : elle n'est jamais en erreur taken. */
  async validateRoot(input: { root: unknown; path: string; context: ImportContext<Data> }): Promise<ImportItem<DrenaRow>> {
    const { root, path, context } = input
    const name = isHash(root) ? root.name : null
    const drena = new Drena({ name: typeof name === "string" ? name : null })
    const slug = Drena.slugFor(drena.name)
    const refusal = nameError(drena, slug, context)
    if (refusal) return new ImportItem({ path, errors: [new ImportError({ path: `${path}.name`, ...refusal })] })

    return new ImportItem({ path, key: slug, plan: slug === null ? null : { publicId: newPublicId(), name: drena.name, slug } })
  }

  async write({ items, at }: { items: readonly ImportItem<DrenaRow>[]; at: Date }): Promise<ImportWritten> {
    const rows = items.flatMap(({ plan }) => plan ?? [])
    return { imported: await this.#drenas.insertMany({ rows, at }), details: {} }
  }
}

/** Une seule erreur par nom, la plus fondamentale. */
function nameError(
  drena: Drena,
  slug: string | null,
  { existingKeys, data }: ImportContext<Data>,
): { code: ImportErrorCode; params?: ImportErrorParams } | null {
  const [entry] = drena.errors.toRecord().name ?? []
  if (entry === "blank") return { code: "blank" }
  if (entry !== undefined) return { code: "too_long", params: { max: Drena.NAME_MAX } }
  if (slug === null) return { code: "no_latin_character", params: { value: drena.name } }
  if (!existingKeys.has(slug) && data.takenNames.has(drena.name)) return { code: "taken", params: { value: drena.name } }
  return null
}
