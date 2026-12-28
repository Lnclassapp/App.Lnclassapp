import { LevelShortName } from "@lnclass/domain/classroom/entities/level-short-name"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { l, scope } from "#i18n/index.ts"
import type { IconName } from "#web/components/icon.tsx"
import { today } from "#web/lib/due-date.ts"

const t = scope(teacherHomes, "classroom.teacher_homes.today.chase")

/** 8 pastilles au plus, toutes comptées : « Révisions », « Inviter » et « Plus » en font partie. */
const LEVEL_PASTILLES_LIMIT = 8
/** Une icône par niveau, lue dans le début de son slug (« 6eme », « 2nde », « 1ere », « tle ») ; les séries la partagent. */
const LEVEL_ICONS: Readonly<Record<string, IconName>> = {
  "6": "pencil",
  "5": "ruler",
  "4": "calculator",
  "3": "trophy",
  "2": "book-open",
  "1": "light-bulb",
  t: "academic-cap",
}
const WEEKDAY_DAYS = 7
const DAY = 86_400_000

const first = (text: string, count: number): string => [...text].slice(0, count).join("")

/**
 * « Tle A 2 » → « TA2 », « 1re D » → « 1D », « 3ème 1 » → « 3e1 », « 6ème » → « 6e » : l'initiale du niveau, la lettre de la série et
 * le numéro ; sans série, le nom court du niveau et le numéro. Deux classes distinctes n'ont jamais le même sigle.
 */
export function classroomSigle(name: string, levelName: string | null): string {
  const [level, second, third = ""] = name.match(/[\p{L}\p{M}\p{Nd}]+/gu) ?? []
  // « Tle A 2 », mais aussi « Tle D1 » : la lettre de la série, collée ou non à son numéro.
  if (level && second && /^[\p{L}\p{M}]\d*$/u.test(second)) return `${first(level, 1)}${second}${third}`
  const short = first(LevelShortName.for({ level: levelName ?? "" }), 3) || first(name, 2)
  return `${short}${second && /^\d+$/.test(second) ? second : ""}`
}

/** Les niveaux montrés, et s'il faut « Plus » ; fixed : le nombre de pastilles fixes affichées. */
export function courseLevelPastilles<T>(levels: readonly T[], { fixed = 1 } = {}): [shown: readonly T[], more: boolean] {
  if (levels.length + fixed <= LEVEL_PASTILLES_LIMIT) return [levels, false]
  return [levels.slice(0, Math.max(LEVEL_PASTILLES_LIMIT - fixed - 1, 0)), true]
}

/** « échu lundi » jusqu'à 7 jours, « échu le 1 déc. » au-delà. */
export function overdueWhen(dueOn: string, on: string = today()): string {
  const days = (Date.parse(on) - Date.parse(dueOn)) / DAY
  return days > WEEKDAY_DAYS ? t(".due_on", { date: l(dueOn, "%-d %b") }) : t(".due_day", { day: l(dueOn, "%A") })
}

/** Le catalogue d'un niveau, de sa série et de sa matière ; sans niveau, tout le catalogue. */
export function levelCataloguePath(level: string | null, series: string | null, material: string | null): string {
  // Dans l'ordre des noms, comme les adresses de Rails.
  const query = Object.entries({ level, material, series }).flatMap(([name, value]) => (value === null ? [] : [[name, value]]))
  return query.length > 0 ? `/courses?${new URLSearchParams(query)}` : "/courses"
}

/** Par classe, les copies rendues et attendues sur les devoirs de la semaine. */
export function weekReturns(
  history: readonly { classroomPublicId: string; done: number; present: number }[],
): ReadonlyMap<string, readonly [done: number, total: number]> {
  const returns = new Map<string, readonly [number, number]>()
  for (const { classroomPublicId, done, present } of history) {
    const [rendered, expected] = returns.get(classroomPublicId) ?? [0, 0]
    returns.set(classroomPublicId, [rendered + done, expected + present])
  }
  return returns
}

export const levelIcon = (levelSlug: string | null): IconName => LEVEL_ICONS[levelSlug?.[0] ?? ""] ?? "academic-cap"

/** La seule matière ; null dès deux matières : le catalogue les montre alors toutes (UDR-0126 §3.3). */
export const onlyMaterial = <T>(materials: readonly T[]): T | null => (materials.length === 1 ? (materials[0] ?? null) : null)
