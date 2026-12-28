import type { PracticeModel } from "./practice-checks.ts"

/** GET /student/fiches. */
export type RevisionSheetsModel = {
  sheets: { slug: string; name: string; levelName: string; seriesName: string | null; materialName: string }[]
  page: number
  pages: number
}

export type RevisionBlock = "remember" | "method" | "figure" | "example" | "practice" | "pitfall"

/** L'encadré « Dans votre classe » d'une notion ; dates « AAAA-MM-JJ ». */
export type NotionGapsModel = {
  pending: { displayName: string; openedOn: string; failedSessionsCount: number }[]
  lifted: { displayName: string; resolvedOn: string }[]
}
/** « À revoir : fais cet exercice » ; exercisePublicId null : le lien mène à la notion. */
export type NotionProposal = { essentialSlug: string; courseSlug: string; exercisePublicId: string | null }

export type RevisionNotionModel = {
  slug: string
  name: string
  /** Pour l'équipe seulement (le menu ⋮) ; null ailleurs. */
  status: string | null
  remember: string
  methodSteps: string[]
  exampleStatement: string
  exampleSteps: string[]
  pitfall: string
  figure: { kind: string; params: Readonly<Record<string, unknown>>; controls: readonly unknown[]; description: string } | null
  practice: PracticeModel | null
  /** Ce qui vient après la coupe des 50 mots : toute la notion, ou certains de ses blocs. */
  rest: "all" | RevisionBlock[]
  classGaps: NotionGapsModel | null
  proposal: NotionProposal | null
}

/** La fiche de révision d'une leçon (`revisionModel`, server/api/catalog/revision-model.ts). */
export type RevisionLessonModel = {
  courseSlug: string
  name: string
  subtitle: string | null
  material: string
  level: string
  theme: string
  /** Vrai : la fiche dépasse 50 mots, « Voir plus » la déplie. */
  cut: boolean
  notions: RevisionNotionModel[]
}
