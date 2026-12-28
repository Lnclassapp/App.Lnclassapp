import { ImportContext } from "../../catalog/entities/import-context.ts"
import { ImportError, type ImportErrorCode, type ImportErrorParams } from "../../catalog/entities/import-error.ts"
import { ImportItem } from "../../catalog/entities/import-item.ts"
import { type Hash, isHash, strip, toText } from "../../catalog/entities/ruby-text.ts"
import type { TaxonomyLookup } from "../../catalog/entities/taxonomy-lookup.ts"
import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { Importer, ImportWritten } from "../../catalog/use-cases/importer.ts"
import type { ClassroomPlan } from "../../classroom/entities/classroom-plan.ts"
import { type ClassroomGeneration, DefaultClassroomPlan } from "../../classroom/entities/default-classroom-plan.ts"
import { SchoolYear } from "../../classroom/entities/school-year.ts"
import type { ClassroomPlanRepositoryPort } from "../../classroom/ports/classroom-plan-repository-port.ts"
import type { ClassroomRepositoryPort, GeneratedClassroomRow } from "../../classroom/ports/classroom-repository-port.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import { NaturalKey } from "../../shared/natural-key.ts"
import { newPublicId } from "../../shared/public-id.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { Drena } from "../entities/drena.ts"
import { NationalCode } from "../entities/national-code.ts"
import { parameterize, squish } from "../entities/ruby-text.ts"
import { School } from "../entities/school.ts"
import { SchoolCode } from "../entities/school-code.ts"
import { ManageSchoolPolicy } from "../policies/manage-school-policy.ts"
import type { DrenaRepositoryPort } from "../ports/drena-repository-port.ts"
import type { SchoolRepositoryPort, SchoolRow } from "../ports/school-repository-port.ts"

type Data = {
  /** La DRENA de l'enveloppe, si elle est donnée. */
  readonly drena: Drena | null
  readonly idsBySlug: ReadonlyMap<string, number>
  readonly lookup: TaxonomyLookup
  readonly plan: ClassroomPlan
  /** Complété par chaque élément retenu : un code repris plus bas dans le fichier est une erreur. */
  readonly nationalCodes: Set<string>
}
type SchoolPlan = {
  readonly school: Omit<SchoolRow, "schoolCode">
  readonly classrooms: ClassroomGeneration["rows"]
  readonly skipped: ClassroomGeneration["skipped"]
}

/**
 * Tout établissement importé reçoit le second cycle, quel que soit son nom ou la colonne « cycle » du fichier (ignorée) : la
 * direction ou l'équipe archive les classes en trop après coup.
 */
const CYCLE = "both"
/** Clé canonique → clés acceptées (celles de l'ancien comprises), la première présente l'emporte (ADR-0039). */
const ALIASES = {
  name: ["name", "nom"],
  sigle: ["sigle", "schoolsigle"],
  status: ["status", "schoolstatus", "statut"],
  type: ["type", "schooltype"],
  national_code: ["national_code"],
} as const
type Values = Readonly<Record<keyof typeof ALIASES, unknown>>
/** Valeur normalisée (NaturalKey) → type stocké. */
const SCHOOL_TYPES: ReadonlyMap<string, string> = new Map([
  ["public", "public"],
  ["privee", "private"],
  ["prive", "private"],
  ["private", "private"],
  ["mixte", "mixed"],
  ["mixed", "mixed"],
])
/** Attribut de l'entité → clé canonique où l'erreur est notée. La DRENA manquante est déjà signalée par drenaFor. */
const ERROR_KEYS: Readonly<Record<string, keyof typeof ALIASES>> = { name: "name", sigle: "sigle", status: "status", school_type: "type" }

type Dependencies = {
  drenas: DrenaRepositoryPort
  schools: SchoolRepositoryPort
  classrooms: ClassroomRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  /** Le barème, lu une fois à la préparation (ADR-0058). */
  classroomPlan: ClassroomPlanRepositoryPort
}

