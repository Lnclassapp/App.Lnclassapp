import { SchoolHoliday } from "@lnclass/domain/school/entities/school-holiday"
import type { SchoolHolidayRow } from "#contracts/teams/referentials.ts"
import referentials from "#i18n/generated/teams/referentials.ts"
import { l, scope, toSentence } from "#i18n/index.ts"
import { ActionForm, ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(referentials, "teams.referentials.holidays")
const LABELS = "activemodel.attributes.dtos/school/school_holiday_input"
const PATH = "/teams/referential/holidays"
const DAY = "%-d %b %Y"

/** « Vacances scolaires » : les périodes que le Cockpit grise et écarte de ses comparaisons. */
export const Holidays = ({ holidays }: { holidays: readonly SchoolHolidayRow[] }) => (
  <section id="vacances" aria-labelledby="holidays-title" className="mt-8 scroll-mt-4">
    <h2 id="holidays-title" className="font-display text-xl font-medium text-ink">
      {t(".title")}
    </h2>
    <p className="mt-1 text-sm text-mute">{t(".hint")}</p>
    <Card className="mt-4">
      {holidays.length === 0 ? (
        <p className="text-sm text-mute">{t(".empty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {holidays.map(({ publicId, label, startsOn, endsOn }) => (
            <li key={publicId} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-medium text-ink">{label}</p>
                <p className="text-sm text-mute">{t(".period", { from: l(startsOn, DAY), to: l(endsOn, DAY) })}</p>
              </div>
              <ButtonTo
                action={`${PATH}/${publicId}`}
                method="delete"
                form={{ className: "shrink-0" }}
                aria-label={t(".remove_label", { label })}
                className="inline-flex min-h-tap min-w-tap cursor-pointer items-center justify-center rounded-ln px-4 text-sm font-medium text-ink underline focus-visible:outline-2 focus-visible:outline-brand"
              >
                {t(".remove")}
              </ButtonTo>
            </li>
          ))}
        </ul>
      )}
    </Card>
    <ActionForm
      action={PATH}
      scope="school_holiday"
      id="school-holiday-form"
      className="mt-4 space-y-4 rounded-card border border-line bg-white p-5"
    >
      {({ errors }) => (
        <>
          <h3 className="font-display text-lg font-medium text-ink">{t(".add_title")}</h3>
          {errors["base"] && (
            <div role="alert" className="flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
              <Icon name="exclamation-circle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
              <p>{toSentence(errors["base"])}</p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="starts_on" label={t(`${LABELS}.starts_on`)} as="date" required />
            <Field name="ends_on" label={t(`${LABELS}.ends_on`)} as="date" required />
          </div>
          <Field
            name="label"
            label={t(`${LABELS}.label`)}
            required
            maxLength={SchoolHoliday.LABEL_MAX}
            autoComplete="off"
            placeholder={t(".label_placeholder")}
          />
          <Button type="submit" icon="plus">
            {t(".add")}
          </Button>
        </>
      )}
    </ActionForm>
  </section>
)
