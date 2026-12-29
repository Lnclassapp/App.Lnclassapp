import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { SchoolSelection } from "@lnclass/domain/school/dtos/school-selection"
import { useEffect, useState } from "react"
import type { CodeRegenerationModel, CodeRegenerationRefusal } from "#contracts/teams/code-regenerations.ts"
import regenerations from "#i18n/generated/teams/code_regenerations.ts"
import { numberWithDelimiter, scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Field } from "#web/components/field.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { RichHtml } from "#web/components/rich-html.tsx"
import { openDialog } from "#web/lib/dialog.ts"
import { codeRegenerationFilterLabels } from "../code-regenerations-helper.ts"

const t = scope(regenerations, "teams.code_regenerations.form")
const MODAL = "code-regeneration-modal"
const RECOUNT_LINK = "inline-flex min-h-tap items-center font-medium text-brand-strong underline-offset-4 hover:underline"

const isRefusal = (body: unknown): body is CodeRegenerationRefusal => typeof body === "object" && body !== null && "model" in body

function questionOf({ target, count: number, scope: { schoolName, drenaName } }: CodeRegenerationModel): string {
  const count = numberWithDelimiter(number)
  // Un établissement seul n'a pas de texte pour les codes, qu'aucun lien de l'application ne demande : la phrase générale suffit.
  const one = schoolName && t.maybe(`.question.${target}.school_html`, { count, school: schoolName })
  if (one) return one
  return drenaName ? t(`.question.${target}.drena_html`, { count, drena: drenaName }) : t(`.question.${target}.all_html`, { count })
}

/** La confirmation d'une régénération de masse : nombre et portée, conséquences, nombre à taper hors d'une DRENA ou d'un établissement. */
export function CodeRegenerationForm(asked: CodeRegenerationModel) {
  // Un refus rend la sélection recomptée ; le lien d'année repart de l'adresse.
  const [recounted, setRecounted] = useState<CodeRegenerationModel | null>(null)
  const model = recounted ?? asked
  const { target, currentYearOnly, schoolYear: year } = model
  const selection = SchoolSelection.from(model.selection)
  const isEmpty = model.count === 0
  const filters = selection.school === null ? codeRegenerationFilterLabels(selection) : []
  const hidden = { target, current_year_only: currentYearOnly ? "1" : "0" }
  const query = new URLSearchParams({ target, ...model.selection, ...(currentYearOnly && { all_years: "1" }) })
  // Rails range les paramètres d'une adresse par nom.
  query.sort()

  // L'autre année rend un nouveau formulaire dans la fenêtre déjà ouverte : le focus retourne au nombre à taper.
  // biome-ignore lint/correctness/useExhaustiveDependencies: seul le changement d'année remplace le formulaire
  useEffect(() => openDialog(MODAL), [currentYearOnly])

  return (
    <Modal
      title={t(`.title.${target}`)}
      id={MODAL}
      size="sm"
      open
      documentTitle={t(`teams.code_regenerations.new.page_title.${target}`)}
      footer={
        <>
          <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
          {!isEmpty && (
            <Button type="submit" form="code-regeneration-form" icon="arrow-path" variant="danger">
              {t(`.confirm.${target}`)}
            </Button>
          )}
        </>
      }
    >
      <ActionForm
        key={String(currentYearOnly)}
        action="/teams/schools/code-regenerations"
        scope="code_regeneration"
        id="code-regeneration-form"
        className="space-y-3 text-sm"
        top
        onFailure={({ data }) => isRefusal(data) && setRecounted(data.model)}
      >
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={`code_regeneration[${name}]`} value={value} autoComplete="off" />
        ))}
        {Object.entries(model.selection).map(([name, value]) => (
          <input key={name} type="hidden" name={`code_regeneration[selection][${name}]`} value={value} autoComplete="off" />
        ))}
        {isEmpty ? (
          <div
            id="code_regeneration_empty"
            role="alert"
            className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 font-medium text-error"
          >
            <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
            <p>{t(`.empty.${target}`)}</p>
          </div>
        ) : (
          <RichHtml as="p" id="code_regeneration_question" className="text-ink" html={questionOf(model)} />
        )}
        {filters.length > 0 && (
          <p id="code_regeneration_filters" className="text-mute">
            {t(".filters", { filters: filters.join(" · ") })}
          </p>
        )}
        {target === ImportKind.CLASSROOM_LINK_REGENERATION && (
          <p id="code_regeneration_year" className="text-mute">
            {currentYearOnly ? t(".current_year", { year }) : t(".all_years")}{" "}
            <ModalLink href={`/teams/schools/code-regenerations/new?${query}`} className={RECOUNT_LINK} onClick={() => setRecounted(null)}>
              {currentYearOnly ? t(".include_past_years") : t(".current_year_only", { year })}
            </ModalLink>
          </p>
        )}
        <ul id="code_regeneration_rules" className="list-disc space-y-1 pl-5 text-mute">
          {t.raw(".rules")[target].map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        {!isEmpty && !selection.isScoped && (
          // data-secret : vidé après un refus, pour que le nombre soit tapé de nouveau et non corrigé.
          <Field
            name="typed_count"
            label={t(".typed_count_label", { count: numberWithDelimiter(model.count) })}
            required
            inputMode="numeric"
            autoComplete="off"
            autofocus
            data-secret=""
          />
        )}
        <p className="text-xs text-mute">{t(".background")}</p>
      </ActionForm>
    </Modal>
  )
}
