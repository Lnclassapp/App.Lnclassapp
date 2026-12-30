import { charLength, firstChars, type Hash, isHash, strip, toText } from "./ruby-text.ts"

export type StatementBlockReason =
  | "wrong_type"
  | "too_many"
  | "unknown_type"
  | "too_large"
  | "unknown_key"
  | "missing_key"
  | "blank"
  | "too_long"
  | "html_forbidden"
  | "url_forbidden"
  | "malformed_mark"
  | "unbalanced_math"
  | "invalid_value"
  | "wrong_size"

/** position : 1 pour le premier bloc, null quand l'erreur porte sur la liste entière. detail : la clé ou le type en cause. */
export type StatementBlockError = { readonly position: number | null; readonly reason: StatementBlockReason; readonly detail: string }
type Found = Pick<StatementBlockError, "reason" | "detail">

const BOX_TONES: readonly unknown[] = ["property", "remember", "method"]
const SIZE_MAX = 1024 * 1024
const PARAGRAPHS_MAX = 10
const ROWS_MAX = 30
const COLUMNS_MAX = 8
const TEXT_MAX = 2000
const SHORT_MAX = 200
// Aucun lien sortant ni ressource distante. « (MN) // (BC) » s'écrit librement : seul « :// » est un schéma.
const URL = /:\/\/|www\.|mailto:|javascript:|data:/i

/** Valide le sujet en blocs d'un exercice (paragraph, box, table ; dix au plus), lu comme un fichier hostile (ADR-0115, menace I9). */
export const StatementBlocks = {
  TYPES: ["paragraph", "box", "table"] as readonly string[],
  MAX: 10,

  /** null ou [] : pas de sujet en blocs. */
  errors(blocks: unknown): StatementBlockError[] {
    if (blocks == null) return []
    if (!Array.isArray(blocks) || !blocks.every(isHash)) return [whole("wrong_type", "statement_blocks")]
    if (blocks.length > StatementBlocks.MAX) return [whole("too_many", "statement_blocks")]

    const unknown = blocks.flatMap(({ type }, index): StatementBlockError[] =>
      isKnownType(type) ? [] : [{ position: index + 1, reason: "unknown_type", detail: firstChars(toText(type), 40) }],
    )
    if (unknown.length > 0) return unknown

    const size = serializedSize(blocks)
    if (size === null) return [whole("wrong_type", "json")]
    if (size > SIZE_MAX) return [whole("too_large", "statement_blocks")]
    return blocks.flatMap((block, index) => blockErrors(block).map((found) => ({ position: index + 1, ...found })))
  },
}

const isKnownType = (type: unknown): boolean => typeof type === "string" && StatementBlocks.TYPES.includes(type)
const whole = (reason: StatementBlockReason, detail: string): StatementBlockError => ({ position: null, reason, detail })
const found = (reason: StatementBlockReason, detail: string): Found => ({ reason, detail })

/** En octets ; null pour ce qu'un JSON ne sait pas écrire (nombre infini, texte mal codé). */
const serializedSize = (blocks: readonly Hash[]): number | null => {
  let isBroken = false
  const json = JSON.stringify(blocks, (key, value: unknown) => {
    const isWritable = typeof value === "number" ? Number.isFinite(value) : typeof value !== "string" || value.isWellFormed()
    if (!isWritable || !key.isWellFormed()) isBroken = true
    return value
  })
  return isBroken ? null : new TextEncoder().encode(json).length
}

const blockErrors = (block: Hash): Found[] => {
  if (block.type === "paragraph") return [...keyErrors(block, ["type", "text"]), ...textErrors(block.text, "text")]
  return block.type === "box" ? boxErrors(block) : tableErrors(block)
}

const boxErrors = (block: Hash): Found[] => [
  ...keyErrors(block, ["type", "label", "paragraphs"], ["tone"]),
  ...(Object.hasOwn(block, "tone") && !BOX_TONES.includes(block.tone) ? [found("invalid_value", "tone")] : []),
  ...textErrors(block.label, "label", { max: SHORT_MAX }),
  ...listErrors(block.paragraphs, "paragraphs", PARAGRAPHS_MAX, (item) => textErrors(item, "paragraphs")),
]

const tableErrors = (block: Hash): Found[] => {
  const { headers } = block
  const columns = Array.isArray(headers) && headers.length > 0 && headers.length <= COLUMNS_MAX ? headers.length : null
  return [
    ...keyErrors(block, ["type", "headers", "rows"], ["caption"]),
    ...(Object.hasOwn(block, "caption") ? textErrors(block.caption, "caption", { max: SHORT_MAX }) : []),
    ...listErrors(headers, "headers", COLUMNS_MAX, (item) => textErrors(item, "headers", { max: SHORT_MAX })),
    ...listErrors(block.rows, "rows", ROWS_MAX, (row) => rowErrors(row, columns)),
  ]
}

/** columns : null si l'en-tête est déjà refusé. Une case peut être vide. */
const rowErrors = (row: unknown, columns: number | null): Found[] => {
  const cells = listErrors(row, "rows", COLUMNS_MAX, (item) => textErrors(item, "rows", { isBlankAllowed: true }))
  const isMisfit = columns !== null && Array.isArray(row) && row.length > 0 && row.length <= COLUMNS_MAX && row.length !== columns
  return isMisfit ? [...cells, found("wrong_size", "rows")] : cells
}

const keyErrors = (block: Hash, required: readonly string[], optional: readonly string[] = []): Found[] => [
  ...Object.keys(block)
    .filter((key) => !required.includes(key) && !optional.includes(key))
    .map((key) => found("unknown_key", key)),
  ...required.filter((key) => !Object.hasOwn(block, key)).map((key) => found("missing_key", key)),
]

const listErrors = (value: unknown, key: string, max: number, errorsOf: (item: unknown) => Found[]): Found[] => {
  if (!Array.isArray(value)) return [found("wrong_type", key)]
  if (value.length === 0) return [found("blank", key)]
  return value.length > max ? [found("too_many", key)] : value.flatMap(errorsOf)
}

/** Une chaîne bornée, sans HTML ni lien ; les formules `$…$` doivent être équilibrées. */
const textErrors = (value: unknown, key: string, { max = TEXT_MAX, isBlankAllowed = false } = {}): Found[] => {
  if (typeof value !== "string") return [found("wrong_type", key)]
  if (!isBlankAllowed && strip(value) === "") return [found("blank", key)]
  if (charLength(value) > max) return [found("too_long", key)]
  if (value.includes("<")) return [found("html_forbidden", key)]
  if (URL.test(value)) return [found("url_forbidden", key)]
  if (value.includes("[[") || value.includes("]]")) return [found("malformed_mark", key)]
  return value.replaceAll("\\$", "").split("$").length % 2 === 0 ? [found("unbalanced_math", key)] : []
}
