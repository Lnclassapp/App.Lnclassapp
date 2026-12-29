import { Essential } from "@lnclass/domain/catalog/entities/essential"
import type { NotionTextModel } from "#contracts/teams/essentials.ts"
import essentials from "#i18n/generated/teams/essentials.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { ContentWindow } from "../content-window.tsx"
import { TextCorrectionField } from "../text-correction-helper.ts"

const t = scope(essentials, "teams.essentials.edit_text")
const SCOPE = "notion_text"

/** « method[0] » → « notion_text_method_0 », comme les identifiants de Rails. */
const idOf = (key: string): string => `${SCOPE}_${key.replace(/[[\]]/g, "_").replace(/_$/, "")}`

/** Les étapes d'un bloc : `errorKey` est leur chemin dans la fiche, `name` leur champ, numéroté pour qu'une étape vidée garde sa place. */
const Steps = ({ steps, errorKey, name }: { steps: readonly string[]; errorKey: string; name: string }) =>
  steps.map((step, index) => {
    const key = `${errorKey}[${index}]`
    return (
      <TextCorrectionField
        key={key}
        errorKey={key}
        id={idOf(key)}
        name={`${SCOPE}[${name}][${index}]`}
        label={t(".step", { number: index + 1 })}
        value={step}
        rows={2}
      />
    )
  })

/** Le texte d'une notion : ses quatre blocs ; ni étape ajoutée ni étape retirée. */
export function EditNotionText({ slug, status, ...text }: NotionTextModel) {
  return (
    <ContentWindow
      id="notion-text-modal"
      home="/courses"
      form="notion-text-form"
      title={t(".title")}
      status={status}
      notice={t(".notice")}
      submit={t(".submit")}
      cancel={t(".cancel")}
    >
      <ActionForm id="notion-text-form" action={`/teams/essentials/${slug}/texte`} method="patch" scope={SCOPE} className="space-y-5">
        <Alert />
        <TextCorrectionField
          errorKey="name"
          id={idOf("name")}
          name={`${SCOPE}[name]`}
          label={t(".name")}
          value={text.name}
          singleLine
          maxLength={Essential.NAME_MAX}
        />
        <TextCorrectionField
          errorKey="remember"
          id={idOf("remember")}
          name={`${SCOPE}[remember]`}
          label={t(".remember")}
          value={text.remember}
          rows={4}
        />
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium text-ink">{t(".method")}</legend>
          <Steps steps={text.methodSteps} errorKey="method" name="method_steps" />
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium text-ink">{t(".example")}</legend>
          <TextCorrectionField
            errorKey="example.statement"
            id={idOf("example.statement")}
            name={`${SCOPE}[example_statement]`}
            label={t(".example_statement")}
            value={text.exampleStatement}
          />
          <Steps steps={text.exampleSteps} errorKey="example.steps" name="example_steps" />
        </fieldset>
        <TextCorrectionField
          errorKey="pitfall"
          id={idOf("pitfall")}
          name={`${SCOPE}[pitfall]`}
          label={t(".pitfall")}
          value={text.pitfall}
        />
      </ActionForm>
    </ContentWindow>
  )
}