/** Import des établissements, chacun écrit avec son code et ses classes générées, 6ème à Tle (ADR-0039). */
export class ImportSchools implements Importer<Data, SchoolPlan> {
  static readonly KIND = "schools"
  /** Le moteur autorise l'auteur par le registre des types (ImportKind) ; c'est la même policy. */
  static readonly POLICY = ManageSchoolPolicy
  readonly #deps: Dependencies
  #takenSchoolCodes = new Set<string>()

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** La DRENA de l'enveloppe est facultative : chaque école peut porter la sienne. */
  async resolveTarget({ document }: { document: Hash }): Promise<Result<Drena | null>> {
    if (!Object.hasOwn(document, "drena")) return success(null)

    const drena = await this.#deps.drenas.findBySlug({ slug: slugOf(document.drena) })
    return drena === null ? failure("not_found") : success(drena)
  }

  /** Les codes d'établissement déjà pris sont gardés pour write, qui les complète lot après lot. */
  async prepare({ target }: { target: unknown }): Promise<ImportContext<Data>> {
    const { drenas, schools, taxonomy, classroomPlan } = this.#deps
    const idsBySlug = await drenas.idsBySlug()
    this.#takenSchoolCodes = await schools.takenSchoolCodes()
    const pairs = await schools.existingKeys({ drenaIds: [...idsBySlug.values()] })
    const data = {
      drena: target instanceof Drena ? target : null,
      idsBySlug,
      lookup: await taxonomy.lookup(),
      plan: await classroomPlan.plan(),
      nationalCodes: await schools.takenNationalCodes(),
    }
    return new ImportContext({ target, existingKeys: new Set(pairs.map((pair) => JSON.stringify(pair))), data })
  }

  async validateRoot(input: { root: unknown; path: string; context: ImportContext<Data> }): Promise<ImportItem<SchoolPlan>> {
    const { path, context } = input
    const root = isHash(input.root) ? input.root : {}
    const values = canonical(root)
    const drena = drenaFor(root, path, context.data)
    const school = buildSchool(values, drena.id)
    const { nationalCodes } = context.data
    const errors = [
      ...drena.errors,
      ...schoolErrors(school, values, path),
      ...nationalCodeErrors(values.national_code, path, nationalCodes),
    ]
    if (errors.length > 0) return new ImportItem({ path, errors })

    if (school.nationalCode) nationalCodes.add(school.nationalCode)
    const key = JSON.stringify([school.drenaId, NaturalKey.normalize(school.name)])
    return new ImportItem({ path, key, plan: planFor(school, context.data) })
  }

