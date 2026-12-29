import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import type { ImportReasonModel, ImportRowModel } from "#contracts/teams/imports.ts"
import common from "#i18n/generated/shared/common.ts"
import generations from "#i18n/generated/teams/classroom_generations.ts"
import regenerations from "#i18n/generated/teams/code_regenerations.ts"
import courseTree from "#i18n/generated/teams/import_course_tree.ts"
import schools from "#i18n/generated/teams/import_schools.ts"
import imports from "#i18n/generated/teams/imports.ts"
import { type Args, lookup, type Messages, scope, translate } from "#i18n/index.ts"
import type { BadgeTone } from "#web/components/badge.tsx"

const t = scope(imports, "teams.imports")
const kinds = scope(common, "import_kinds")

const STATUS_TONES: Readonly<Record<string, BadgeTone>> = {
  queued: "neutral",
  validating: "info",
  importing: "info",
  completed: "success",
  rejected: "error",
  failed: "error",
}
export const importStatusTone = (status: string): BadgeTone => STATUS_TONES[status] ?? "neutral"

export const importKindName = (kind: string): string => kinds.dynamic(`.${kind}`)
export const isRegeneration = (kind: string): boolean => (ImportKind.CODE_REGENERATIONS as readonly string[]).includes(kind)

// Rails réunit sous teams.imports les textes de plusieurs fichiers : chaque type de rapport a le sien.
const SOURCES: readonly Messages[] = [imports, generations, regenerations, courseTree, schools]
function maybe(key: string, args?: Args): string | null {
  for (const source of SOURCES) {
    const text = translate(source, `teams.imports.${key}`, args)
    if (text !== null) return text
  }
  return null
}

/** Le texte du suivi propre au type du rapport (génération, régénération), sinon celui des imports. */
export function reportText(kind: string, key: string, args?: Args): string {
  const text = maybe(`status.by_kind.${kind}.${key}`, args) ?? maybe(`status.${key}`, args)
  if (text === null) throw new Error(`i18n : texte absent teams.imports.status.${key}`)
  return text
}

/** Le nom d'un détail du rapport ; un détail sans texte se lit tel que Rails l'écrit : « levels_skipped » → « Levels skipped ». */
export const importDetailLabel = (key: string): string => maybe(`status.details.${key}`) ?? humanize(key)

const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
const humanize = (key: string): string => capitalized(key.replace(/^_+/, "").replace(/_id$/, "").replaceAll("_", " ").toLowerCase())

/**
 * Le motif d'une erreur, en une phrase : jamais le mot-clé brut du schéma, ni la règle brute d'une question.
 * Le fichier d'un autre type d'import nomme ce type, pour que l'équipe sache quel bouton utiliser.
 */
export function importErrorMessage({ code, params }: ImportReasonModel): string {
  switch (code) {
    case "format_mismatch":
      return formatMismatch(params)
    case "question_structure":
      return maybe(`question_rules.${params.rule}`) ?? t(".error_codes.question_structure")
    case "schema":
      return (params.keyword ? maybe(`schema_keywords.${params.keyword}`) : null) ?? t(".error_codes.schema")
    default:
      // Un code sans texte se lit comme en Rails, clé mise en mots : le rapport reste lisible.
      return maybe(`error_codes.${code}`, { ...ownPlaces(code), ...textArgs(params) }) ?? code.split("_").map(capitalized).join(" ")
  }
}

/** Un vieux rapport peut avoir perdu les valeurs d'un motif : comme en Rails, la phrase garde alors ses repères au lieu de planter. */
function ownPlaces(code: string): Args {
  const text = SOURCES.map((source) => lookup(source, `teams.imports.error_codes.${code}`)).find((found) => typeof found === "string")
  return Object.fromEntries(Array.from(String(text ?? "").matchAll(/%\{([^}]+)\}/g), ([place, name]) => [name, place]))
}

function formatMismatch(params: Record<string, unknown>): string {
  const args = textArgs(params)
  const [received, expected] = [kindOfFormat(params.received), kindOfFormat(params.expected)]
  if (received === null || expected === null) return t(".error_codes.format_mismatch", { ...args, expected: args.expected ?? "" })
  return t(".error_codes.format_of_other_kind", {
    ...args,
    received_kind: importKindName(received),
    expected_kind: importKindName(expected),
  })
}

const kindOfFormat = (format: unknown): string | null => [...ImportKind.ALL.values()].find((kind) => kind.format === format)?.kind ?? null

const textArgs = (params: Record<string, unknown>): Record<string, string | number> =>
  Object.fromEntries(
    Object.entries(params).map(([name, value]) => [name, typeof value === "number" ? value : value === null ? "" : String(value)]),
  )

/** « limites.json », « limites.json et 9 autres fichiers », ou le libellé d'un rapport sans fichier. */
export function importFilesLabel({ filename, fileCount }: Pick<ImportRowModel, "filename" | "fileCount">): string {
  if (filename === null) return generationText(".no_file")
  return fileCount <= 1 ? filename : t(".files_label", { first: filename, count: fileCount - 1 })
}
const generationText = scope(generations, "teams.imports.import_row")

const STARTED = "import:started"
/** Un import vient de partir depuis la fenêtre : la liste, dessous, le montre aussitôt en tête. */
export const announceImport = (row: ImportRowModel): void => {
  document.dispatchEvent(new CustomEvent(STARTED, { detail: row }))
}
export function onImportStarted(listener: (row: ImportRowModel) => void): () => void {
  const receive = (event: Event) => listener((event as CustomEvent<ImportRowModel>).detail)
  document.addEventListener(STARTED, receive)
  return () => document.removeEventListener(STARTED, receive)
}
