import { createHmac } from "node:crypto"
import { keyGenerator } from "@lnclass/rails-compat"
import type { Action } from "../lib/compare.ts"
import { setting } from "../lib/settings.ts"

const role = "team_content"
const course = (values: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(values).map(([field, value]) => [`course[${field}]`, value]))
const NEW_COURSE = {
  name: "Les vecteurs du plan",
  subtitle: "Un sous-titre",
  level_slug: "2nde",
  series_slug: "c",
  material_slug: "mathematiques",
}
const THALES = { name: "Thalès", subtitle: "Calculer et simplifier", level_slug: "3eme", series_slug: "", material_slug: "mathematiques" }
const create = { role, method: "POST", path: "/teams/courses" } as const
const update = { role, method: "PATCH", path: "/teams/courses/thales" } as const
const change = { role, method: "PATCH" } as const
const remove = { role, method: "DELETE" } as const

const SHEET = {
  "notion_text[name]": "Théorème de Thalès",
  "notion_text[remember]": "$\\sqrt{ab} = \\sqrt{a}\\sqrt{b}$ quand $a$ et $b$ sont positifs.",
  "notion_text[method_steps][]": ["Décomposer le nombre.", "Séparer la racine.", "Calculer la racine."],
  "notion_text[example_statement]": "Simplifier $\\sqrt{50}$.",
  "notion_text[example_steps][]": ["$50 = 25 \\times 2$", "$\\sqrt{25}\\sqrt{2}$", "$5\\sqrt{2}$"],
  "notion_text[pitfall]": "Une racine ne se partage pas dans une somme.",
}
const sheet = { ...change, path: "/teams/essentials/thales-theoreme-de-thales/texte" } as const

type Answer = { id: number; content: string; match_content?: string; correct?: "1" }
type Question = {
  id: number
  content: string
  explanation?: string
  hint?: string
  key?: number
  keys?: Record<string, number>
  answers: readonly Answer[]
}
type Text = { title: string; statement?: string; hint?: string; questions: readonly Question[] }

const secret = keyGenerator(setting("SECRET_KEY_BASE")).generateKey("lnclass-secrets")

/** Le même texte envoyé aux deux : Rails nomme les questions par leur identifiant en base, Node par un nom opaque (accepted.json). */
function exerciseText(publicId: string, { title, statement = "", hint = "", questions }: Text) {
  const named = (question: (id: number) => string, answer: (id: number) => string) => ({
    title,
    statement,
    hint,
    questions: Object.fromEntries(
      questions.map(({ id, key, keys, answers, ...texts }) => [
        question(id),
        {
          explanation: "",
          hint: "",
          ...texts,
          ...(key && { key: answer(key) }),
          ...(keys && { keys: Object.fromEntries(Object.entries(keys).map(([blank, right]) => [blank, answer(right)])) }),
          answers: Object.fromEntries(answers.map(({ id, ...values }) => [answer(id), values])),
        },
      ]),
    ),
  })
  const opaque = (kind: string) => (id: number) =>
    createHmac("sha256", secret).update(`exercise-text:${publicId}:${kind}:${id}`).digest("hex").slice(0, 16)
  return { form: flat(named(String, String), "exercise_text"), json: named(opaque("question"), opaque("answer")) }
}

const flat = (tree: object, prefix: string): Record<string, string> =>
  Object.fromEntries(
    Object.entries(tree).flatMap(([key, value]) =>
      typeof value === "object" && value !== null
        ? Object.entries(flat(value, `${prefix}[${key}]`))
        : [[`${prefix}[${key}]`, String(value)]],
    ),
  )

const choices = (from: number, ...contents: readonly string[]) => contents.map((content, rank) => ({ id: from + rank, content }))
const DRAFT = "CeX4z111111111"
const draftText = (over: Partial<Text> = {}, first: Partial<Question> = {}) =>
  exerciseText(DRAFT, {
    title: "Exercice en brouillon",
    questions: [
      {
        id: 200,
        content: "<p>Question 1 corrigée</p>",
        key: 449,
        answers: choices(449, "Proposition 1", "Proposition 2", "Proposition 3", "Proposition 4"),
        ...first,
      },
      {
        id: 201,
        content: "<p>Question 2</p>",
        key: 453,
        answers: choices(453, "Proposition 1", "Proposition 2", "Proposition 3", "Proposition 4"),
      },
    ],
    ...over,
  })

