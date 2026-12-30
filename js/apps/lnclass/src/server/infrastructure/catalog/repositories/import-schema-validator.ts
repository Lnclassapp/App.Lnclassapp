import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImportError } from "@lnclass/domain/catalog/entities/import-error"
import type { ImportSchemaPort } from "@lnclass/domain/catalog/ports/import-schema-port"
import { type ErrorObject, Ajv2020 as Validator } from "ajv/dist/2020.js"
import { RAILS_ROOT } from "./rails-root.ts"

/** L'ordre dans lequel json_schemer (Rails) contrôle un même emplacement ; le contenu d'un objet ou d'une liste passe avant. */
const KEYWORDS = ["type", "enum", "const", "multipleOf", "maximum", "minimum", "maxLength", "minLength", "pattern", "maxItems", "minItems"]
const rankOf = ({ keyword }: SchemaError): number => (KEYWORDS.indexOf(keyword) + KEYWORDS.length + 1) % (KEYWORDS.length + 1)

type SchemaError = {
  readonly keyword: string
  readonly segments: readonly string[]
  readonly name: string
  readonly missing: string | null
}

/** Contrôle un document contre config/schemas/<format>.v<version>.json : mêmes chemins, mêmes motifs, même ordre que Rails. */
export class ImportSchemaValidator implements ImportSchemaPort {
  readonly root: string
  readonly #ajv = new Validator({ allErrors: true, strict: false, strictNumbers: false, validateFormats: false, verbose: true })
  readonly #schemas = new Map<string, Awaited<ReturnType<Validator["compileAsync"]>>>()

  /** root : dossier des schémas, injectable pour les tests. */
  constructor({ root = join(RAILS_ROOT, "config/schemas") }: { root?: string } = {}) {
    this.root = root
  }

  async validate({ format, version, document }: { format: string; version: number; document: unknown }): Promise<ImportError[]> {
    const isValid = await this.#schemaFor(`${format}.v${version}.json`)
    if (isValid(document)) return []
    return inRubyOrder((isValid.errors ?? []).filter(isKept).map(readError), 0).map(importErrorOf)
  }

  /** « /schools/12/type » → « schools[12].type » ; la racine du document est « $ ». */
  static jsonPath(pointer: string): string {
    return pathOf(pointer.split("/").slice(1))
  }

  async #schemaFor(file: string) {
    const known = this.#schemas.get(file)
    if (known) return known
    const schema = this.#ajv.compile(JSON.parse(await readFile(join(this.root, file), "utf8")))
    this.#schemas.set(file, schema)
    return schema
  }
}

/** Le résumé qu'ajv ajoute après les erreurs de « then » n'en est pas une ; son « multipleOf » se trompe au-delà de 10^21. */
const isKept = ({ keyword, params, data }: ErrorObject): boolean =>
  keyword !== "if" && !(keyword === "multipleOf" && Number.isInteger(Number(data) / Number(params.multipleOf)))

function readError({ keyword, instancePath, params }: ErrorObject): SchemaError {
  const segments = instancePath.split("/").slice(1)
  // Une clé en trop est notée à son propre chemin, refusée par le schéma « false » ; un type seul est nommé, une liste de types ne l'est pas.
  if (keyword === "additionalProperties")
    return { keyword, segments: [...segments, escaped(String(params.additionalProperty))], name: "schema", missing: null }
  const name = keyword === "type" && typeof params.type === "string" ? params.type : keyword
  return { keyword, segments, name, missing: keyword === "required" ? String(params.missingProperty) : null }
}

/** D'abord les enfants (clés du schéma dans leur ordre, éléments par rang, puis clés en trop), ensuite les règles de l'objet lui-même. */
function inRubyOrder(errors: readonly SchemaError[], depth: number): SchemaError[] {
  const own = errors.filter((error) => error.segments.length === depth)
  const below = errors.filter((error) => error.segments.length > depth)
  const isExtra = (error: SchemaError): boolean => error.keyword === "additionalProperties" && error.segments.length === depth + 1
  const children = Map.groupBy([...below.filter((error) => !isExtra(error)), ...below.filter(isExtra)], (error) => error.segments[depth])
  return [...[...children.values()].flatMap((group) => inRubyOrder(group, depth + 1)), ...own.toSorted((a, b) => rankOf(a) - rankOf(b))]
}

/** Une clé obligatoire absente est notée au chemin de la clé, pas à celui de son objet. */
function importErrorOf({ segments, name, missing }: SchemaError): ImportError {
  const path = pathOf(segments)
  const place = missing === null ? path : path === "$" ? missing : `${path}.${missing}`
  return new ImportError({ path: place, code: "schema", params: { keyword: name } })
}

const escaped = (key: string): string => key.replaceAll("~", "~0").replaceAll("/", "~1")

/** Une clé vide en fin de chemin ne laisse pas de trace, comme split de Ruby. */
function pathOf(segments: readonly string[]): string {
  const last = segments.findLastIndex((segment) => segment !== "")
  const path = segments
    .slice(0, last + 1)
    .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"))
    .map((segment) => (/^\d+$/.test(segment) ? `[${segment}]` : `.${segment}`))
    .join("")
  return path === "" ? "$" : path.replace(/^\./, "")
}