  /** Les écoles avec leur code, puis toutes les classes du lot, dans la transaction du moteur : un refus annule les deux. */
  async write({ items, at }: { items: readonly ImportItem<SchoolPlan>[]; at: Date }): Promise<ImportWritten> {
    const { schools, classrooms } = this.#deps
    const plans = items.flatMap(({ plan }) => plan ?? [])
    const inserted = await schools.insertMany({ rows: this.#withSchoolCodes(plans), at })
    const schoolIds = new Map(inserted.map(({ publicId, id }) => [publicId, id]))
    const schoolYear = SchoolYear.current(toCalendarDate(at))
    const rows = plans.flatMap(({ school, classrooms: generated }): GeneratedClassroomRow[] => {
      const schoolId = schoolIds.get(school.publicId)
      if (schoolId === undefined) throw new Error(`établissement non inséré : ${school.publicId}`)
      // Le jeton de lien de chaque classe est tiré par la base (ADR-0085 §4.1).
      return generated.map((row) => ({ ...row, schoolId, schoolYear, publicId: newPublicId() }))
    })
    return { imported: items.length, details: detailsOf(plans, await classrooms.insertGenerated({ rows, at })) }
  }

  /** Codes d'établissement uniques en base et dans tout l'import (ADR-0057). */
  #withSchoolCodes(plans: readonly SchoolPlan[]): SchoolRow[] {
    const codes = SchoolCode.generateUnique({ count: plans.length, taken: this.#takenSchoolCodes })
    return codes.flatMap((schoolCode, index) => {
      const plan = plans[index]
      return plan ? [{ ...plan.school, schoolCode }] : []
    })
  }
}

const slugOf = (value: unknown): string => parameterize(toText(value))
const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null)
const importError = (path: string, code: ImportErrorCode, params: ImportErrorParams = {}): ImportError =>
  new ImportError({ path, code, params })

function canonical(root: Hash): Values {
  const read = (key: keyof typeof ALIASES): unknown => {
    const present = ALIASES[key].find((alias) => Object.hasOwn(root, alias))
    return present === undefined ? null : root[present]
  }
  return { name: read("name"), sigle: read("sigle"), status: read("status"), type: read("type"), national_code: read("national_code") }
}

/** La DRENA de l'élément, sinon celle de l'enveloppe. */
function drenaFor(root: Hash, path: string, { drena, idsBySlug }: Data): { id: number | null; errors: readonly ImportError[] } {
  if (Object.hasOwn(root, "drena")) {
    const id = idsBySlug.get(slugOf(root.drena))
    if (id !== undefined) return { id, errors: [] }
    return { id: null, errors: [importError(`${path}.drena`, "unknown_drena", { value: root.drena })] }
  }
  return drena ? { id: drena.id, errors: [] } : { id: null, errors: [importError(`${path}.drena`, "unknown_drena")] }
}

const buildSchool = (values: Values, drenaId: number | null): School =>
  new School({
    publicId: newPublicId(),
    drenaId,
    name: textOrNull(values.name),
    sigle: textOrNull(values.sigle),
    schoolType: SCHOOL_TYPES.get(NaturalKey.normalize(toText(values.type))) ?? null,
    cycle: CYCLE,
    status: values.status == null ? "active" : squish(toText(values.status)).toLowerCase(),
    nationalCode: NationalCode.normalize(values.national_code),
  })

const schoolErrors = (school: School, values: Values, path: string): ImportError[] =>
  Object.entries(school.errors.toRecord()).flatMap(([attribute, entries]) => {
    const key = ERROR_KEYS[attribute]
    if (key === undefined) return []
    return entries.map((entry) => {
      if (typeof entry !== "string") return importError(`${path}.${key}`, "too_long", { max: entry.count })
      if (entry === "blank" || strip(toText(values[key])) === "") return importError(`${path}.${key}`, "blank")
      return importError(`${path}.${key}`, "invalid_value", { value: values[key] })
    })
  })

/** ADR-0063 : facultatif ; mal formé, ou déjà pris en base ou plus haut dans le fichier, l'élément est en erreur. */
function nationalCodeErrors(raw: unknown, path: string, taken: ReadonlySet<string>): ImportError[] {
  const code = NationalCode.normalize(raw)
  if (code === null) return []
  if (!NationalCode.isValid(code)) return [importError(`${path}.national_code`, "invalid_value", { value: raw })]
  return taken.has(code) ? [importError(`${path}.national_code`, "national_code_taken", { value: code })] : []
}

function planFor(school: School, { lookup, plan }: Data): SchoolPlan {
  const { publicId, drenaId, name, sigle, schoolType, cycle, status, nationalCode } = school
  const { rows, skipped } = DefaultClassroomPlan.rowsFor({ school, lookup, plan })
  return { school: { publicId, drenaId, name, sigle, schoolType, cycle, status, nationalCode }, classrooms: rows, skipped }
}

/** Les niveaux et séries sautés ne paraissent au rapport que s'il y en a. */
function detailsOf(plans: readonly SchoolPlan[], created: number): Record<string, number> {
  const levels = plans.reduce((sum, { skipped }) => sum + skipped.levels.length, 0)
  const series = plans.reduce((sum, { skipped }) => sum + skipped.series.length, 0)
  return { classrooms_created: created, ...(levels > 0 && { skipped_levels: levels }), ...(series > 0 && { skipped_series: series }) }
}
