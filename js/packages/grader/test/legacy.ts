import type { Outcome, Question } from "../src/index.ts"

type LegacyGrader = { gradeCopy(questions: readonly Question[], responses: unknown): Outcome; normalize(text: unknown): string }

// Le correcteur du site actuel n'a pas de types ; chemin en variable pour que tsc ne le lise pas.
const PATH = new URL("../../../../app/javascript/offline/grader.js", import.meta.url).href
export const legacy: LegacyGrader = await import(PATH)
