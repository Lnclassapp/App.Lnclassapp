import { squish } from "../../shared/natural-key.ts"

/** Préfixe du barème, classe suivante d'un niveau (plus grand numéro + 1), dernière classe, nom d'une classe renommée. */
export const ClassroomNumbering = {
  /** Comme DefaultClassroomPlan : « 6ème », « Tle A1 ». */
  prefix: ({ levelName, seriesName }: { levelName: string | null; seriesName: string | null }): string =>
    [levelName, seriesName].filter((name) => name !== null).join(" "),

  /** Tout nom « <préfixe> <n> » entre dans le maximum : le nom rendu n'est jamais pris. taken : noms de l'école et de l'année. */
  nextName({ prefix, taken }: { prefix: string; taken: Iterable<string> }): string {
    const start = `${prefix} `
    const numbers = [...taken]
      .filter((name) => name.startsWith(start) && /^\d+$/.test(name.slice(start.length)))
      .map((name) => Number(name.slice(start.length)))
    return `${start}${Math.max(0, ...numbers) + 1}`
  },

  /** L'ordre de la fiche de l'école : numéro final, puis nom ; un nom sans numéro passe avant « 1 ». */
  last({ names }: { names: readonly string[] }): string | null {
    const isAfter = (name: string, other: string): boolean => {
      const gap = finalNumber(name) - finalNumber(other)
      return gap === 0 ? name > other : gap > 0
    }
    return names.reduce<string | null>((best, name) => (best === null || isAfter(name, best) ? name : best), null)
  },

  /** ADR-0098 : seul le suffixe se saisit, le préfixe du barème reste devant. */
  fullName: ({ prefix, suffix }: { prefix: string; suffix: string | null }): string => `${prefix} ${squish(suffix ?? "")}`,

  /** Le suffixe d'un nom de ce préfixe, ou "" quand le nom n'en vient pas (saisie libre d'avant l'ADR-0098). */
  suffixOf: ({ name, prefix }: { name: string; prefix: string }): string =>
    name.startsWith(`${prefix} `) ? name.slice(prefix.length + 1) : "",
}

const finalNumber = (name: string): number => Number(/\d+$/.exec(name)?.[0] ?? 0)
