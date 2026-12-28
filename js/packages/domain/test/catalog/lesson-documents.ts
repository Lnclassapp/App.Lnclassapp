// Une leçon v3 valide (ADR-0116) et ses variantes, telles qu'un fichier d'import les porte. Chaque appel rend un document neuf, que
// le test peut abîmer.

export const EXPLANATION = "On applique la méthode de la notion pas à pas, puis on vérifie le résultat obtenu."

export type Answer = { content: string; correct?: boolean; is_correct?: boolean; blank?: number; match?: string }
export type Question = {
  content: string
  question_type: string
  explanation?: string
  answers: Answer[]
  hint?: string
  unit?: string
  tolerance?: number
  points?: number
}
export type Exercise = {
  title: string
  statement: string
  exercise_type: string
  figure: string | null
  questions: Question[]
  hint?: unknown
  notion?: string
}
export type Notion = {
  name: string
  remember: string
  method: string[]
  example: { statement: string; steps: string[] }
  pitfall: string
  figure: string | null
  exercise?: Exercise | Exercise[]
  practice?: { statement: string; questions: Question[] }
}
export type FigureDocument = { key: string; kind: string; description: string; params: Record<string, unknown>; controls: unknown[] }
export type Lesson = {
  name: string
  subtitle: string
  level_name: string
  material_name: string
  series_name?: string
  theme?: string
  figures: FigureDocument[]
  notions: Notion[]
  exercises: Exercise[]
  subjects?: unknown
}

const times = <T>(count: number, build: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => build(index))

export const question = (number = 1): Question => ({
  content: `Question ${number} : combien font $2 + 2$ ?`,
  question_type: "single_choice",
  explanation: "On additionne les deux termes : $2 + 2 = 4$, la bonne réponse est donc 4.",
  answers: [
    { content: "4", correct: true },
    { content: "5", correct: false },
  ],
})

export const exercise = (title: string, figure: string | null = null): Exercise => ({
  title,
  statement: "Résous les questions suivantes.",
  exercise_type: "fixation",
  figure,
  questions: times(5, (index) => question(index + 1)),
})

export const notion = (name: string, figure: string | null = null) => ({
  name,
  remember: "Pour $a \\geq 0$ et $b \\geq 0$ : $\\sqrt{a \\times b} = \\sqrt{a} \\times \\sqrt{b}$.",
  method: [
    "Décomposer le nombre en un carré parfait et un entier.",
    "Séparer la racine en deux racines.",
    "Calculer la racine du carré parfait.",
  ],
  example: {
    statement: "Simplifier $\\sqrt{72}$.",
    steps: [
      "$72 = 36 \\times 2$ et 36 est un carré parfait.",
      "$\\sqrt{72} = \\sqrt{36} \\times \\sqrt{2}$.",
      "$\\sqrt{72} = 6\\sqrt{2}$.",
    ],
  },
  pitfall: "$\\sqrt{a + b} \\neq \\sqrt{a} + \\sqrt{b}$ : la racine ne se distribue pas sur une somme.",
  figure,
  exercise: exercise(`Exercice sur ${name}`, figure),
})

export const figure = (key = "triangle-thales"): FigureDocument => ({
  key,
  kind: "geometry",
  description:
    "Un triangle ABC rectangle en A, avec le point D mobile sur le côté AB : la droite parallèle à BC passant par D coupe le côté AC " +
    "en E. On lit les longueurs AD, AB, AE et AC, et leurs rapports.",
  params: {
    points: [
      { id: "A", x: 0, y: 0 },
      { id: "B", x: 8, y: 0, label: "B" },
      { id: "C", x: 0, y: 6 },
      { id: "D", x: 4, y: 0, draggable: true },
    ],
    segments: [
      ["A", "B"],
      ["B", "C"],
      ["C", "A"],
    ],
  },
  controls: [],
})

export const subject = (
  title: string,
  { exercises = 4, notions = "Thalès · proportionnalité" }: { exercises?: number; notions?: string } = {},
) => ({
  title,
  notions,
  exercises: times(exercises, (index) => exercise(`${title} · exercice ${index + 1}`)),
})

