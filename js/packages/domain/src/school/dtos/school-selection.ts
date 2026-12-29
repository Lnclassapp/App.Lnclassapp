import { presence, squish } from "../../shared/natural-key.ts"

/** Clés de l'adresse et du rapport (jsonb) : celles de Rails. */
const FILTERS = ["drena", "school_type", "cycle", "status", "search"] as const
const MEMBERS = [...FILTERS, "school"] as const
const SEARCH_MAX = 100

export type SchoolSelectionKey = (typeof MEMBERS)[number]
export type SchoolFilters = {
  readonly drena: string | null
  readonly schoolType: string | null
  readonly cycle: string | null
  readonly status: string | null
  readonly search: string | null
}

/** La sélection d'une régénération de masse : les filtres de la liste, ou un établissement (ADR-0096 §4.2). */
export class SchoolSelection implements SchoolFilters {
  static readonly FILTERS = FILTERS
  static readonly MEMBERS = MEMBERS
  static readonly SEARCH_MAX = SEARCH_MAX

  readonly drena: string | null
  readonly schoolType: string | null
  readonly cycle: string | null
  readonly status: string | null
  readonly search: string | null
  /** Un public_id : il remplace les filtres. */
  readonly school: string | null

  constructor(attributes: SchoolFilters & { readonly school: string | null }) {
    this.drena = attributes.drena
    this.schoolType = attributes.schoolType
    this.cycle = attributes.cycle
    this.status = attributes.status
    this.search = attributes.search
    this.school = attributes.school
  }

  /**
   * params : null pour « tous les établissements ». Un blanc vaut null ; ce qui n'est pas un texte est ignoré ;
   * la recherche est bornée (la liste ne trouverait rien au-delà).
   */
  static from(params?: Readonly<Record<string, unknown>> | null): SchoolSelection {
    const read = (key: SchoolSelectionKey): string | null => {
      const value = params?.[key]
      return typeof value === "string" ? presence(squish(value)) : null
    }
    const search = read("search")
    return new SchoolSelection({
      drena: read("drena"),
      schoolType: read("school_type"),
      cycle: read("cycle"),
      status: read("status"),
      search: search && [...search].slice(0, SEARCH_MAX).join(""),
      school: read("school"),
    })
  }

  /** Les filtres que lit la liste ; un établissement les remplace tous. */
  get filters(): SchoolFilters | Record<string, never> {
    if (this.school !== null) return {}
    const { drena, schoolType, cycle, status, search } = this
    return { drena, schoolType, cycle, status, search }
  }

  /** Une seule DRENA ou un seul établissement : la portée se lit dans la modale, pas de nombre à taper (UDR-0104). */
  get isScoped(): boolean {
    return this.drena !== null || this.school !== null
  }

  /** Ce que le rapport garde (valeurs présentes seulement) ; from(toH()) rend la même sélection. */
  toH(): Partial<Record<SchoolSelectionKey, string>> {
    if (this.school !== null) return { school: this.school }
    const { drena, schoolType, cycle, status, search } = this
    return Object.fromEntries(
      Object.entries({ drena, school_type: schoolType, cycle, status, search }).filter(([, value]) => value !== null),
    )
  }
}
