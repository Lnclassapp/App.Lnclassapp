// Les données de reference/, transformées pour ce serveur et pour ce jour : dates décalées, accès et identifiants neufs.
// Aucune requête ici : prepare.ts écrit le résultat. Le même appel fait deux fois ne donne jamais les mêmes accès.
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { ActivationCode } from "@lnclass/domain/billing/entities/activation-code"
import { InviteCode } from "@lnclass/domain/classroom/entities/invite-code"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { SchoolCode } from "@lnclass/domain/school/entities/school-code"
import { addDays, toCalendarDate, weekday } from "@lnclass/domain/shared/calendar-date"
import { base58, newPublicId } from "@lnclass/domain/shared/public-id"
import { activeRecordEncryption } from "@lnclass/rails-compat"
import { config } from "#server/config.ts"
import { digestPin } from "#server/infrastructure/identity/repositories/pin-digest.ts"
import { attachableSgid } from "#server/infrastructure/shared/global-id.ts"
import {
  DATES_IN_TEXT,
  DRAWN,
  DRAWN_COLUMNS,
  type DrawnKind,
  includes,
  MONDAYS,
  PAST_INSTANT,
  REFERENCE_INSTANT,
  type Row,
  SCHOOL_YEAR_DATES,
  SIGNED_ID,
} from "./rules.ts"

const SOURCE = join(import.meta.dirname, "reference")
const DAY_MS = 86_400_000
const LAST_INSTANT = REFERENCE_INSTANT.slice(0, -1)
const PUBLIC_ID = /(?<![0-9A-Za-z])[0-9A-Za-z]{14}(?![0-9A-Za-z])/g
const UUID = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g
const DATE = /\d{4}-\d{2}-\d{2}/

export type Table = { readonly name: string; readonly rows: Row[] }
export type JoinedFile = { readonly key: string; readonly bytes: Buffer }

/** Les lignes du fichier de données, table par table. */
export const readTables = (): Table[] => {
  const lines = readFileSync(join(SOURCE, "data.jsonl"), "utf8").trimEnd().split("\n")
  const rows = lines.map((line): Row & { table: string } => JSON.parse(line))
  return [...Map.groupBy(rows, ({ table }) => table)].map(([name, group]) => ({
    name,
    rows: group.map(({ table: _, ...row }) => row),
  }))
}

/** Le même jour, à l'heure de la référence : jamais plus tard que maintenant, donc le passé reste passé. */
export const shiftedDays = (now: Date): number => Math.floor((now.getTime() - Date.parse(REFERENCE_INSTANT)) / DAY_MS)

export async function transform(tables: Table[], now: Date): Promise<{ tables: Table[]; files: JoinedFile[] }> {
  const days = shiftedDays(now)
  const years = firstYear(toCalendarDate(now)) - firstYear(REFERENCE_INSTANT.slice(0, 10))
  const names = freshNames(tables)
  const draw = await drawer()
  const files: JoinedFile[] = []

  const text = (column: string, written: string): string => {
    const value = PAST_INSTANT.test(column) && written > LAST_INSTANT ? LAST_INSTANT : written
    if (includes(SCHOOL_YEAR_DATES, column)) return moveYears(value, years)
    if (column === "classrooms.school_year") return value.replace(/\d{4}/g, (year) => String(Number(year) + years))
    if (includes(MONDAYS, column)) return mondayOf(addDays(value, days))
    const isDate = /^\d{4}-\d{2}-\d{2}(?:T[\d:.]+)?$/.test(value)
    const moved = isDate || includes(DATES_IN_TEXT, column) ? value.replace(DATE, (date) => addDays(date, days)) : value
    return moved
      .replace(SIGNED_ID, (_, model: string, id: string) => attachableSgid({ model, id: Number(id) }))
      .replace(PUBLIC_ID, (id) => names.get(id) ?? id)
      .replace(UUID, (id) => names.get(id) ?? id)
  }
  const deep = (column: string, value: unknown): unknown => {
    if (value === DRAWN) return draw(column)
    if (typeof value === "string") return text(column, value)
    if (Array.isArray(value)) return value.map((item) => deep(column, item))
    if (typeof value !== "object" || value === null) return value
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [names.get(key) ?? key, deep(column, item)]))
  }

  const transformed = tables.map(({ name, rows }) => ({
    name,
    rows: rows.map((row) => {
      const next = Object.fromEntries(Object.entries(row).map(([column, value]) => [column, deep(`${name}.${column}`, value)]))
      if (name !== "active_storage_blobs") return next
      const key = Array.from({ length: 28 }, () => randomInt(36).toString(36)).join("")
      files.push({ key, bytes: readFileSync(join(SOURCE, "files", String(row.key))) })
      return { ...next, key, service_name: config().storage.service }
    }),
  }))
  return { tables: transformed, files }
}

const firstYear = (date: string): number => Number(SchoolYear.current(date).slice(0, 4))
const moveYears = (date: string, years: number): string => `${Number(date.slice(0, 4)) + years}${date.slice(4)}`
const mondayOf = (date: string): string => addDays(date, -((weekday(date) + 6) % 7))

/** Les identifiants publics de la référence se devinent (la recette les donne) : chacun est remplacé, partout où il est cité. */
function freshNames(tables: Table[]): Map<string, string> {
  const names = new Map<string, string>()
  for (const { rows } of tables)
    for (const row of rows)
      for (const [column, value] of Object.entries(row)) {
        if (typeof value !== "string") continue
        if (column.endsWith("public_id") && !names.has(value)) names.set(value, newPublicId())
        if (column.endsWith("visitor_id") && !names.has(value)) names.set(value, randomUUID())
      }
  return names
}

/**
 * Un numéro fictif, au format de l'application. Les 0100000xxx restent à la référence : aucun ne peut revenir.
 * L'application n'accepte que 01, 05 et 07, tous mobiles : aucun préfixe hors plan n'y passe. « 01 00 » ne vient d'aucun ancien numéro
 * connu (la bascule de 2021 a mis 01, 05 ou 07 devant les anciens), mais rien ne garantit qu'il reste libre : n'y envoyez rien.
 */
export function phones(): () => string {
  const taken = new Set<string>()
  return () => {
    let phone = ""
    while (!phone || taken.has(phone)) phone = `01000${randomInt(10_000, 100_000)}`
    taken.add(phone)
    return phone
  }
}

/** Rend la fonction qui tire la valeur d'une colonne. */
async function drawer(): Promise<(column: string) => string> {
  const phone = phones()
  const schoolCodes = new Set<string>()
  const cards = activeRecordEncryption(config().encryption).deterministic
  // Aucun code ne correspond à cette empreinte : base58(32) n'est pas un code à quatre chiffres. accesses.ts ouvre ensuite quelques comptes.
  const closed = await digestPin(base58(32))
  const kinds: Record<DrawnKind, () => string> = {
    phone,
    digest: () => createHash("sha256").update(randomBytes(32)).digest("hex"),
    pin: () => closed,
    schoolCode: () => SchoolCode.generateUnique({ count: 1, taken: schoolCodes })[0] ?? "",
    inviteCode: () => InviteCode.generate(),
    cardCode: () => cards.encrypt(ActivationCode.generate()),
  }
  return (column) => {
    for (const kind of Object.keys(kinds) as DrawnKind[]) if (includes(DRAWN_COLUMNS[kind], column)) return kinds[kind]()
    throw new Error(`${column} : rien ne dit comment tirer cette valeur`)
  }
}
