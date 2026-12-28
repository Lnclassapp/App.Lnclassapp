import { charLength } from "../../school/entities/ruby-text.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"

/** Une question écrite à la main par l'organisateur. */
export type StudyRoomQuestionRow = { readonly type: string; readonly prompt: string; readonly details: string }

/** access : le droit de l'acteur sur la salle ; source : la leçon choisie, null pour un sujet libre. */
export type StudyRoomSchedule<Access, Source> = {
  readonly access: Access
  readonly title: string
  readonly instructions: string
  readonly startsAt: Date | null
  readonly endsAt: Date | null
  readonly source: Source | null
  readonly questions: readonly StudyRoomQuestionRow[]
}

type Scheduled<Access, Source> = StudyRoomSchedule<Access, Source> & { readonly startsAt: Date; readonly endsAt: Date }

type Dependencies<Access, Source, Session> = {
  policy: (access: Access) => boolean
  /** Écrit la séance ; sans port en Rails : le contrôleur passe sa méthode. */
  sessions: (input: Scheduled<Access, Source>) => Promise<Result<Session>>
  clock: Clock
}

const MAX_QUESTIONS = 5
const QUESTION_TYPES: readonly string[] = [
  "true_false",
  "single_choice",
  "multiple_correct_2",
  "multiple_correct_3",
  "fill_blank",
  "numeric",
  "ordering",
  "matching",
  "select",
  "written",
  "notebook",
]
const TITLE_MAX = 120
const INSTRUCTIONS_MAX = 4_000
const QUESTION_TEXT_MAX = 2_000

/** Programme une séance de révision à venir, sur une leçon ou sur un sujet libre de 1 à 5 questions (ADR-0153). */
export class ScheduleStudyRoomSession<Access, Source, Session> {
  static readonly MAX_QUESTIONS = MAX_QUESTIONS
  static readonly QUESTION_TYPES = QUESTION_TYPES

  readonly #deps: Dependencies<Access, Source, Session>

  constructor(deps: Dependencies<Access, Source, Session>) {
    this.#deps = deps
  }

  /** Refus : forbidden, invalid (titre, consigne, dates, questions). */
  async call(input: StudyRoomSchedule<Access, Source>): Promise<Result<Session>> {
    const { policy, sessions, clock } = this.#deps
    const { access, title, instructions, startsAt, endsAt, source } = input
    if (!policy(access)) return failure("forbidden")
    if (!isTextIn(title, 1, TITLE_MAX) || !isTextIn(instructions, 0, INSTRUCTIONS_MAX)) return failure("invalid")
    if (startsAt === null || endsAt === null || startsAt <= clock.now() || endsAt <= startsAt) return failure("invalid")
    const questions = input.questions.filter(({ prompt, details }) => prompt !== "" || details !== "")
    if (source === null ? !areValid(questions) : questions.length > 0) return failure("invalid")

    return sessions({ access, title, instructions, startsAt, endsAt, source, questions })
  }
}

const isTextIn = (text: string, min: number, max: number): boolean => charLength(text) >= min && charLength(text) <= max

const areValid = (questions: readonly StudyRoomQuestionRow[]): boolean =>
  questions.length >= 1 &&
  questions.length <= MAX_QUESTIONS &&
  questions.every(
    ({ type, prompt, details }) =>
      QUESTION_TYPES.includes(type) && isTextIn(prompt, 1, QUESTION_TEXT_MAX) && isTextIn(details, 0, QUESTION_TEXT_MAX),
  )