/** 2 notions, 1 figure, 1 exercice par notion, 4 problèmes, 5 questions chacun. */
export const lesson = (changes: Partial<Lesson> = {}) => ({
  name: "Racines carrées",
  subtitle: "Calculer et simplifier",
  level_name: "3ème",
  material_name: "Mathématiques",
  theme: "blue",
  figures: [figure()],
  notions: [notion("Simplifier une racine carrée", "triangle-thales"), notion("Calculer avec des racines")] as Notion[],
  exercises: times(4, (index) => exercise(`Problème ${index + 1}`)),
  ...changes,
})

/** Trois notions et deux figures : 3 + 4 exercices. */
export const lessonOfThree = (changes: Partial<Lesson> = {}) =>
  lesson({
    figures: [figure("triangle-thales"), figure("carre-aire")],
    notions: [notion("Simplifier", "triangle-thales"), notion("Additionner", "carre-aire"), notion("Multiplier")],
    ...changes,
  })

/** Un indice par notion et 3 sujets de 4 exercices. */
export const thalesLesson = (changes: Partial<Lesson> = {}) =>
  lesson({
    name: "Thalès",
    notions: ["Théorème de Thalès", "Réciproque de Thalès"].map((name) => ({
      ...notion(name),
      exercise: { ...exercise(`Exercice sur ${name}`), hint: "Commence par repérer les deux droites parallèles." },
    })),
    subjects: times(3, (index) => subject(`Sujet ${index + 1} · Thalès`)),
    ...changes,
  })

export const courseTree = (courses: readonly unknown[], version = 3) => ({ format: "lnclass.course-tree", version, courses })

/** Un entraînement (clé practice d'une notion). */
export const practice = (...questions: Question[]) => ({
  statement: "Dans le triangle ABC, la droite (MN) est parallèle à (BC).",
  questions,
})

export const numericQuestion = (): Question => ({
  content: "AN (cm) = ___",
  question_type: "numeric",
  unit: "cm",
  tolerance: 0.01,
  explanation: EXPLANATION,
  answers: [{ content: "4,8", correct: true, blank: 0 }],
})
export const twoBlankNumericQuestion = (): Question => ({
  content: "AN (cm) = ___   MN (cm) = ___",
  question_type: "numeric",
  unit: "cm",
  tolerance: 0.01,
  explanation: EXPLANATION,
  hint: "Écris l'égalité des trois rapports.",
  answers: [
    { content: "4,8", correct: true, blank: 0 },
    { content: "3", correct: true, blank: 1 },
  ],
})
export const choiceQuestion = (): Question => ({
  content: "Quelle est la racine carrée de 49 ?",
  question_type: "single_choice",
  explanation: EXPLANATION,
  answers: [
    { content: "7", correct: true },
    { content: "8", correct: false },
    { content: "6", correct: false },
  ],
})
export const orderingQuestion = (): Question => ({
  content: "Remets les étapes dans l'ordre.",
  question_type: "ordering",
  explanation: EXPLANATION,
  answers: [{ content: "Décomposer" }, { content: "Séparer" }, { content: "Calculer" }],
})
export const matchingQuestion = (): Question => ({
  content: "Relie chaque racine à sa valeur.",
  question_type: "matching",
  explanation: EXPLANATION,
  answers: [
    { content: "racine de 9", match: "3" },
    { content: "racine de 16", match: "4" },
    { content: "racine de 25", match: "5" },
  ],
})
export const fillBlankQuestion = (): Question => ({
  content: "Le côté opposé à l'angle droit s'appelle l'___.",
  question_type: "fill_blank",
  explanation: EXPLANATION,
  answers: [{ content: "hypoténuse" }],
})
export const writtenQuestion = (): Question => ({
  content: "Explique pourquoi la racine ne se distribue pas.",
  question_type: "written",
  explanation: EXPLANATION,
  answers: [],
})
/** Une liste déroulante : une proposition juste et une fausse par case. */
export const selectQuestion = (blanks = 1): Question => ({
  content: times(blanks, () => "___").join(" et "),
  question_type: "select",
  explanation: EXPLANATION,
  answers: times(blanks, (blank) => [
    { content: `juste ${blank}`, correct: true, blank },
    { content: `faux ${blank}`, correct: false, blank },
  ]).flat(),
})
