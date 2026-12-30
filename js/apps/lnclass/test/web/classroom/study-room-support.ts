import type { StudyRoomQuestion } from "#contracts/classroom/study-room-copies.ts"
import type { StudyRoomResultCopy, StudyRoomResultsModel } from "#contracts/classroom/study-room-results.ts"

/** Une question rédigée d'un sujet figé. */
export const question = (given: Partial<StudyRoomQuestion> = {}): StudyRoomQuestion => ({
  key: "q1",
  type: "written",
  input: "long_text",
  points: null,
  prompt: "Explique la photosynthèse",
  exercise: null,
  statement: null,
  options: [],
  choices: [],
  blankOptions: [],
  blanks: 0,
  pick: 0,
  unit: null,
  details: null,
  starter: null,
  ...given,
})
export const resultCopy = (given: Partial<StudyRoomResultCopy> = {}): StudyRoomResultCopy => ({
  studentPublicId: null,
  name: "Bintou D.",
  own: false,
  answers: { q1: "copie du camarade" },
  verdicts: {},
  points: {},
  mark: null,
  comment: null,
  ...given,
})
export const results = (given: Partial<StudyRoomResultsModel> = {}): StudyRoomResultsModel => ({
  publicId: "s1",
  title: "Révision du soir",
  room: { kind: "classe", publicId: "c1" },
  questions: [question()],
  scale: { q1: 20 },
  key: { kind: "pending", entries: {} },
  copies: [resultCopy({ name: "Awa K.", own: true, answers: { q1: "ma copie" } }), resultCopy()],
  ranking: [],
  canReadCopies: true,
  canGrade: false,
  canPublish: false,
  ...given,
})