const BLANKS = "CeX2z111111111"
const blanksText = (select: Partial<Question> = {}) =>
  exerciseText(BLANKS, {
    title: "Calculer et compléter",
    questions: [
      { id: 191, content: "L'ADN est dans le ___.", answers: choices(430, "noyau", "Noyau") },
      { id: 192, content: "Combien de chromosomes dans une cellule humaine ?", answers: choices(432, "46") },
      { id: 193, content: "$2^3 =$ ___ et $3^2 =$ ___", answers: choices(433, "8", "9") },
      { id: 194, content: "Une cellule a un ___ et une ___.", answers: choices(435, "noyau", "membrane") },
      {
        id: 195,
        content: "Le noyau est ___, la membrane est ___.",
        explanation: "On compare les tailles.",
        keys: { 0: 437, 1: 440 },
        answers: choices(437, "interne", "externe", "au centre", "au bord"),
        ...select,
      },
    ],
  })

const PAIRS = "CeX3z111111111"
const pairsText = (energy: string) =>
  exerciseText(PAIRS, {
    title: "Toute la leçon",
    statement: "Un problème sur toute la leçon.",
    questions: [
      { id: 196, content: "Range du plus petit au plus grand.", answers: choices(441, "Atome", "Molécule", "Cellule", "Organe") },
      {
        id: 197,
        content: "Relie chaque organite à son rôle.",
        answers: [
          { id: 445, content: "Noyau", match_content: "Information" },
          { id: 446, content: "Mitochondrie", match_content: energy },
          { id: 447, content: "Ribosome", match_content: "Protéines" },
        ],
      },
      {
        id: 198,
        content: "Pourquoi le noyau est-il important ?",
        hint: "Pense à l'information.",
        answers: choices(448, "Il porte l'information."),
      },
      { id: 199, content: "Dessine une cellule.", explanation: "Le schéma montre le noyau et la membrane.", answers: [] },
    ],
  })

const CHOICES = "CeX1z111111111"
const choicesText = (first: number, checked: readonly number[]) =>
  exerciseText(CHOICES, {
    title: "Reconnaître la membrane",
    statement: "Observe la membrane plasmique.",
    hint: "Relis la fiche de la membrane.",
    questions: [
      {
        id: 187,
        content: "Quelle molécule forme la membrane ?",
        key: first,
        answers: choices(416, "Les phospholipides", "L'amidon", "La cellulose", "L'ADN"),
      },
      { id: 188, content: "La membrane est perméable à l'eau.", key: 420, answers: choices(420, "Vrai", "Faux") },
      { id: 189, content: "Coche les deux bonnes réponses.", answers: tick(choices(422, "Bicouche", "Protéines", "Bois", "Fer"), checked) },
      {
        id: 190,
        content: "Coche les trois organites.",
        answers: tick(choices(426, "Noyau", "Ribosome", "Mitochondrie", "Quartz"), [426, 427, 428]),
      },
    ],
  })
const tick = (answers: readonly Answer[], checked: readonly number[]): Answer[] =>
  answers.map((answer) => (checked.includes(answer.id) ? { ...answer, correct: "1" } : answer))
const write = (publicId: string) => ({ ...change, path: `/teams/exercises/${publicId}/texte` }) as const

