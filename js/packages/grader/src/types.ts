export type Answer = { position: number; content: string; match_content?: string | null; correct: boolean; blank?: number | null }

/** Ce que le correcteur lit d'une question du paquet. Les clés en plus sont permises. */
export type Question = {
  id: number
  question_type: string
  kind: string
  points: string | number
  unit?: string | null
  numeric_tolerance?: string | null
  answers: Answer[]
  /** Ordre d'affichage : rangs dans `answers`. */
  display?: number[]
}

/** La réponse à ranger dans la copie, au format que le serveur lit. Jamais une réponse vide ou mal formée. */
export type StoredAnswer = { display_order?: number[]; response_text?: string | null; blanks?: Record<string, string> }

type Verdict = { answered: boolean; well_formed: boolean | null; blank_results: boolean[] | null; correct: boolean }

/** graded faux : la question n'entre pas dans la note (réponse rédigée, cahier). */
export type GradedQuestion = Verdict & { graded: boolean; answer: StoredAnswer | null }

export type QuestionResult = Verdict & { question_id: number; verdict: "correct" | "wrong" | "unscored" }

export type Outcome = { percent: number; results: QuestionResult[]; answers: Record<string, StoredAnswer> }

/** [numérateur, dénominateur] : la part des points d'une question. */
export type Share = readonly [number, number]
