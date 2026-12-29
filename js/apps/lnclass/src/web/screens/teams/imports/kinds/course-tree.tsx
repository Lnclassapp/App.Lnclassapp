import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import type { ImportReferentialModel } from "#contracts/teams/imports.ts"
import courseTree from "#i18n/generated/teams/import_course_tree.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { QuestionExamples } from "../question-examples.tsx"
import { Code, Example, Help, Keys, Note } from "./parts.tsx"

const t = scope(courseTree, "teams.imports.kinds.course_tree")

// Les clés de chaque étage, dans l'ordre de l'arbre ; seule « correct » a une autre écriture.
const NODES = Object.entries(courseTree.teams.imports.kinds.course_tree.keys).map(([node, rules]) => ({
  node,
  keys: Object.entries(rules).map(([key, rule]) => ({ aliases: key === "correct" ? ["correct", "is_correct"] : [key], rule })),
}))
const EXAMPLE = String.raw`{
  "format": "lnclass.course-tree",
  "version": 3,
  "courses": [
    { "name": "Racines carrées",
      "level_name": "3ème", "material_name": "Mathématiques",
      "theme": "blue",
      "figures": [
        { "key": "triangle", "kind": "geometry",
          "description": "Un triangle ABC rectangle en A, avec un point D mobile sur le côté AB ... (150 à 600 caractères)",
          "params": { "points": [ { "id": "A", "x": 0, "y": 0 } ], "segments": [ [ "A", "B" ] ] },
          "controls": [] }
      ],
      "notions": [
        { "name": "Simplifier une racine carrée",
          "remember": "Pour a ≥ 0 et b ≥ 0 : $\\sqrt{a \\times b} = \\sqrt{a} \\times \\sqrt{b}$.",
          "method": [ "Décomposer le nombre.", "Séparer la racine.", "Calculer la racine du carré parfait." ],
          "example": { "statement": "Simplifier $\\sqrt{72}$.",
                       "steps": [ "$72 = 36 \\times 2$.", "$\\sqrt{72} = \\sqrt{36} \\times \\sqrt{2}$.", "$\\sqrt{72} = 6\\sqrt{2}$." ] },
          "pitfall": "$\\sqrt{a + b} \\neq \\sqrt{a} + \\sqrt{b}$.",
          "figure": "triangle",
          "exercise": {
            "title": "Simplifier des racines",
            "statement": "Réponds aux questions suivantes.",
            "exercise_type": "fixation",
            "hint": "Facultatif : un indice de 1 à 400 caractères, montré avant la vérification.",
            "questions": [
              { "content": "$\\sqrt{50} = 5\\sqrt{2}$.",
                "question_type": "true_false",
                "explanation": "Étape 1 : $50 = 25 \\times 2$ ; étape 3 : $\\sqrt{25} = 5$.",
                "answers": [
                  { "content": "Vrai", "correct": true },
                  { "content": "Faux", "correct": false }
                ] }
              // quatre autres questions au moins
            ] } }
      ],
      "exercises": [
        { "title": "Problème 1", "statement": "...", "exercise_type": "evaluation", "questions": [ ... ] }
        // trois autres problèmes pour toute la leçon
      ],
      "subjects": [
        { "title": "Sujet 1 · Racines carrées",
          "notions": "Simplifier une racine carrée · Calculer avec des racines",
          "exercises": [ { "title": "Exercice 1", "statement": "...", "exercise_type": "evaluation", "questions": [ ... ] } ] }
        // facultatif : 10 sujets au plus, 10 exercices au plus par sujet, sans notion
      ] }
  ]
}`

/** L'aide de l'import des fiches de cours complètes : format 3, clés de chaque étage, exemple, noms acceptés. */
export const CourseTreeHelp = ({ referential }: { referential: ImportReferentialModel }) => (
  <Help kind="course_tree" title={t(".title")}>
    <p className="text-mute">{t.rich(".intro_html", {})}</p>
    <p id="import-help-exercise-rule" className="text-mute">
      {t(".exercise_rule")}
    </p>
    <p id="import-help-retired-version" className="text-mute">
      {t(".legacy_version")}
    </p>
    <p id="import-help-multiple" className="text-mute">
      {t(".multiple", { files: ImportKind.fetch("course_tree").maxFiles })}
    </p>

    <div id="import-help-keys" className="space-y-2">
      {NODES.map(({ node, keys }, index) => (
        <details key={node} className="rounded-ln border border-line bg-white" open={index === 0}>
          <summary className="flex min-h-tap cursor-pointer items-center gap-2 px-3 font-medium text-ink">
            {t.dynamic(`.nodes.${node}`)} <code className="font-mono text-xs text-mute">{t.dynamic(`.paths.${node}`)}</code>
          </summary>
          <Keys keys={keys} className="space-y-2 px-3 pb-3" />
        </details>
      ))}
    </div>

    <Example title={t(".example")} json={EXAMPLE} hint={t(".example_hint")} />
    <QuestionExamples />
    <Note>{t(".drafts")}</Note>
    <Referential {...referential} />
  </Help>
)

function Referential({ levels, materials }: ImportReferentialModel) {
  if (levels.length === 0 || materials.length === 0)
    return (
      <p id="import-help-referential" className="text-mute">
        {t(".no_referential")}{" "}
        <A href="/teams/levels" top className="font-medium text-brand-strong underline">
          {t(".no_referential_link")}
        </A>
      </p>
    )
  return (
    <details className="rounded-ln border border-line bg-white">
      <summary className="flex min-h-tap cursor-pointer items-center px-3 font-medium text-ink">{t(".referential")}</summary>
      <div className="space-y-3 px-3 pb-3">
        <p className="text-mute">{t(".referential_hint")}</p>
        <div className="space-y-1">
          <h4 className="font-medium text-ink">{t(".levels")}</h4>
          <ul id="import-help-levels" className="grid gap-1 sm:grid-cols-2">
            {levels.map(({ name, series }) => (
              <li key={name}>
                <Code>{name}</Code> <span className="text-mute">{series.join(" · ") || t(".no_series")}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-1">
          <h4 className="font-medium text-ink">{t(".materials")}</h4>
          <ul id="import-help-materials" className="grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">
            {materials.map(({ name, shortname }) => (
              <li key={name}>
                <Code>{name}</Code> <span className="text-mute">{shortname}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  )
}
