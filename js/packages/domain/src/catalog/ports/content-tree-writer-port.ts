import { Question } from "../../assessment/entities/question.ts"
import { type Hash, isHash, presence, squish, strip, toArray, toText } from "../entities/ruby-text.ts"

/**
 * Nom de l'erreur levée par replaceDraft quand un contenu n'est plus en brouillon : le moteur d'import la reconnaît à ce nom
 * (clé `exception` de l'échec d'écriture) et note lesson_already_published.
 */
export const NOT_DRAFT = "NotDraft"

/** Un objet JSON gardé tel quel (jsonb), avec ses clés d'origine. */
export type RawObject = Hash

export type AnswerNode = {
  readonly position: number
  readonly content: string
  readonly correct: boolean
  readonly matchContent: string | null
  /** La case (0 à 5) de la réponse, 0 pour une question à une seule case. */
  readonly blank: number
}

export type QuestionNode = {
  readonly position: number
  readonly content: string
  readonly explanation: string | null
  readonly questionType: string
  readonly answers: readonly AnswerNode[]
  readonly numericTolerance: number | null
  /** L'image annoncée par l'import, jamais l'image (ADR-0105 §4.6). */
  readonly imageDescription: string | null
  /** 1 par défaut (ADR-0115). */
  readonly points: number
  readonly unit: string | null
  readonly starter: string | null
  /** Sans critère vide. */
  readonly criteria: readonly string[]
  readonly hint: string | null
}

const trimmed = (value: unknown): string | null => presence(strip(toText(value)))
const decimal = (value: unknown): number | null => (value == null ? null : Number(value))

export const QuestionNode = {
  /**
   * Une question d'un fichier d'import déjà validé (ContentNode). L'ancienne application nomme is_correct ce que le schéma nomme
   * correct ; hors choix, chaque élément est juste (ADR-0091 §4.2).
   */
  fromImport(question: RawObject, { position }: { position: number }): QuestionNode {
    const questionType = toText(question.question_type)
    const choice = ["choice", "select"].includes(Question.kindNameFor(questionType) ?? "")
    const answers = toArray(question.answers)
      .filter(isHash)
      .map((answer, rank) => ({
        position: rank + 1,
        content: strip(toText(answer.content)),
        correct: !choice || ("correct" in answer ? answer.correct : answer.is_correct) === true,
        matchContent: trimmed(answer.match),
        blank: decimal(answer.blank) ?? 0,
      }))
    const image = isHash(question.image) ? question.image.description : null
    return {
      position,
      content: strip(toText(question.content)),
      explanation: trimmed(question.explanation),
      questionType,
      answers,
      numericTolerance: decimal(question.tolerance),
      imageDescription: image == null ? null : squish(toText(image)),
      points: decimal(question.points) ?? 1,
      unit: trimmed(question.unit),
      starter: trimmed(question.starter),
      criteria: toArray(question.criteria)
        .map((criterion) => strip(toText(criterion)))
        .filter((criterion) => criterion !== ""),
      hint: trimmed(question.hint),
    }
  },
}

// Nœuds que remplissent les imports. slug et publicId sont tirés par le domaine avant l'insertion. courseId (resp. essentialId)
// vaut null pour un nœud porté par son parent, l'id du parent existant sinon.
export type ExerciseNode = {
  readonly publicId: string
  readonly essentialId: number | null
  readonly title: string
  readonly statement: string | null
  readonly exerciseType: string
  /** Indicative : l'écrivain numérote les exercices par leçon, dans l'ordre où il les reçoit. */
  readonly position: number | null
  readonly questions: readonly QuestionNode[]
  /** Le sujet en blocs, déjà validé par l'adaptateur (ADR-0115) ; null sans blocs. */
  readonly statementBlocks: readonly RawObject[] | null
  /** La clé de la figure de la leçon citée par l'exercice (ADR-0116 §4.3). */
  readonly figureKey: string | null
  /** L'indice montré avant la vérification (ADR-0121 §4), déjà nettoyé (1 à 400 caractères). */
  readonly hint: string | null
}

/** Un sujet de devoir (ADR-0121 §4). Ses exercices n'ont pas de notion (essentialId null). courseId : null si la leçon est créée. */
export type SubjectNode = {
  readonly courseId: number | null
  /** Indicative : l'écrivain numérote les sujets de la leçon de 1, dans l'ordre reçu. */
  readonly position: number
  readonly title: string
  /** La phrase « Notions mobilisées » (1 à 600). */
  readonly notions: string
  readonly exercises: readonly ExerciseNode[]
}

