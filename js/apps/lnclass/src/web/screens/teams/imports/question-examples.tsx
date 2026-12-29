import imports from "#i18n/generated/teams/imports.ts"
import { scope } from "#i18n/index.ts"
import { Code } from "./kinds/parts.tsx"

const t = scope(imports, "teams.imports.question_examples")

// Les types de questions ajoutés après les choix ; un exemple par type, tel qu'il s'écrit dans le fichier.
const EXAMPLES = {
  fill_blank: `{ "content": "La capitale économique de la Côte d'Ivoire est ___ .",
  "question_type": "fill_blank",
  "answers": [ { "content": "Abidjan" } ] }`,
  numeric: `{ "content": "Calcule 7 ÷ 2.",
  "question_type": "numeric",
  "tolerance": 0.1,
  "unit": "cm",
  "answers": [ { "content": "3,5" } ] }`,
  ordering: `{ "content": "Range les étapes de la mitose.",
  "question_type": "ordering",
  "answers": [ { "content": "Prophase" }, { "content": "Métaphase" },
               { "content": "Anaphase" }, { "content": "Télophase" } ] }`,
  matching: `{ "content": "Relie chaque expression à sa forme développée.",
  "question_type": "matching",
  "answers": [ { "content": "3(x + 1)", "match": "3x + 3" },
               { "content": "2(x - 4)", "match": "2x - 8" },
               { "content": "5(2 + x)", "match": "10 + 5x" } ] }`,
  select: `{ "content": "Quelle propriété utilise-t-on ? ___",
  "question_type": "select",
  "points": 1,
  "explanation": "On utilise la propriété de Thalès.",
  "answers": [ { "content": "la propriété de Thalès", "correct": true },
               { "content": "le théorème de Pythagore", "correct": false } ] }`,
  written: `{ "content": "Explique pourquoi les droites sont parallèles.",
  "question_type": "written",
  "points": 3.5,
  "starter": "Les droites sont parallèles car",
  "explanation": "Les rapports AM/AB et AN/AC sont égaux.",
  "criteria": [ "J'ai cité la réciproque de Thalès", "J'ai comparé deux rapports" ] }`,
  notebook: `{ "content": "Construis la figure sur ton cahier.",
  "question_type": "notebook",
  "points": 1.5,
  "explanation": "Un triangle ABC, M sur [AB] et N sur [AC] avec (MN) // (BC)." }`,
} as const

/** Un exemple par nouveau type de question, dans l'aide des fiches de cours complètes. */
export const QuestionExamples = () => (
  <details id="import-help-question-kinds" className="rounded-ln border border-line bg-white">
    <summary className="flex min-h-tap cursor-pointer items-center gap-2 px-3 font-medium text-ink">{t(".title")}</summary>
    <div className="space-y-3 px-3 pb-3">
      {Object.entries(EXAMPLES).map(([kind, json]) => (
        <div key={kind} className="space-y-1">
          <p className="text-mute">
            {t.dynamic(`.labels.${kind}`)} <Code>{kind}</Code>
          </p>
          <pre className="overflow-x-auto rounded-ln bg-mist p-3 font-mono text-xs text-ink">
            <code>{json}</code>
          </pre>
        </div>
      ))}
    </div>
  </details>
)