export default [
  { ...create, name: "créer une leçon", form: { ...course(NEW_COURSE), "course[content]": "<p>Le cours.</p>" } },
  { ...create, name: "créer une leçon sans série", form: course({ ...NEW_COURSE, level_slug: "3eme", series_slug: "" }) },
  { ...create, name: "leçon sans rien", form: course({ name: "", subtitle: "", level_slug: "", series_slug: "", material_slug: "" }) },
  { ...create, name: "leçon : formulaire absent", form: {} },
  { ...create, name: "leçon : nom déjà pris", form: course({ ...THALES, name: "Thalès" }) },
  { ...create, name: "leçon : adresse déjà prise", form: course({ ...THALES, name: "thales" }) },
  { ...create, name: "leçon : nom trop long", form: course({ ...NEW_COURSE, name: "a".repeat(300), subtitle: "b".repeat(300) }) },
  { ...create, name: "leçon : série fermée au niveau", form: course({ ...NEW_COURSE, series_slug: "d" }) },
  { ...create, name: "leçon : série oubliée", form: course({ ...NEW_COURSE, series_slug: "" }) },
  { ...create, name: "leçon : série de trop", form: course({ ...NEW_COURSE, level_slug: "3eme" }) },
  { ...create, name: "leçon : niveau et matière inconnus", form: course({ ...NEW_COURSE, level_slug: "cp1", material_slug: "alchimie" }) },
  { ...create, name: "leçon : nom sans lettre", form: course({ ...NEW_COURSE, name: "!!! ???" }) },
  { ...create, name: "leçon : nom en émojis et espaces", form: course({ ...NEW_COURSE, name: " 🌍\u00a0 La  Terre\t" }) },
  { ...create, name: "leçon : nom à la limite", form: course({ ...NEW_COURSE, name: "é".repeat(150), subtitle: "ç".repeat(255) }) },
  {
    ...create,
    name: "leçon : contenu dangereux",
    form: {
      ...course(NEW_COURSE),
      "course[content]": '<p onclick="x()">Bon</p><script>alert(1)</script><a href="javascript:x()">lien</a><iframe src="/x"></iframe>',
    },
  },
  { ...create, name: "leçon : champs en listes", form: { "course[name][]": ["a"], "course[level_slug][]": ["2nde"] }, json: {} },
  { ...create, name: "leçon : rôle terrain", role: "team_field", form: course(NEW_COURSE) },
  { ...create, name: "leçon : administrateur", role: "team_admin", form: course(NEW_COURSE) },
  { ...create, name: "leçon : enseignant", role: "teacher", form: course(NEW_COURSE) },
  { ...update, name: "modifier : rôle terrain", role: "team_field", form: course(THALES) },
  { ...update, name: "modifier : nom seul", form: course({ name: "Thalès revu" }) },
  { ...update, name: "modifier : contenu seul vidé", form: { ...course(THALES), "course[content]": "" } },
  {
    ...update,
    name: "modifier une leçon",
    form: { ...course({ ...THALES, name: "Thalès et ses usages" }), "course[content]": "<p>Un cours <strong>revu</strong>.</p>" },
  },
  { ...update, name: "modifier sans rien changer", form: course(THALES) },
  { ...update, name: "modifier : nom vide", form: course({ ...THALES, name: "  " }) },
  { ...update, name: "modifier : nom d'une autre leçon", form: course({ ...THALES, name: "Masse et poids d'un corps" }) },
  { ...update, name: "modifier : leçon assignée, autre niveau", form: course({ ...THALES, level_slug: "4eme" }) },
  { ...update, name: "modifier : leçon assignée, autre matière", form: course({ ...THALES, material_slug: "svt" }) },
  {
    ...update,
    name: "modifier : leçon sans devoir, autre niveau",
    path: "/teams/courses/le-recit",
    form: course({ name: "Le récit", level_slug: "2nde", series_slug: "c", material_slug: "francais" }),
  },
  {
    ...update,
    name: "modifier : leçon archivée",
    path: "/teams/courses/la-respiration",
    form: course({ ...THALES, name: "La respiration", subtitle: "Revue", material_slug: "svt" }),
  },
  { ...update, name: "modifier : leçon inconnue", path: "/teams/courses/inconnue", form: course(THALES) },
  { ...remove, name: "supprimer une leçon sans activité", path: "/teams/courses/le-recit" },
  { ...remove, name: "supprimer un brouillon", path: "/teams/courses/limites-de-fonctions" },
  { ...remove, name: "supprimer une leçon archivée", path: "/teams/courses/la-respiration" },
  { ...remove, name: "supprimer une leçon avec activité", path: "/teams/courses/la-cellule" },
  { ...remove, name: "supprimer une leçon assignée", path: "/teams/courses/thales" },
  { ...remove, name: "supprimer une leçon inconnue", path: "/teams/courses/inconnue" },
  { ...remove, name: "supprimer : rôle terrain", role: "team_field", path: "/teams/courses/le-recit" },
  { ...remove, name: "supprimer : leçon inconnue, rôle terrain", role: "team_field", path: "/teams/courses/inconnue" },
  { ...remove, name: "supprimer : administrateur", role: "team_admin", path: "/teams/courses/le-recit" },
  { ...remove, name: "supprimer : élève", role: "student", path: "/teams/courses/le-recit" },
  ...(["publish", "archive", "publish-all"] as const).flatMap((step): Action[] => [
    { ...change, role: "team_field", name: `leçon, ${step} : rôle terrain`, path: `/teams/courses/limites-de-fonctions/${step}` },
    { ...change, role: "student", name: `leçon, ${step} : élève`, path: `/teams/courses/limites-de-fonctions/${step}` },
  ]),
  { ...change, name: "publier une leçon en brouillon", path: "/teams/courses/limites-de-fonctions/publish" },
  { ...change, name: "publier une leçon déjà publiée", path: "/teams/courses/thales/publish" },
  { ...change, name: "republier une leçon archivée", path: "/teams/courses/la-respiration/publish" },
  { ...change, name: "publier une leçon inconnue", path: "/teams/courses/inconnue/publish" },
  { ...change, name: "archiver une leçon", path: "/teams/courses/thales/archive" },
  { ...change, name: "archiver une leçon en brouillon", path: "/teams/courses/limites-de-fonctions/archive" },
  { ...change, name: "archiver une leçon archivée", path: "/teams/courses/la-respiration/archive" },
  { ...change, name: "tout publier : une leçon en brouillon", path: "/teams/courses/limites-de-fonctions/publish-all" },
  { ...change, name: "tout publier : une notion sans fiche", path: "/teams/courses/la-cellule/publish-all" },
  { ...change, name: "tout publier : rien à publier", path: "/teams/courses/le-recit/publish-all" },
  { ...change, name: "tout publier : leçon archivée", path: "/teams/courses/la-respiration/publish-all" },
  { ...change, name: "tout publier : leçon inconnue", path: "/teams/courses/inconnue/publish-all" },

  { ...change, name: "publier une notion sans fiche", path: "/teams/essentials/la-cellule-une-notion-en-brouillon/publish" },
  {
    ...change,
    name: "publier une notion d'une leçon en brouillon",
    path: "/teams/essentials/limites-de-fonctions-limite-en-l-infini/publish",
  },
  { ...change, name: "publier une notion déjà publiée", path: "/teams/essentials/thales-theoreme-de-thales/publish" },
  { ...change, name: "republier une notion archivée", path: "/teams/essentials/la-cellule-une-notion-archivee/publish" },
  { ...change, name: "publier une notion inconnue", path: "/teams/essentials/inconnue/publish" },
  { ...change, name: "archiver une notion", path: "/teams/essentials/thales-theoreme-de-thales/archive" },
  { ...change, name: "archiver une notion en brouillon", path: "/teams/essentials/la-cellule-une-notion-en-brouillon/archive" },
  { ...change, name: "archiver une notion archivée", path: "/teams/essentials/la-cellule-une-notion-archivee/archive" },
  { ...change, name: "notion : tout publier", path: "/teams/essentials/la-cellule-la-membrane-plasmique/publish-all" },
  { ...change, name: "notion : rien à publier", path: "/teams/essentials/thales-theoreme-de-thales/publish-all" },
  {
    ...change,
    name: "notion : tout publier sous une leçon en brouillon",
    path: "/teams/essentials/limites-de-fonctions-limite-en-l-infini/publish-all",
  },
  { ...change, name: "notion : tout publier sans fiche", path: "/teams/essentials/la-cellule-une-notion-en-brouillon/publish-all" },
  { ...change, name: "notion inconnue : tout publier", path: "/teams/essentials/inconnue/publish-all" },
  { ...sheet, name: "corriger une fiche", form: SHEET },
  { ...sheet, name: "renommer une notion", form: { ...SHEET, "notion_text[name]": "Racine d'un produit" } },
  {
    ...sheet,
    name: "fiche : tout est vide",
    form: { "notion_text[name]": "", "notion_text[remember]": "", "notion_text[example_statement]": "", "notion_text[pitfall]": "" },
  },
  { ...sheet, name: "fiche : un bloc vide", form: { ...SHEET, "notion_text[remember]": " ", "notion_text[pitfall]": "" } },
  {
    ...sheet,
    name: "fiche : une étape vidée",
    form: { ...SHEET, "notion_text[method_steps][]": ["Décomposer le nombre.", "", "Calculer la racine."] },
  },
  {
    ...sheet,
    name: "fiche : une étape ajoutée",
    form: { ...SHEET, "notion_text[method_steps][]": ["Une.", "Deux.", "Trois.", "Quatre."] },
  },
  { ...sheet, name: "fiche : nom d'une autre notion", form: { ...SHEET, "notion_text[name]": "Réciproque de Thalès" } },
  { ...sheet, name: "fiche : nom trop long", form: { ...SHEET, "notion_text[name]": "a".repeat(300) } },
  { ...sheet, name: "fiche : formulaire absent", form: {} },
  { ...sheet, name: "corriger une notion sans fiche", path: "/teams/essentials/la-cellule-une-notion-en-brouillon/texte", form: SHEET },
  { ...sheet, name: "corriger une notion inconnue", path: "/teams/essentials/inconnue/texte", form: SHEET },

  { ...change, name: "publier un exercice", path: `/teams/exercises/${DRAFT}/publish` },
  { ...change, name: "publier un exercice d'une notion en brouillon", path: "/teams/exercises/BrouX1z1111111/publish" },
  { ...change, name: "publier un exercice déjà publié", path: `/teams/exercises/${CHOICES}/publish` },
  { ...change, name: "republier un exercice archivé", path: "/teams/exercises/CeX5z111111111/publish" },
  { ...change, name: "publier un exercice inconnu", path: "/teams/exercises/inconnu/publish" },
  { ...change, name: "archiver un exercice", path: `/teams/exercises/${CHOICES}/archive` },
  { ...change, name: "archiver un exercice en brouillon", path: `/teams/exercises/${DRAFT}/archive` },
  { ...change, name: "archiver un exercice archivé", path: "/teams/exercises/CeX5z111111111/archive" },
  { ...write(DRAFT), name: "corriger un exercice", ...draftText() },
  {
    ...write(DRAFT),
    name: "changer le titre, l'énoncé et l'indice",
    ...draftText({ title: "Un titre revu", statement: "Lis bien.", hint: "Relis." }),
  },
  { ...write(DRAFT), name: "exercice : titre vide", ...draftText({ title: "" }) },
  { ...write(DRAFT), name: "exercice : titre trop long", ...draftText({ title: "a".repeat(300) }) },
  { ...write(DRAFT), name: "exercice : question vide", ...draftText({}, { content: " " }) },
  {
    ...write(DRAFT),
    name: "exercice : proposition vide",
    ...draftText({}, { answers: choices(449, "Proposition 1", "", "Proposition 3", "Proposition 4") }),
  },
  { ...write(DRAFT), name: "exercice : aucune bonne réponse", ...draftText({}, { key: 0 }) },
  {
    ...write(DRAFT),
    name: "exercice : propositions en double",
    ...draftText({}, { answers: choices(449, "Pareil", "Pareil", "Proposition 3", "Proposition 4") }),
  },
  { ...write(DRAFT), name: "exercice : question retirée", ...draftText({ questions: [] }) },
  { ...write(DRAFT), name: "exercice : question d'un autre exercice", ...draftText({}, { id: 187 }) },
  { ...write(DRAFT), name: "exercice : texte à la place du formulaire", form: { exercise_text: "forgé" }, json: "forgé" },
  { ...write(CHOICES), name: "changer la bonne réponse", ...choicesText(417, [422, 423]) },
  { ...write(CHOICES), name: "changer les cases justes", ...choicesText(416, [423, 424]) },
  { ...write(CHOICES), name: "cases justes en trop", ...choicesText(416, [422, 423, 424]) },
  { ...write(CHOICES), name: "aucune case juste", ...choicesText(416, []) },
  { ...write(BLANKS), name: "corriger une liste", ...blanksText({ keys: { 0: 438, 1: 439 } }) },
  { ...write(BLANKS), name: "liste : une case sans bonne réponse", ...blanksText({ keys: { 0: 437 } }) },
  {
    ...write(BLANKS),
    name: "liste : propositions en double",
    ...blanksText({ answers: choices(437, "interne", "interne", "au centre", "au bord") }),
  },
  { ...write(BLANKS), name: "liste : un trou retiré du texte", ...blanksText({ content: "Le noyau est ___." }) },
  { ...write(PAIRS), name: "corriger une association", ...pairsText("Fabrique l'énergie") },
  { ...write(PAIRS), name: "association : colonne de droite vide", ...pairsText("") },
  { ...write("inconnu"), name: "exercice inconnu", ...draftText() },
  { ...write(CHOICES), name: "corriger un exercice : rôle terrain", role: "team_field", ...choicesText(416, [422, 423]) },
  { ...write("inconnu"), name: "exercice inconnu : rôle terrain", role: "team_field", ...draftText() },
  { ...sheet, name: "corriger une fiche : rôle terrain", role: "team_field", form: SHEET },
  { ...sheet, name: "fiche : contenu très long", form: { ...SHEET, "notion_text[remember]": "mot ".repeat(5000) } },
  { ...sheet, name: "fiche : balises", form: { ...SHEET, "notion_text[pitfall]": "<script>alert(1)</script> **gras** <b>b</b>" } },
] satisfies readonly Action[]