/**
 * Une notion v3 (ADR-0116 §4.1, §4.3). sheet : la fiche au gabarit fixe, jsonb tel quel : { remember, method: [], example: { statement,
 * steps: [] }, pitfall, figure_key, practice (facultatif, ADR-0119) }.
 */
export type NotionNode = {
  readonly slug: string
  readonly courseId: number | null
  readonly name: string
  readonly position: number
  readonly sheet: RawObject
  readonly exercises: readonly ExerciseNode[]
}

/** existingId : l'id de la notion déjà en base d'une leçon réimportée (ADR-0113 §4.4) ; null pour une notion à créer. */
export type EssentialNode = {
  readonly slug: string
  readonly courseId: number | null
  readonly name: string
  readonly subtitle: string | null
  readonly content: string | null
  readonly position: number
  readonly exercises: readonly ExerciseNode[]
  readonly existingId: number | null
}

/**
 * exercises : ceux de toute la leçon, sans notion (ADR-0113) ; ceux d'une notion sont portés par sa fiche. existingId : l'id d'une
 * leçon déjà en base, réimportée ; null pour une leçon à créer. Un nœud v3 (figures, sheetTheme, notions) laisse essentials vide.
 * subjects : écrits après la leçon et avant leurs exercices.
 */
export type CourseNode = {
  /** null pour une leçon réimportée : l'écrivain garde le sien. */
  readonly slug: string | null
  readonly name: string
  readonly subtitle: string | null
  readonly content: string | null
  readonly levelId: number
  readonly seriesId: number | null
  readonly materialId: number
  readonly essentials: readonly EssentialNode[]
  readonly exercises: readonly ExerciseNode[]
  readonly existingId: number | null
  readonly figures: readonly RawObject[]
  /** « blue », « teal » ou « burgundy ». */
  readonly sheetTheme: string
  readonly notions: readonly NotionNode[]
  readonly subjects: readonly SubjectNode[]
}

/** Lignes créées, et nombre d'exercices archivés des nœuds portant existingId (ADR-0113, anciens formats). */
export type WrittenCounts = {
  readonly courses: number
  readonly essentials: number
  readonly exercises: number
  readonly questions: number
  readonly answers: number
  readonly archived: number
}
export type ReplacedCounts = Omit<WrittenCounts, "archived"> & { readonly subjects: number }

/** Écriture en masse d'arbres de contenu importés, tout en brouillon. */
export interface ContentTreeWriterPort {
  /** Dans une transaction ; une table après l'autre, parents d'abord (ADR-0068) ; lève si la base refuse. */
  write(input: {
    authorId: number
    at: Date
    courses?: readonly CourseNode[]
    essentials?: readonly EssentialNode[]
    exercises?: readonly ExerciseNode[]
  }): Promise<WrittenCounts>
  /**
   * ADR-0116 §4.4 : remplace entière une leçon encore en brouillon, dans la transaction de l'appelant, la leçon verrouillée (FOR
   * UPDATE) : exercices, questions, réponses, séances et tentatives, notions et leurs lectures, sujets, puis réécriture depuis `tree`
   * (nœud v3 avec existingId = courseId). La leçon garde son id et son slug. Lève une erreur nommée NOT_DRAFT, traitée comme un refus
   * de la base (attemptWithCause), si un contenu n'est plus en brouillon.
   */
  replaceDraft(input: { courseId: number; tree: CourseNode }): Promise<ReplacedCounts>
  /**
   * ADR-0123 (chargement automatique, Develop seul) : comme replaceDraft sans sa garde : tout ce qui se rattache à la leçon part
   * (séances, tentatives, badges, lacunes, lectures, devoirs envoyés, texte du cours). Son id, son slug, son auteur et son statut
   * restent ; ce qui est réécrit est en brouillon.
   */
  replaceLesson(input: { courseId: number; tree: CourseNode }): Promise<ReplacedCounts>
  /**
   * Chargement automatique hors production : remplace, publiée ou non, les exercices des notions, les problèmes et les sujets d'une
   * leçon (et ce qui s'y rattache), dans la transaction de l'appelant, la leçon verrouillée. Le cours, ses notions, leurs fiches et
   * leurs lectures ne bougent pas. Les exercices se rattachent aux notions en place par leur nom (squish) ; une notion introuvable
   * lève. Les figures citées sont ajoutées à celles de la leçon ou y remplacent leur clé. Tout est en brouillon ; essentials vaut 0.
   */
  replaceExercises(input: { courseId: number; tree: CourseNode }): Promise<ReplacedCounts>
}
