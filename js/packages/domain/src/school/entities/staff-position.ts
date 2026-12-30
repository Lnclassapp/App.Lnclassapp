const HEAD = "head"
const ALL: readonly string[] = [HEAD, "deputy", "educator", "secretary"]
const MANAGEMENT: readonly string[] = [HEAD, "deputy"]
const PUBLIC = "public"

export type StaffRank = "management" | "school_life"

const isManagement = (position: string | null): boolean => position !== null && MANAGEMENT.includes(position)

/** Fonction d'une direction : liste fermée, deux rangs (ADR-0092). */
export const StaffPosition = {
  HEAD,
  ALL,
  MANAGEMENT,
  PUBLIC,
  isValid: (position: string | null): boolean => position !== null && ALL.includes(position),
  /**
   * Rang « gestion » : la structure, les enseignants, les directions. Une fonction absente ou inconnue n'y est pas :
   * un acteur sans fonction n'a que les lectures.
   */
  isManagement,
  rank: (position: string | null): StaffRank => (isManagement(position) ? "management" : "school_life"),
  /**
   * Clé de libellé (shared.staff_positions.<clé>) : « deputy » se lit selon le type d'établissement ; sans établissement
   * connu (inscription par le code), les deux libellés ensemble.
   */
  labelKey<T extends string | null>(position: T, { schoolType = null }: { schoolType?: string | null } = {}): T | string {
    if (position !== "deputy") return position
    if (schoolType === null) return "deputy_any"
    return schoolType === PUBLIC ? "deputy_public" : "deputy_private"
  },
}
