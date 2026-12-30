import type { NewImportModel } from "#contracts/teams/imports.ts"
import schools from "#i18n/generated/teams/import_schools.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Code, Example, Help, Keys, Note } from "./parts.tsx"

const t = scope(schools, "teams.imports.kinds.schools")

const KEYS = [
  { aliases: ["name", "nom"], rule: t(".keys.name") },
  { aliases: ["sigle", "schoolsigle"], rule: t(".keys.sigle") },
  { aliases: ["status", "schoolstatus", "statut"], rule: t(".keys.status") },
  { aliases: ["type", "schooltype"], rule: t(".keys.type") },
  { aliases: ["national_code"], rule: t(".keys.national_code") },
  { aliases: ["drena"], rule: t(".keys.drena") },
]
const EXAMPLE = `{
  "format": "lnclass.schools",
  "version": 1,
  "drena": "drena-abidjan-1",
  "schools": [
    { "name": "Lycée Classique d'Abidjan", "sigle": "LCA",
      "type": "public" },
    { "nom": "Collège Notre Dame du Plateau",
      "schooltype": "privée", "drena": "drena-abidjan-2" }
  ]
}`

/** L'aide de l'import des établissements : clés, exemple, classes générées, et les slugs des DRENA à citer. */
export const SchoolsHelp = ({ drenas }: { drenas: NonNullable<NewImportModel["drenas"]> }) => (
  <Help kind="schools" title={t(".title")}>
    <p className="text-mute">{t.rich(".intro_html", {})}</p>
    <Keys keys={KEYS} className="space-y-2" />
    <Example title={t(".example")} json={EXAMPLE} />
    <Note>{t(".classrooms")}</Note>
    {drenas.length > 0 ? (
      <details className="rounded-ln border border-line bg-white">
        <summary className="flex min-h-tap cursor-pointer items-center px-3 font-medium text-ink">
          {t(".drenas", { count: drenas.length })}
        </summary>
        <ul id="import-help-drenas" className="grid max-h-48 gap-1 overflow-y-auto px-3 pb-3 sm:grid-cols-2">
          {drenas.map(({ slug, name }) => (
            <li key={slug}>
              <Code>{slug}</Code> <span className="text-mute">{name}</span>
            </li>
          ))}
        </ul>
      </details>
    ) : (
      <p id="import-help-drenas" className="text-mute">
        {t(".no_drenas")}{" "}
        <A href="/teams/drenas" top className="font-medium text-brand-strong underline">
          {t(".no_drenas_link")}
        </A>
      </p>
    )}
  </Help>
)
