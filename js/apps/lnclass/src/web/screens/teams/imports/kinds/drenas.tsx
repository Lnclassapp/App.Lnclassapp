import drenas from "#i18n/generated/teams/import_drenas.ts"
import { scope } from "#i18n/index.ts"
import { Example, Help, Keys, Note } from "./parts.tsx"

const t = scope(drenas, "teams.imports.kinds.drenas")
const EXAMPLE = `{
  "format": "lnclass.drenas",
  "version": 1,
  "drenas": [
    { "name": "Abidjan 1" },
    { "name": "Bouaké 1" }
  ]
}`

/** L'aide de l'import des DRENA : une seule clé, et la règle du slug. */
export const DrenasHelp = () => (
  <Help kind="drenas" title={t(".title")}>
    <p className="text-mute">{t.rich(".intro_html", {})}</p>
    <Keys keys={[{ aliases: ["name"], rule: t(".keys.name") }]} className="space-y-2" />
    <Example title={t(".example")} json={EXAMPLE} />
    <Note>{t.rich(".slug_rule_html", {})}</Note>
  </Help>
)
