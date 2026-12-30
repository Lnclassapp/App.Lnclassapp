import type { Actor } from "../../identity/entities/actor.ts"
import { ManageSchoolPolicy } from "../../school/policies/manage-school-policy.ts"
import type { Result } from "../../shared/result.ts"
import { ManageContentPolicy } from "../policies/manage-content-policy.ts"
import { toText } from "./ruby-text.ts"

type Policy = { call(input: { actor: Actor | null }): Result }

const MAX_BYTES = 20 * 1024 * 1024
const VERSION = 1
/** Leçons complètes : le format 3 porte la fiche de chaque notion et les figures ; les formats 1 et 2 sont retirés (format_retired). */
const COURSE_TREE_VERSION = 3

/**
 * rootsKey : clé des éléments racines dans l'enveloppe ; targetKey : clé de la cible (slug), ou null. maxRoots vaut pour tout l'envoi ;
 * maxFiles et maxTotalBytes le bornent (ADR-0068). version : celle que l'on écrit ; legacyVersions : les anciennes, encore lues.
 */
export class ImportDefinition {
  readonly kind: string
  readonly format: string
  readonly version: number
  readonly rootsKey: string
  readonly targetKey: string | null
  readonly targetRequired: boolean
  readonly maxRoots: number
  readonly policy: Policy
  readonly maxFiles: number
  readonly maxTotalBytes: number
  readonly legacyVersions: readonly number[]

  constructor(input: {
    kind: string
    format: string
    version: number
    rootsKey: string
    targetKey: string | null
    targetRequired: boolean
    maxRoots: number
    policy: Policy
    maxFiles?: number
    maxTotalBytes?: number
    legacyVersions?: readonly number[]
  }) {
    const { maxFiles = 1, maxTotalBytes = MAX_BYTES, legacyVersions = [] } = input
    // Plusieurs fichiers partagent un seul contexte de validation.
    if (maxFiles > 1 && input.targetKey !== null) throw new RangeError("un type d'import à cible n'accepte qu'un fichier")

    this.kind = input.kind
    this.format = input.format
    this.version = input.version
    this.rootsKey = input.rootsKey
    this.targetKey = input.targetKey
    this.targetRequired = input.targetRequired
    this.maxRoots = input.maxRoots
    this.policy = input.policy
    this.maxFiles = maxFiles
    this.maxTotalBytes = maxTotalBytes
    this.legacyVersions = legacyVersions
  }

  accepts(received: unknown): boolean {
    return typeof received === "number" && (received === this.version || this.legacyVersions.includes(received))
  }

  authorize({ actor }: { actor: Actor | null }): Result {
    return this.policy.call({ actor })
  }

  get hasMultipleFiles(): boolean {
    return this.maxFiles > 1
  }
}

const schoolPolicy = new ManageSchoolPolicy()
const contentPolicy = new ManageContentPolicy()

const ALL: ReadonlyMap<string, ImportDefinition> = new Map(
  [
    new ImportDefinition({
      kind: "schools",
      format: "lnclass.schools",
      version: VERSION,
      rootsKey: "schools",
      targetKey: "drena",
      targetRequired: false,
      maxRoots: 5_000,
      policy: schoolPolicy,
    }),
    new ImportDefinition({
      kind: "course_tree",
      format: "lnclass.course-tree",
      version: COURSE_TREE_VERSION,
      rootsKey: "courses",
      targetKey: null,
      targetRequired: false,
      maxRoots: 500,
      policy: contentPolicy,
      maxFiles: 50,
      maxTotalBytes: 50 * 1024 * 1024,
    }),
    new ImportDefinition({
      kind: "drenas",
      format: "lnclass.drenas",
      version: VERSION,
      rootsKey: "drenas",
      targetKey: null,
      targetRequired: false,
      maxRoots: 500,
      policy: schoolPolicy,
    }),
  ].map((definition) => [definition.kind, definition]),
)

/** Rapport sans fichier suivi par le même écran : la génération des classes manquantes (ADR-0056). Pas un type d'import. */
const CLASSROOM_GENERATION = "classrooms"
// Régénérations de masse (ADR-0096) : toute l'équipe lit ces rapports, seul admin les lance.
const SCHOOL_CODE_REGENERATION = "school_codes"
const CLASSROOM_LINK_REGENERATION = "classroom_links"
const CODE_REGENERATIONS = [SCHOOL_CODE_REGENERATION, CLASSROOM_LINK_REGENERATION] as const
const WITHOUT_FILE: readonly string[] = [CLASSROOM_GENERATION, ...CODE_REGENERATIONS]
/** L'import d'exercices seuls est retiré (ADR-0113 §4.4) ; ses rapports passés restent lisibles par l'équipe. */
const RETIRED_REPORT_KINDS: readonly string[] = ["exercises"]
const KINDS: readonly string[] = [...ALL.keys()]

const REPORT_POLICIES: ReadonlyMap<string, Policy> = new Map<string, Policy>([
  ...[...ALL.values()].map(({ kind, policy }) => [kind, policy] as const),
  ...WITHOUT_FILE.map((kind) => [kind, schoolPolicy] as const),
  ...RETIRED_REPORT_KINDS.map((kind) => [kind, contentPolicy] as const),
])

/** Registre fermé des trois types d'import (format, racines, cible, plafonds, policy) et des types de rapport. */
export const ImportKind = {
  VERSION,
  COURSE_TREE_VERSION,
  /** Par fichier. Un envoi de plusieurs fichiers a aussi son plafond total (maxTotalBytes). */
  MAX_BYTES,
  MAX_ERRORS: 1_000,
  BATCH_SIZE: 100,
  ALL,
  KINDS,
  CLASSROOM_GENERATION,
  SCHOOL_CODE_REGENERATION,
  CLASSROOM_LINK_REGENERATION,
  CODE_REGENERATIONS,
  WITHOUT_FILE,
  RETIRED_REPORT_KINDS,
  REPORT_KINDS: [...KINDS, ...WITHOUT_FILE] as readonly string[],
  REPORT_POLICIES,

  isValid: (kind: unknown): boolean => ALL.has(toText(kind)),

  /** Lire un rapport de ce type. Un type inconnu lève. */
  authorizeReport({ kind, actor }: { kind: string; actor: Actor | null }): Result {
    const policy = REPORT_POLICIES.get(kind)
    if (policy === undefined) throw new RangeError(`type de rapport inconnu : ${JSON.stringify(kind)}`)
    return policy.call({ actor })
  },

  fetch(kind: unknown): ImportDefinition {
    const definition = ALL.get(toText(kind))
    if (definition === undefined) throw new RangeError(`type d'import inconnu : ${JSON.stringify(kind)}`)
    return definition
  },
}
