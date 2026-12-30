import { z } from "zod"
import type { FigureProps } from "#web/components/figure.tsx"

export type QuestionKind = "choice" | "fill_blank" | "numeric" | "ordering" | "matching" | "select" | "written" | "notebook"

/**
 * Une question à remplir, sans sa correction. Aucun identifiant : la question est son numéro dans l'exercice, une proposition son indice
 * d'affichage dans le mélange de la session (ADR-0091 §4.4).
 */
export type PlayQuestion = {
  readonly number: number
  readonly kind: QuestionKind
  readonly content: string
  /** Propositions mélangées (choice, select) ; blank : leur case. */
  readonly answers: readonly { readonly index: number; readonly content: string; readonly blank: number }[]
  /** Étapes (ordering) ou colonne de droite (matching), mélangées. */
  readonly items: readonly { readonly index: number; readonly content: string }[]
  /** Colonne de gauche (matching). */
  readonly prompts: readonly string[]
  readonly image: { readonly publicId: string; readonly alt: string | null; readonly width: number; readonly height: number } | null
  readonly unit: string | null
  readonly starter: string | null
  /** Le nombre de cases, 1 à 6. */
  readonly blanks: number
  /** Le nombre de propositions à cocher ; null hors choix. */
  readonly expectedCount: number | null
  /** Compte dans « n/T répondues ». */
  readonly counted: boolean
}

export type CopyQuestion = PlayQuestion & {
  readonly hasHint: boolean
  /** Le texte de l'indice, seulement une fois ouvert. */
  readonly hint: string | null
}

export type FigureModel = Pick<Required<FigureProps>, "kind" | "params" | "controls" | "description">

/** GET /sessions/:public_id */
export type CopyModel = {
  readonly sessionPublicId: string
  readonly exercisePublicId: string
  readonly exerciseTitle: string
  readonly statement: string
  readonly statementBlocks: readonly unknown[]
  readonly figure: FigureModel | null
  readonly questions: readonly CopyQuestion[]
}

/** POST /exercises/:exercise_public_id/sessions ; restart « true » : « Recommencer ». */
export const startSessionBody = z.looseObject({ restart: z.unknown().optional() })
