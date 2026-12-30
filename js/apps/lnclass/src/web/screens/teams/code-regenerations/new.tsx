import type { CodeRegenerationModel } from "#contracts/teams/code-regenerations.ts"
import regenerations from "#i18n/generated/teams/code_regenerations.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFrame } from "#web/lib/frame.ts"
import { CodeRegenerationForm } from "./form.tsx"

const t = scope(regenerations, "teams.code_regenerations.new")

/** Une régénération de masse à confirmer : en fenêtre depuis la liste ou la fiche ; seule, une page avec son retour. */
export const NewCodeRegeneration = (model: CodeRegenerationModel) => {
  const isFramed = useFrame() !== null
  return (
    <Shell title={t(`.page_title.${model.target}`)} navKey="schools">
      {!isFramed && (
        <A
          href="/teams/schools"
          id="back-to-schools"
          className="mb-4 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
        >
          {t(".back")}
        </A>
      )}
      <CodeRegenerationForm {...model} />
    </Shell>
  )
}
