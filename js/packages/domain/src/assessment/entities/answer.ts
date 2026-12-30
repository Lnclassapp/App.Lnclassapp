export type AnswerFields = {
  readonly id: number
  readonly position: number
  readonly content: string
  /** null : la copie montrée à l'élève ne dit pas si la proposition est correcte. */
  readonly correct: boolean | null
  readonly matchContent?: string | null
  /** La case (0 à 5) à laquelle la réponse se rattache, 0 pour une question à une seule case. */
  readonly blank?: number
}

export class Answer {
  readonly id: number
  readonly position: number
  readonly content: string
  readonly correct: boolean | null
  readonly matchContent: string | null
  readonly blank: number

  constructor({ id, position, content, correct, matchContent = null, blank = 0 }: AnswerFields) {
    this.id = id
    this.position = position
    this.content = content
    this.correct = correct
    this.matchContent = matchContent
    this.blank = blank
  }

  with(changes: Partial<AnswerFields>): Answer {
    return new Answer({ ...this, ...changes })
  }
}
